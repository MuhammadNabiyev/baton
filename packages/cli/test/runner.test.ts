import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentCommand } from "../src/bench/agents.js";
import { locateRepo } from "../src/bench/paths.js";
import { runBench, type BenchRunOptions } from "../src/bench/runner.js";
import type { AgentOutcome } from "../src/bench/spawn.js";
import { applyOverlay } from "../src/bench/workspace.js";
import { DATAPACK_ID, makeCtx, tempDir } from "./helpers.js";

const repo = locateRepo(undefined, import.meta.dirname);

const CODEX_OUT = [
  JSON.stringify({ type: "item.completed", item: { id: "i1", type: "command_execution", command: "node scripts/test.mjs", exit_code: 0 } }),
  JSON.stringify({ type: "turn.completed", usage: { input_tokens: 2000, cached_input_tokens: 1500, output_tokens: 150 } }),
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
    ...overrides,
  };
}

describe("runBench --dry-run", () => {
  it("prints the commands and touches nothing", async () => {
    const { ctx, out, fake } = makeCtx({ env: { MEKO_API_KEY: "mko_tkn_x" } });
    const resultsDir = tempDir();
    let spawned = 0;
    const results = await runBench(
      ctx,
      { ...repo, resultsDir: join(resultsDir, "nested") },
      options({ agent: "alternate", condition: "meko", task: "all", runs: 2, dryRun: true }),
      {
        spawnAgent: async () => {
          spawned += 1;
          throw new Error("must not run");
        },
        now: () => new Date(2026, 11, 20, 10, 0, 0),
      },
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
    expect(text).not.toContain("mko_tkn_x");
  });
});

function fakeAgent(record: { cwd: string; files: string[]; hadKey: boolean; command?: AgentCommand }[], solution: boolean) {
  return async (command: AgentCommand): Promise<AgentOutcome> => {
    record.push({ cwd: command.cwd, files: readdirSync(command.cwd), hadKey: command.env.MEKO_API_KEY !== undefined, command });
    if (solution) applyOverlay(command.cwd, join(repo.solutionsDir, "T3"));
    return { exitCode: solution ? 0 : 1, stdout: CODEX_OUT, stderr: solution ? "" : "sandbox denied\nbye", timedOut: false, wallMs: 4321 };
  };
}

describe("runBench with a fake agent", () => {
  it("grades a good run, records tokens and appends a jsonl row", async () => {
    const { ctx, fake } = makeCtx({ env: { MEKO_API_KEY: "mko_tkn_x", PATH: process.env.PATH } });
    const resultsDir = tempDir();
    const tmpRoot = tempDir();
    const seen: Array<{ cwd: string; files: string[]; hadKey: boolean }> = [];
    const results = await runBench(
      ctx,
      { ...repo, resultsDir },
      options({ condition: "meko", datapack: DATAPACK_ID, experiment: "unit", tmpRoot }),
      { spawnAgent: fakeAgent(seen, true), now: () => new Date(2026, 11, 20, 10, 0, 0) },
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
      inputTokens: 2000,
      cachedTokens: 1500,
      outputTokens: 150,
      totalTokens: 2150,
      uncachedTokens: 650,
      shellCommands: 1,
      mekoCalls: 0,
      wallMs: 4321,
      error: null,
    });
    expect(seen[0]?.files).toContain("AGENTS.md");
    expect(seen[0]?.files).toContain("CLAUDE.md");
    expect(seen[0]?.hadKey).toBe(true);
    expect(fake.calls).toEqual([]);

    const lines = readFileSync(join(resultsDir, "2026-12-20.jsonl"), "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!).pass).toBe(true);
    expect(readdirSync(tmpRoot)).toEqual([]);
  });

  it("marks an untouched workspace as failed and keeps the error", async () => {
    const { ctx } = makeCtx({ env: { MEKO_API_KEY: "mko_tkn_x", PATH: process.env.PATH } });
    const seen: Array<{ cwd: string; files: string[]; hadKey: boolean }> = [];
    const [result] = await runBench(
      ctx,
      { ...repo, resultsDir: tempDir() },
      options({ condition: "baseline", tmpRoot: tempDir(), keep: false }),
      { spawnAgent: fakeAgent(seen, false), now: () => new Date(2026, 11, 20, 10, 0, 0) },
    );
    expect(result).toMatchObject({ pass: false, hiddenPass: false, suitePass: true, mekoCalls: 0, datapackId: null });
    expect(result?.error).toContain("exited with 1");
    expect(result?.failure).toBeTruthy();
    expect(seen[0]?.files).not.toContain("AGENTS.md");
    expect(seen[0]?.hadKey).toBe(false);
  });

  it("creates a fresh datapack for a meko run without --datapack and needs the key", async () => {
    const { ctx, fake } = makeCtx({ env: { MEKO_API_KEY: "mko_tkn_x", PATH: process.env.PATH } });
    const seen: Array<{ cwd: string; files: string[]; hadKey: boolean }> = [];
    const [result] = await runBench(ctx, { ...repo, resultsDir: tempDir() }, options({ condition: "meko", tmpRoot: tempDir(), experiment: "fresh" }), {
      spawnAgent: fakeAgent(seen, true),
      now: () => new Date(2026, 11, 20, 10, 0, 0),
    });
    expect(fake.named("datapack_create")[0]?.args).toMatchObject({ name: "baton-bench-fresh", conversation_id: expect.any(String) });
    expect(result?.datapackId).toBe(DATAPACK_ID);

    const noKey = makeCtx({ env: {} });
    await expect(
      runBench(noKey.ctx, { ...repo, resultsDir: tempDir() }, options({ condition: "meko", tmpRoot: tempDir() }), { spawnAgent: fakeAgent([], true), now: () => new Date() }),
    ).rejects.toThrow(/MEKO_API_KEY is not set/);
  });

  it("rejects bad input", async () => {
    const { ctx } = makeCtx();
    const deps = { spawnAgent: fakeAgent([], true), now: () => new Date() };
    await expect(runBench(ctx, repo, options({ task: "T9", dryRun: true }), deps)).rejects.toThrow(/Unknown task/);
    await expect(runBench(ctx, repo, options({ runs: 0, dryRun: true }), deps)).rejects.toThrow(/positive integer/);
  });
});
