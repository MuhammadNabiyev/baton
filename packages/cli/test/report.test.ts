import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildReport, computeStats, loadResults, median, renderMarkdown } from "../src/bench/report.js";
import type { RunResult } from "../src/bench/types.js";
import { tempDir } from "./helpers.js";

let counter = 0;
function row(overrides: Partial<RunResult>): RunResult {
  counter += 1;
  return {
    ts: `2026-12-20T10:${String(counter).padStart(2, "0")}:00.000Z`,
    experiment: "e1",
    agent: "codex",
    condition: "baseline",
    task: "T1",
    run: 1,
    model: null,
    datapackId: null,
    pass: true,
    hiddenPass: true,
    suitePass: true,
    policyPass: true,
    inputTokens: 1000,
    cachedTokens: 500,
    outputTokens: 100,
    reasoningTokens: null,
    totalTokens: 1100,
    uncachedTokens: 600,
    costUsd: null,
    turns: 3,
    shellCommands: 10,
    mekoCalls: 0,
    mekoByTool: {},
    wallMs: 60_000,
    agentExit: 0,
    timedOut: false,
    error: null,
    failure: null,
    ...overrides,
  };
}

describe("median", () => {
  it("handles odd, even, empty and nulls", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(median([null, undefined, 5])).toBe(5);
  });
});

describe("buildReport", () => {
  const rows = [
    row({ condition: "baseline", totalTokens: 1000, uncachedTokens: 800, shellCommands: 20, pass: false }),
    row({ condition: "baseline", totalTokens: 1200, uncachedTokens: 900, shellCommands: 24 }),
    row({ condition: "baseline", totalTokens: 1100, uncachedTokens: 850, shellCommands: 22 }),
    row({ condition: "meko", agent: "claude", totalTokens: 600, uncachedTokens: 400, shellCommands: 10, mekoCalls: 2 }),
    row({ condition: "meko", agent: "codex", totalTokens: 500, uncachedTokens: 300, shellCommands: 8, mekoCalls: 3 }),
    row({ condition: "meko", agent: "claude", totalTokens: 400, uncachedTokens: 200, shellCommands: 6, mekoCalls: 2 }),
  ];
  const report = buildReport(rows, new Date("2026-12-21T00:00:00Z"));

  it("computes per-condition stats", () => {
    expect(report.conditions.baseline).toMatchObject({ runs: 3, passes: 2, medianTotalTokens: 1100, medianShellCommands: 22 });
    expect(report.conditions.meko).toMatchObject({ runs: 3, passRate: 1, medianTotalTokens: 500, medianMekoCalls: 2, medianWallSec: 60 });
  });

  it("computes savings", () => {
    expect(report.savings.medianTotalTokensPct).toBeCloseTo(54.5, 1);
    expect(report.savings.medianShellCommandsPct).toBeCloseTo(63.6, 1);
    expect(report.savings.passRatePoints).toBeCloseTo(33.3, 1);
  });

  it("groups by task and agent", () => {
    expect(Object.keys(report.byTask)).toEqual(["T1"]);
    expect(report.byAgent.claude?.meko?.runs).toBe(2);
    expect(report.byAgent.codex?.baseline?.runs).toBe(3);
  });

  it("builds a learning curve by position within each task series", () => {
    expect(report.learningCurve.meko?.map((point) => point.medianTotalTokens)).toEqual([600, 500, 400]);
    expect(report.learningCurve.meko?.map((point) => point.n)).toEqual([1, 2, 3]);
  });

  it("renders markdown with both conditions and a savings line", () => {
    const markdown = renderMarkdown(report);
    expect(markdown).toContain("| baseline | 3 | 67% | 1,100 |");
    expect(markdown).toContain("| meko | 3 | 100% | 500 |");
    expect(markdown).toContain("Savings with Meko: tokens 54.5%");
    expect(markdown).toContain("## Learning curve (meko)");
  });

  it("copes with a single condition", () => {
    const only = buildReport([row({})]);
    expect(only.savings.medianTotalTokensPct).toBeNull();
    expect(renderMarkdown(only)).toContain("| meko | 0 | - |");
  });
});

describe("computeStats and loadResults", () => {
  it("averages cost and ignores nulls", () => {
    expect(computeStats([row({ costUsd: 0.1 }), row({ costUsd: 0.3 }), row({ costUsd: null })]).meanCostUsd).toBeCloseTo(0.2, 4);
  });

  it("loads jsonl files and skips damaged lines", () => {
    const dir = tempDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "2026-12-20.jsonl"), `${JSON.stringify(row({}))}\nnot json\n{"task":"T1"}\n${JSON.stringify(row({ condition: "meko" }))}\n`);
    writeFileSync(join(dir, "report.json"), "{}");
    expect(loadResults(dir)).toHaveLength(2);
    expect(loadResults(join(dir, "missing"))).toEqual([]);
  });
});
