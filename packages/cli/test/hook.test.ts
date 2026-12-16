import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runHook } from "../src/commands/hook.js";
import { runCli, type CliDeps } from "../src/program.js";
import { DATAPACK_ID, FakeMeko, makeCtx, tempDir } from "./helpers.js";

function configured(fake?: FakeMeko, env?: NodeJS.ProcessEnv) {
  const t = makeCtx({ fake, env });
  writeFileSync(join(t.dir, ".baton.json"), JSON.stringify({ datapackId: DATAPACK_ID, name: "x" }));
  return t;
}

const input = (dir: string, prompt: string) => JSON.stringify({ session_id: "s", cwd: dir, hook_event_name: "UserPromptSubmit", prompt });

describe("baton hook claude", () => {
  it("prints the hookSpecificOutput JSON with the recalled notes", async () => {
    const { ctx, out, fake, dir } = configured();
    await runHook(ctx, { readStdin: async () => input(dir, "add language to books") });
    expect(out).toHaveLength(1);
    const parsed = JSON.parse(out[0] ?? "{}") as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
    expect(parsed.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(parsed.hookSpecificOutput.additionalContext).toContain("Baton recall: notes from earlier agents");
    expect(parsed.hookSpecificOutput.additionalContext).toContain("1. Run tests with node scripts/test.mjs");
    expect(fake.named("context_search")[0]?.args).toMatchObject({ query: "add language to books", datapack_id: DATAPACK_ID, agent_id: "claude" });
  });

  it("finds .baton.json from the cwd in the hook input, not from the process folder", async () => {
    const { ctx, out } = makeCtx({ dir: tempDir() });
    const project = tempDir();
    writeFileSync(join(project, ".baton.json"), JSON.stringify({ datapackId: "dp-from-project", name: "p" }));
    await runHook(ctx, { readStdin: async () => input(project, "do the thing") });
    expect(out).toHaveLength(1);
  });

  it("says so when there is nothing yet", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => ({ results: { knowledge_base: [], memory: [], conversation: { hits: [], thread: [] } }, match_quality: "low" });
    const t = configured(fake);
    await runHook(t.ctx, { readStdin: async () => input(t.dir, "anything at all") });
    expect(JSON.parse(t.out[0] ?? "{}").hookSpecificOutput.additionalContext).toContain("no notes from earlier agents");
  });

  it("prints nothing and never throws on bad input", async () => {
    const cases: Array<[string, () => Promise<string>]> = [
      ["bad json", async () => "not json"],
      ["empty stdin", async () => ""],
      ["no prompt", async () => JSON.stringify({ cwd: "." })],
      ["slash command", async () => JSON.stringify({ prompt: "/clear" })],
      ["tiny prompt", async () => JSON.stringify({ prompt: "ok" })],
      ["stdin fails", () => Promise.reject(new Error("closed"))],
    ];
    for (const [name, readStdin] of cases) {
      const { ctx, out } = configured();
      await expect(runHook(ctx, { readStdin }), name).resolves.toBeUndefined();
      expect(out, name).toEqual([]);
    }
  });

  it("prints nothing when Meko fails", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => {
      throw new Error("Meko is down");
    };
    const t = configured(fake);
    await runHook(t.ctx, { readStdin: async () => input(t.dir, "add something") });
    expect(t.out).toEqual([]);
  });

  it("prints nothing when no .baton.json is found", async () => {
    const { ctx, out, fake } = makeCtx();
    await runHook(ctx, { readStdin: async () => input(ctx.cwd, "add something useful") });
    expect(out).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it("gives up after the time limit and prints nothing", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => new Promise(() => undefined);
    const t = configured(fake);
    const started = Date.now();
    await runHook(t.ctx, { readStdin: async () => input(t.dir, "add something slow"), timeoutMs: 150 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(t.out).toEqual([]);
  });

  it("logs the recall and errors to BATON_HOOK_LOG only", async () => {
    const log = join(tempDir(), "recall.jsonl");
    const t = configured(undefined, { BATON_HOOK_LOG: log });
    await runHook(t.ctx, { readStdin: async () => input(t.dir, "add language") });
    const [line] = readFileSync(log, "utf8").trim().split("\n");
    expect(JSON.parse(line ?? "{}")).toMatchObject({ event: "recall", memories: 2, matchQuality: "mid", tokensSaved: 9600 });
    expect(JSON.parse(line ?? "{}").tokens).toBeGreaterThan(10);

    await runHook(makeCtx({ env: { BATON_HOOK_LOG: log } }).ctx, { readStdin: async () => "garbage" });
    const lines = readFileSync(log, "utf8").trim().split("\n");
    expect(JSON.parse(lines.at(-1) ?? "{}").event).toBe("error");
  });

  it("works through runCli, exits 0 and never prints the key", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, ".baton.json"), JSON.stringify({ datapackId: DATAPACK_ID, name: "x" }));
    const out: string[] = [];
    const err: string[] = [];
    const deps: CliDeps = {
      cwd: dir,
      env: { MEKO_API_KEY: "mko_tkn_hook_secret" },
      out: (line) => out.push(line),
      err: (line) => err.push(line),
      createClient: () => new FakeMeko(),
      readStdin: async () => input(dir, "add language to books"),
    };
    expect(await runCli(["hook", "claude"], deps)).toBe(0);
    expect(out).toHaveLength(1);
    expect(out.join("") + err.join("")).not.toContain("mko_tkn_hook_secret");

    // A missing key must not block the prompt either.
    out.length = 0;
    const noKey: CliDeps = { ...deps, env: {}, createClient: undefined };
    expect(await runCli(["hook", "claude"], noKey)).toBe(0);
    expect(out).toEqual([]);
  });
});
