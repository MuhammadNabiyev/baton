import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildReport, computeStats, loadResults, mean, median, renderMarkdown } from "../src/bench/report.js";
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
    commands: [],
    mekoCalls: 0,
    mekoByTool: {},
    recallMemories: null,
    recallTokens: null,
    recallMs: null,
    matchQuality: null,
    recallTokensSaved: null,
    recallError: null,
    failedChecks: [],
    reviewComments: 0,
    wallMs: 60_000,
    agentExit: 0,
    timedOut: false,
    error: null,
    failure: null,
    ...overrides,
  };
}

describe("median and mean", () => {
  it("handle odd, even, empty and nulls", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(median([null, undefined, 5])).toBe(5);
    expect(mean([1, 2, 6])).toBe(3);
    expect(mean([null])).toBeNull();
  });
});

describe("buildReport", () => {
  const rows = [
    row({ condition: "baseline", agent: "claude", totalTokens: 1000, uncachedTokens: 800, outputTokens: 100, turns: 10, shellCommands: 20, pass: false, failedChecks: ["T1.lowercase", "T1.supported-languages"], wallMs: 90_000, costUsd: 0.3 }),
    row({ condition: "baseline", agent: "claude", totalTokens: 1200, uncachedTokens: 900, outputTokens: 120, turns: 12, shellCommands: 24, pass: false, failedChecks: ["T1.lowercase"], wallMs: 100_000, costUsd: 0.4 }),
    row({ condition: "baseline", agent: "codex", totalTokens: 1100, uncachedTokens: 850, outputTokens: 110, turns: 11, shellCommands: 22, wallMs: 80_000 }),
    row({ condition: "meko", agent: "claude", totalTokens: 600, uncachedTokens: 400, outputTokens: 60, turns: 6, shellCommands: 10, mekoCalls: 2, recallMemories: 0, recallTokens: 12, wallMs: 50_000, costUsd: 0.1, failedChecks: ["T1.lowercase"], pass: false }),
    row({ condition: "meko", agent: "codex", totalTokens: 500, uncachedTokens: 300, outputTokens: 50, turns: 5, shellCommands: 8, mekoCalls: 3, recallMemories: 3, recallTokens: 300, recallTokensSaved: 9000, matchQuality: "mid", wallMs: 40_000 }),
    row({ condition: "meko", agent: "claude", totalTokens: 400, uncachedTokens: 200, outputTokens: 40, turns: 4, shellCommands: 6, mekoCalls: 2, recallMemories: 4, recallTokens: 420, recallTokensSaved: 8000, wallMs: 30_000, costUsd: 0.05 }),
  ];
  const report = buildReport(rows, new Date("2026-12-21T00:00:00Z"));

  it("computes median and mean per condition", () => {
    const baseline = report.conditions.baseline!;
    const meko = report.conditions.meko!;
    expect(baseline).toMatchObject({ runs: 3, passes: 1 });
    expect(baseline.passRate).toBeCloseTo(1 / 3, 5);
    expect(baseline.totalTokens).toEqual({ median: 1100, mean: 1100 });
    expect(baseline.uncachedTokens.median).toBe(850);
    expect(baseline.costUsd).toEqual({ median: 0.35, mean: 0.35 });
    expect(baseline.failedChecks.mean).toBe(1);
    expect(meko.passRate).toBeCloseTo(2 / 3, 5);
    expect(meko.totalTokens).toEqual({ median: 500, mean: 500 });
    expect(meko.wallMs).toEqual({ median: 40_000, mean: 40_000 });
    expect(meko.shellCommands).toEqual({ median: 8, mean: 8 });
    expect(meko.turns.median).toBe(5);
  });

  it("summarises recall for the meko runs", () => {
    const meko = report.conditions.meko!;
    expect(meko.recallMemories.median).toBe(3);
    expect(meko.recallTokensSaved.median).toBe(8500);
    expect(meko.recallHitRate).toBeCloseTo(2 / 3, 5);
    expect(report.conditions.baseline?.recallHitRate).toBeNull();
  });

  it("computes savings from the medians", () => {
    expect(report.savings.totalTokensPct).toBeCloseTo(54.5, 1);
    expect(report.savings.uncachedTokensPct).toBeCloseTo(64.7, 1);
    expect(report.savings.shellCommandsPct).toBeCloseTo(63.6, 1);
    expect(report.savings.wallMsPct).toBeGreaterThan(0);
    expect(report.savings.passRatePoints).toBeCloseTo(33.3, 1);
  });

  it("splits by agent within each condition, and by task", () => {
    expect(report.byAgent.claude?.baseline?.runs).toBe(2);
    expect(report.byAgent.claude?.meko?.runs).toBe(2);
    expect(report.byAgent.codex?.baseline?.runs).toBe(1);
    expect(report.byAgent.codex?.meko?.totalTokens.median).toBe(500);
    expect(Object.keys(report.byTask)).toEqual(["T1"]);
  });

  it("builds a learning curve by run position within each task series", () => {
    expect(report.learningCurve.meko?.map((point) => point.medianTotalTokens)).toEqual([600, 500, 400]);
    expect(report.learningCurve.meko?.map((point) => point.n)).toEqual([1, 2, 3]);
    expect(report.learningCurve.meko?.map((point) => point.meanFailedChecks)).toEqual([1, 0, 0]);
    expect(report.learningCurve.baseline?.[0]).toMatchObject({ n: 1, runs: 1, passRate: 0, meanFailedChecks: 2 });
  });

  it("renders markdown with both conditions, agents, recall and the curve", () => {
    const markdown = renderMarkdown(report);
    expect(markdown).toContain("Cells show median (mean).");
    expect(markdown).toContain("| baseline | 3 | 33% | 850 (850) |");
    expect(markdown).toContain("| meko | 3 | 67% | 300 (300) |");
    expect(markdown).toContain("| claude baseline | 2 |");
    expect(markdown).toContain("| codex meko | 1 |");
    expect(markdown).toContain("uncached tokens 64.7%");
    expect(markdown).toContain("## Recall and review");
    expect(markdown).toContain("## Learning curve (meko)");
    expect(markdown).toContain("## Learning curve (baseline)");
  });

  it("copes with a single condition and with old rows that lack the new fields", () => {
    const old = { ...row({}), recallMemories: undefined, failedChecks: undefined, commands: undefined } as unknown as RunResult;
    const only = buildReport([old]);
    expect(only.savings.totalTokensPct).toBeNull();
    expect(only.conditions.baseline?.failedChecks).toEqual({ median: null, mean: null });
    expect(renderMarkdown(only)).toContain("| meko | 0 | - |");
  });
});

describe("computeStats and loadResults", () => {
  it("averages cost and ignores nulls", () => {
    expect(computeStats([row({ costUsd: 0.1 }), row({ costUsd: 0.3 }), row({ costUsd: null })]).costUsd.mean).toBeCloseTo(0.2, 4);
  });

  it("loads jsonl files, skips damaged lines and does not descend into raw/", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "2026-12-20.jsonl"), `${JSON.stringify(row({}))}\nnot json\n{"task":"T1"}\n${JSON.stringify(row({ condition: "meko" }))}\n`);
    writeFileSync(join(dir, "report.json"), "{}");
    mkdirSync(join(dir, "raw"));
    writeFileSync(join(dir, "raw", "x.jsonl"), `${JSON.stringify(row({}))}\n`);
    expect(loadResults(dir)).toHaveLength(2);
    expect(loadResults(join(dir, "missing"))).toEqual([]);
  });
});
