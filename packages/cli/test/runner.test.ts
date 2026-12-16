import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentCommand } from "../src/bench/agents.js";
import { locateRepo } from "../src/bench/paths.js";
import { readHookLog, runBench, type BenchDeps, type BenchRunOptions } from "../src/bench/runner.js";
import type { AgentOutcome } from "../src/bench/spawn.js";
import { applyOverlay } from "../src/bench/workspace.js";
import { DATAPACK_ID, FakeMeko, makeCtx, tempDir } from "./helpers.js";

const repo = locateRepo(undefined, import.meta.dirname);
const naiveDir = (task: string) => join(repo.root, "bench", "naive", task);
const NOW = () => new Date(2026, 11, 20, 10, 0, 0);
const T3_PROMPT = readFileSync(join(repo.tasksDir, "T3", "prompt.txt"), "utf8").trim();

const CODEX_OUT = [
  JSON.stringify({ type: "item.completed", item: { id: "i1", type: "command_execution", command: "node scripts/test.mjs", exit_code: 0 } }),
  JSON.stringify({ type: "turn.completed", usage: { input_tokens: 2000, cached_input_tokens: 1500, output_tokens: 150 } }),
].join("\n");

const CLAUDE_OUT = [
  JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "u1", name: "Bash", input: { command: "node scripts/test.mjs" } }] } }),
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    num_turns: 4,
    total_cost_usd: 0.05,
    result: "done",
    usage: { input_tokens: 10, cache_read_input_tokens: 900, cache_creation_input_tokens: 90, output_tokens: 120 },
  }),
].join("\n");

function options(overrides: Partial<BenchRunOptions>): BenchRunOptions {
  return {
    agent: "codex",
    condition: "baseline",
    task: "T3",
    runs: 1,
    dryRun: false,
    keep: false,
    timeoutMin: 5,
    claudeFormat: "stream-json",
    agentArgs: [],
    hookCommand: "node /somewhere/dist/index.js hook claude",
    ...overrides,
  };
}

interface Seen {
  command: AgentCommand;
  files: string[];
  settings: string | undefined;
  agentsMd: string | undefined;
}

/** Stands in for the agent: records what the workspace looked like, optionally applies a solution, returns canned output. */
function fakeAgent(seen: Seen[], overlay: string | undefined, stdout = CODEX_OUT, hookLogLine?: Record<string, unknown>): BenchDeps["spawnAgent"] {
  return async (command): Promise<AgentOutcome> => {
    const read = (rel: string) => (existsSync(join(command.cwd, rel)) ? readFileSync(join(command.cwd, rel), "utf8") : undefined);
    seen.push({ command, files: readdirSync(command.cwd), settings: read(join(".claude", "settings.json")), agentsMd: read("AGENTS.md") });
    if (overlay) applyOverlay(command.cwd, overlay);
    const log = command.env.BATON_HOOK_LOG;
    if (log && hookLogLine) {
      mkdirSync(dirname(log), { recursive: true });
      writeFileSync(log, `${JSON.stringify(hookLogLine)}\n`);
    }
    return { exitCode: overlay ? 0 : 1, stdout, stderr: overlay ? "" : "sandbox denied\nbye", timedOut: false, wallMs: 4321 };
  };
}

const deps = (spawnAgent: BenchDeps["spawnAgent"]): BenchDeps => ({ spawnAgent, now: NOW });
const mekoEnv = { MEKO_API_KEY: "mko_tkn_x", PATH: process.env.PATH };

describe("runBench --dry-run", () => {
  it("prints the commands and touches nothing", async () => {
    const { ctx, out, fake } = makeCtx({ env: { MEKO_API_KEY: "mko_tkn_x" } });
    const resultsDir = tempDir();
    let spawned = 0;
    const results = await runBench(
      ctx,
      { ...repo, resultsDir: join(resultsDir, "nested") },
      options({ agent: "alternate", condition: "meko", task: "all", runs: 2, dryRun: true }),
      deps(async () => {
        spawned += 1;
        throw new Error("must not run");
      }),
    );
    const text = out.join("\n");
    expect(results).toEqual([]);
    expect(spawned).toBe(0);
    expect(fake.calls).toEqual([]);
    expect(existsSync(join(resultsDir, "nested"))).toBe(false);
    expect((text.match(/^\[\d+\/6\]/gm) ?? []).length).toBe(6);
    expect(text).toContain("$ codex exec --json");
    expect(text).toContain("$ claude -p");
    expect(text).toContain("<new-datapack-id>");
    expect(text).toContain("hook, command: node /somewhere/dist/index.js hook claude");
    expect(text).toContain("same code as `baton exec`");
    expect(text).toContain("saved to Meko");
    expect(text).not.toContain("mko_tkn_x");
  });

  it("says reviewer comments are discarded in the baseline", async () => {
    const { ctx, out } = makeCtx();
    await runBench(ctx, repo, options({ condition: "baseline", dryRun: true }), deps(fakeAgent([], undefined)));
    expect(out.join("\n")).toContain("discarded");
  });
});

describe("runBench with a fake agent", () => {
  it("meko + codex: recall is put in front of the task, graded, saved raw, and recorded", async () => {
    const { ctx, fake } = makeCtx({ env: mekoEnv });
    const resultsDir = tempDir();
    const tmpRoot = tempDir();
    const seen: Seen[] = [];
    const results = await runBench(
      ctx,
      { ...repo, resultsDir },
      options({ condition: "meko", datapack: DATAPACK_ID, experiment: "unit", tmpRoot }),
      deps(fakeAgent(seen, join(repo.solutionsDir, "T3"))),
    );

    expect(results).toHaveLength(1);
    const result = results[0]!;
    expect(result).toMatchObject({
      agent: "codex",
      condition: "meko",
      task: "T3",
      run: 1,
      experiment: "unit",
      datapackId: DATAPACK_ID,
      model: "gpt-6.1-sol",
      pass: true,
      hiddenPass: true,
      suitePass: true,
      policyPass: true,
      failedChecks: [],
      reviewComments: 0,
      inputTokens: 2000,
      cachedTokens: 1500,
      outputTokens: 150,
      totalTokens: 2150,
      uncachedTokens: 650,
      shellCommands: 1,
      commands: ["node scripts/test.mjs"],
      mekoCalls: 0,
      recallMemories: 2,
      matchQuality: "mid",
      recallTokensSaved: 9600,
      recallError: null,
      wallMs: 4321,
      error: null,
    });
    expect(result.recallTokens).toBeGreaterThan(20);

    // The agent got the notes in front of the task, through stdin, and the block that asks for a note at the end.
    const stdin = seen[0]?.command.stdin ?? "";
    expect(stdin.startsWith("Baton recall:")).toBe(true);
    expect(stdin).toContain("Run tests with node scripts/test.mjs");
    expect(stdin.endsWith(`Task:\n${T3_PROMPT}`)).toBe(true);
    expect(seen[0]?.files).toEqual(expect.arrayContaining(["AGENTS.md", "CLAUDE.md", ".baton.json"]));
    expect(seen[0]?.agentsMd).toContain("added to your task automatically");
    expect(seen[0]?.agentsMd).toContain("memory_add");
    expect(fake.named("context_search")[0]?.args).toMatchObject({ datapack_id: DATAPACK_ID, agent_id: "codex" });

    const line = readFileSync(join(resultsDir, "2026-12-20.jsonl"), "utf8").trim();
    expect(JSON.parse(line).pass).toBe(true);
    expect(readFileSync(join(resultsDir, "raw", "unit-meko-T3-r1-codex.jsonl"), "utf8")).toBe(CODEX_OUT);
    expect(readdirSync(tmpRoot)).toEqual([]);
  });

  it("meko + claude: the workspace gets the recall hook and the result reads the hook log", async () => {
    const { ctx } = makeCtx({ env: mekoEnv });
    const resultsDir = tempDir();
    const seen: Seen[] = [];
    const logLine = { event: "recall", memories: 3, tokens: 210, ms: 900, matchQuality: "high", tokensSaved: 7000 };
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir },
      options({ agent: "claude", condition: "meko", datapack: DATAPACK_ID, experiment: "unit", tmpRoot: tempDir() }),
      deps(fakeAgent(seen, join(repo.solutionsDir, "T3"), CLAUDE_OUT, logLine)),
    );

    const settings = JSON.parse(seen[0]?.settings ?? "{}") as { hooks: { UserPromptSubmit: Array<{ hooks: Array<{ command: string }> }> } };
    expect(settings.hooks.UserPromptSubmit[0]?.hooks[0]?.command).toBe("node /somewhere/dist/index.js hook claude");
    expect(seen[0]?.command.env.BATON_HOOK_LOG).toMatch(/recall\.jsonl$/);
    expect(seen[0]?.command.env.MEKO_API_KEY).toBe("mko_tkn_x");
    expect(seen[0]?.command.args[1]).toBe(T3_PROMPT);
    expect(result).toMatchObject({
      agent: "claude",
      pass: true,
      recallMemories: 3,
      recallTokens: 210,
      recallMs: 900,
      matchQuality: "high",
      recallTokensSaved: 7000,
      recallError: null,
      shellCommands: 1,
      commands: ["node scripts/test.mjs"],
      costUsd: 0.05,
      turns: 4,
    });
    expect(existsSync(join(resultsDir, "raw", "unit-meko-T3-r1-claude.recall.jsonl"))).toBe(true);
  });

  it("meko + claude: a hook that never ran is recorded, not hidden", async () => {
    const { ctx } = makeCtx({ env: mekoEnv });
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir: tempDir() },
      options({ agent: "claude", condition: "meko", datapack: DATAPACK_ID, tmpRoot: tempDir() }),
      deps(fakeAgent([], join(repo.solutionsDir, "T3"), CLAUDE_OUT)),
    );
    expect(result?.recallMemories).toBeNull();
    expect(result?.recallError).toMatch(/never ran/);
  });

  it("baseline: no recall, no hook, no Meko key; failed conventions are printed and dropped", async () => {
    const { ctx, out, fake } = makeCtx({ env: mekoEnv });
    const seen: Seen[] = [];
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir: tempDir() },
      options({ agent: "claude", condition: "baseline", tmpRoot: tempDir() }),
      deps(fakeAgent(seen, naiveDir("T3"), CLAUDE_OUT)),
    );
    expect(result).toMatchObject({ pass: false, hiddenPass: false, suitePass: true, policyPass: true, mekoCalls: 0, datapackId: null, recallMemories: null, reviewComments: 2 });
    expect(result?.failedChecks).toEqual(["T3.trimmed", "T3.unique-name"]);
    expect(out.join("\n")).toContain("review [T3.trimmed]: Shelf names are trimmed");
    expect(out.join("\n")).toContain("review [T3.unique-name]");
    expect(fake.calls).toEqual([]);
    expect(seen[0]?.settings).toBeUndefined();
    expect(seen[0]?.agentsMd).toBeUndefined();
    expect(seen[0]?.command.env.MEKO_API_KEY).toBeUndefined();
  });

  it("meko: each failed convention check becomes a review memory from the reviewer", async () => {
    const { ctx, fake } = makeCtx({ env: mekoEnv });
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir: tempDir() },
      options({ condition: "meko", datapack: DATAPACK_ID, tmpRoot: tempDir() }),
      deps(fakeAgent([], naiveDir("T3"))),
    );
    expect(result?.reviewComments).toBe(2);
    const saved = fake.named("memory_add");
    expect(saved).toHaveLength(2);
    expect(saved[0]?.args).toMatchObject({ agent_id: "reviewer", datapack_id: DATAPACK_ID });
    expect(saved[0]?.args.text).toContain("[review]");
    expect(saved[0]?.args.text).toContain("Add `createShelf(name)` to the shelves module.");
    expect(JSON.parse(saved[0]?.args.metadata as string)).toEqual({ kind: "review", task: "T3", check: "T3.trimmed" });
    expect(JSON.parse(saved[1]?.args.metadata as string)).toMatchObject({ check: "T3.unique-name" });
  });

  it("an untouched workspace fails the spec checks and keeps the agent error", async () => {
    const { ctx } = makeCtx({ env: { PATH: process.env.PATH } });
    const [result] = await runBench(ctx, { ...repo, resultsDir: tempDir() }, options({ condition: "baseline", tmpRoot: tempDir() }), deps(fakeAgent([], undefined)));
    expect(result).toMatchObject({ pass: false, hiddenPass: false, suitePass: true });
    expect(result?.error).toContain("exited with 1");
    expect(result?.failedChecks).toContain("T3.shape");
    expect(result?.failure).toBeTruthy();
  });

  it("creates a fresh datapack for a meko run without --datapack, and needs the key", async () => {
    const { ctx, fake } = makeCtx({ env: mekoEnv });
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir: tempDir() },
      options({ condition: "meko", tmpRoot: tempDir(), experiment: "fresh" }),
      deps(fakeAgent([], join(repo.solutionsDir, "T3"))),
    );
    expect(fake.named("datapack_create")[0]?.args).toMatchObject({ name: "baton-bench-fresh", conversation_id: expect.any(String) });
    expect(result?.datapackId).toBe(DATAPACK_ID);

    const noKey = makeCtx({ env: {} });
    await expect(
      runBench(noKey.ctx, { ...repo, resultsDir: tempDir() }, options({ condition: "meko", tmpRoot: tempDir() }), deps(fakeAgent([], undefined))),
    ).rejects.toThrow(/MEKO_API_KEY is not set/);
  });

  it("a recall failure for Codex is recorded and the task is sent unchanged", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => {
      throw new Error("Meko is down");
    };
    const { ctx } = makeCtx({ fake, env: mekoEnv });
    const seen: Seen[] = [];
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir: tempDir() },
      options({ condition: "meko", datapack: DATAPACK_ID, tmpRoot: tempDir() }),
      deps(fakeAgent(seen, join(repo.solutionsDir, "T3"))),
    );
    expect(result?.recallError).toBe("Meko is down");
    expect(seen[0]?.command.stdin).toBe(T3_PROMPT);
  });

  it("rejects bad input", async () => {
    const { ctx } = makeCtx();
    const d = deps(fakeAgent([], undefined));
    await expect(runBench(ctx, repo, options({ task: "T9", dryRun: true }), d)).rejects.toThrow(/Unknown task/);
    await expect(runBench(ctx, repo, options({ runs: 0, dryRun: true }), d)).rejects.toThrow(/positive integer/);
  });
});

describe("readHookLog", () => {
  it("reads the first recall event, or explains why there is none", () => {
    const dir = tempDir();
    const good = join(dir, "good.jsonl");
    writeFileSync(good, `${JSON.stringify({ event: "recall", memories: 0, tokens: 12, ms: 5, matchQuality: null, tokensSaved: null })}\nnot json\n`);
    expect(readHookLog(good)).toMatchObject({ memories: 0, tokens: 12, error: null });

    const bad = join(dir, "bad.jsonl");
    writeFileSync(bad, `${JSON.stringify({ event: "error", message: "no answer within 8000 ms" })}\n`);
    expect(readHookLog(bad)).toMatchObject({ memories: null, error: "hook: no answer within 8000 ms" });
    expect(readHookLog(join(dir, "missing.jsonl")).error).toMatch(/never ran/);
  });
});
