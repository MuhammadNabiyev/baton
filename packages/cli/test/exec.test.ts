import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ChildSpec } from "../src/childProcess.js";
import { runExec } from "../src/commands/exec.js";
import { runCli, type CliDeps } from "../src/program.js";
import { DATAPACK_ID, FakeMeko, makeCtx } from "./helpers.js";

function setup(fake = new FakeMeko()) {
  const t = makeCtx({ fake });
  writeFileSync(join(t.dir, ".baton.json"), JSON.stringify({ datapackId: DATAPACK_ID, name: "x" }));
  const children: ChildSpec[] = [];
  const deps = {
    readStdin: async () => "task from stdin",
    runChild: async (spec: ChildSpec) => {
      children.push(spec);
      return 7;
    },
  };
  return { ...t, children, deps };
}

describe("baton exec", () => {
  it("puts the recalled notes in front of the last argument and returns the child's exit code", async () => {
    const { ctx, children, deps, fake, err } = setup();
    const code = await runExec(ctx, ["codex", "exec", "--json", "-m", "gpt-x", "add a shelf function"], {}, deps);
    expect(code).toBe(7);
    expect(children).toHaveLength(1);
    const spec = children[0]!;
    expect(spec.command).toBe("codex");
    expect(spec.args.slice(0, 4)).toEqual(["exec", "--json", "-m", "gpt-x"]);
    const prompt = spec.args.at(-1) ?? "";
    expect(prompt.startsWith("Baton recall: notes from earlier agents")).toBe(true);
    expect(prompt).toContain("1. Run tests with node scripts/test.mjs");
    expect(prompt.endsWith("Task:\nadd a shelf function")).toBe(true);
    expect(spec.stdin).toBeUndefined();
    expect(fake.named("context_search")[0]?.args).toMatchObject({ query: "add a shelf function", agent_id: "codex" });
    expect(err.join("\n")).toContain("recalled 2 memories");
  });

  it("reads the prompt from stdin when the command ends with -", async () => {
    const { ctx, children, deps } = setup();
    await runExec(ctx, ["codex", "exec", "--json", "-"], {}, deps);
    const spec = children[0]!;
    expect(spec.args).toEqual(["exec", "--json", "-"]);
    expect(spec.stdin?.endsWith("Task:\ntask from stdin")).toBe(true);
  });

  it("--task changes what is searched for, not what the agent is asked", async () => {
    const { ctx, fake, children, deps } = setup();
    await runExec(ctx, ["claude", "-p", "do the thing"], { task: "shelf naming rules" }, deps);
    expect(fake.named("context_search")[0]?.args.query).toBe("shelf naming rules");
    expect(children[0]?.args.at(-1)?.endsWith("Task:\ndo the thing")).toBe(true);
    expect(fake.named("context_search")[0]?.args.agent_id).toBe("claude");
  });

  it("runs the agent with the original prompt if recall fails", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => {
      throw new Error("Meko is down");
    };
    const { ctx, children, deps, err } = setup(fake);
    const code = await runExec(ctx, ["codex", "exec", "the task"], {}, deps);
    expect(code).toBe(7);
    expect(children[0]?.args.at(-1)).toBe("the task");
    expect(err.join("\n")).toContain("recall skipped (Meko is down)");
  });

  it("also runs the agent unchanged when there is no datapack", async () => {
    const t = makeCtx();
    const children: ChildSpec[] = [];
    const runChild = async (spec: ChildSpec) => {
      children.push(spec);
      return 0;
    };
    await runExec(t.ctx, ["codex", "exec", "the task"], {}, { readStdin: async () => "", runChild });
    expect(children[0]?.args.at(-1)).toBe("the task");
  });

  it("explains a command without a prompt", async () => {
    const { ctx, deps } = setup();
    await expect(runExec(ctx, [], {}, deps)).rejects.toThrow(/agent command/);
    await expect(runExec(ctx, ["codex", "exec", "--json"], {}, deps)).rejects.toThrow(/prompt last/);
  });

  it("works through commander with --", async () => {
    const dir = makeCtx().dir;
    writeFileSync(join(dir, ".baton.json"), JSON.stringify({ datapackId: DATAPACK_ID, name: "x" }));
    const children: ChildSpec[] = [];
    const deps: CliDeps = {
      cwd: dir,
      env: { MEKO_API_KEY: "k_secret_value" },
      out: () => undefined,
      err: () => undefined,
      createClient: () => new FakeMeko(),
      runChild: async (spec) => {
        children.push(spec);
        return 3;
      },
    };
    expect(await runCli(["exec", "--agent", "codex", "--", "codex", "exec", "--json", "-m", "m", "write it"], deps)).toBe(3);
    expect(children[0]?.command).toBe("codex");
    expect(children[0]?.args.slice(0, 3)).toEqual(["exec", "--json", "-m"]);
    expect(children[0]?.args.at(-1)?.endsWith("Task:\nwrite it")).toBe(true);
  });
});
