import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AgentName, Condition, RunResult } from "./types.js";

export interface Metric {
  median: number | null;
  mean: number | null;
}

export interface Stats {
  runs: number;
  passes: number;
  passRate: number;
  uncachedTokens: Metric;
  outputTokens: Metric;
  totalTokens: Metric;
  costUsd: Metric;
  turns: Metric;
  shellCommands: Metric;
  wallMs: Metric;
  mekoCalls: Metric;
  /** Hidden checks failed per run (0 means everything, conventions included, passed). */
  failedChecks: Metric;
  recallMemories: Metric;
  recallTokens: Metric;
  recallTokensSaved: Metric;
  /** Share of runs with recall data where Meko returned at least one memory. */
  recallHitRate: number | null;
}

export interface CurvePoint {
  /** Position in the series of runs of one task under one condition, 1 = first. */
  n: number;
  runs: number;
  passRate: number;
  medianUncachedTokens: number | null;
  medianTotalTokens: number | null;
  medianShellCommands: number | null;
  meanFailedChecks: number | null;
}

type Split = Partial<Record<Condition, Stats>>;

export interface Savings {
  /** Positive means Meko used less. Based on medians. Null when either side has no data. */
  uncachedTokensPct: number | null;
  outputTokensPct: number | null;
  totalTokensPct: number | null;
  costUsdPct: number | null;
  turnsPct: number | null;
  shellCommandsPct: number | null;
  wallMsPct: number | null;
  /** Meko pass rate minus baseline pass rate, in percentage points. */
  passRatePoints: number | null;
}

export interface Report {
  generatedAt: string;
  totalRuns: number;
  conditions: Split;
  savings: Savings;
  byAgent: Partial<Record<AgentName, Split>>;
  byTask: Record<string, Split>;
  learningCurve: Partial<Record<Condition, CurvePoint[]>>;
}

export function median(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? (nums[mid] as number) : ((nums[mid - 1] as number) + (nums[mid] as number)) / 2;
}

export function mean(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return nums.length === 0 ? null : nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function round(value: number | null, digits = 1): number | null {
  if (value === null) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function metric(values: Array<number | null | undefined>, digits = 1): Metric {
  return { median: round(median(values), digits), mean: round(mean(values), digits) };
}

export function computeStats(rows: RunResult[]): Stats {
  const passes = rows.filter((row) => row.pass).length;
  const withRecall = rows.filter((row) => typeof row.recallMemories === "number");
  return {
    runs: rows.length,
    passes,
    passRate: rows.length === 0 ? 0 : passes / rows.length,
    uncachedTokens: metric(rows.map((row) => row.uncachedTokens), 0),
    outputTokens: metric(rows.map((row) => row.outputTokens), 0),
    totalTokens: metric(rows.map((row) => row.totalTokens), 0),
    costUsd: metric(rows.map((row) => row.costUsd), 4),
    turns: metric(rows.map((row) => row.turns)),
    shellCommands: metric(rows.map((row) => row.shellCommands)),
    wallMs: metric(rows.map((row) => row.wallMs), 0),
    mekoCalls: metric(rows.map((row) => row.mekoCalls)),
    failedChecks: metric(rows.map((row) => (row.failedChecks ? row.failedChecks.length : null))),
    recallMemories: metric(rows.map((row) => row.recallMemories)),
    recallTokens: metric(rows.map((row) => row.recallTokens), 0),
    recallTokensSaved: metric(rows.map((row) => row.recallTokensSaved), 0),
    recallHitRate: withRecall.length === 0 ? null : withRecall.filter((row) => (row.recallMemories ?? 0) > 0).length / withRecall.length,
  };
}

function split(rows: RunResult[]): Split {
  const out: Split = {};
  for (const condition of ["baseline", "meko"] as const) {
    const part = rows.filter((row) => row.condition === condition);
    if (part.length > 0) out[condition] = computeStats(part);
  }
  return out;
}

function savingPct(baseline: number | null | undefined, meko: number | null | undefined): number | null {
  if (baseline === null || baseline === undefined || meko === null || meko === undefined || baseline === 0) return null;
  return round(((baseline - meko) / baseline) * 100);
}

function computeSavings(baseline: Stats | undefined, meko: Stats | undefined): Savings {
  const pct = (pick: (stats: Stats) => Metric) => (baseline && meko ? savingPct(pick(baseline).median, pick(meko).median) : null);
  return {
    uncachedTokensPct: pct((s) => s.uncachedTokens),
    outputTokensPct: pct((s) => s.outputTokens),
    totalTokensPct: pct((s) => s.totalTokens),
    costUsdPct: pct((s) => s.costUsd),
    turnsPct: pct((s) => s.turns),
    shellCommandsPct: pct((s) => s.shellCommands),
    wallMsPct: pct((s) => s.wallMs),
    passRatePoints: baseline && meko ? round((meko.passRate - baseline.passRate) * 100) : null,
  };
}

/** n-th run of each (experiment, task) series under one condition, so the curve shows whether later runs get cheaper and better. */
function learningCurve(rows: RunResult[], condition: Condition): CurvePoint[] {
  const series = new Map<string, RunResult[]>();
  for (const row of rows.filter((entry) => entry.condition === condition)) {
    const key = `${row.experiment}|${row.task}`;
    const list = series.get(key) ?? [];
    list.push(row);
    series.set(key, list);
  }
  const byPosition: RunResult[][] = [];
  for (const list of series.values()) {
    list.sort((a, b) => a.ts.localeCompare(b.ts));
    list.forEach((row, index) => {
      (byPosition[index] ??= []).push(row);
    });
  }
  return byPosition.map((group, index) => ({
    n: index + 1,
    runs: group.length,
    passRate: group.filter((row) => row.pass).length / group.length,
    medianUncachedTokens: round(median(group.map((row) => row.uncachedTokens)), 0),
    medianTotalTokens: round(median(group.map((row) => row.totalTokens)), 0),
    medianShellCommands: round(median(group.map((row) => row.shellCommands))),
    meanFailedChecks: round(mean(group.map((row) => (row.failedChecks ? row.failedChecks.length : null))), 2),
  }));
}

export function buildReport(rows: RunResult[], now = new Date()): Report {
  const conditions = split(rows);
  const byTask: Report["byTask"] = {};
  for (const task of [...new Set(rows.map((row) => row.task))].sort()) {
    byTask[task] = split(rows.filter((row) => row.task === task));
  }
  const byAgent: Report["byAgent"] = {};
  for (const agent of [...new Set(rows.map((row) => row.agent))].sort()) {
    byAgent[agent] = split(rows.filter((row) => row.agent === agent));
  }
  const curve: Report["learningCurve"] = {};
  for (const condition of ["baseline", "meko"] as const) {
    const points = learningCurve(rows, condition);
    if (points.length > 0) curve[condition] = points;
  }
  return {
    generatedAt: now.toISOString(),
    totalRuns: rows.length,
    conditions,
    savings: computeSavings(conditions.baseline, conditions.meko),
    byAgent,
    byTask,
    learningCurve: curve,
  };
}

/** Read every *.jsonl in a directory (not its subfolders), or a single file. Lines that are not valid result rows are skipped. */
export function loadResults(source: string): RunResult[] {
  if (!existsSync(source)) return [];
  const files = statSync(source).isDirectory()
    ? readdirSync(source).filter((name) => name.endsWith(".jsonl")).sort().map((name) => join(source, name))
    : [source];
  const rows: RunResult[] = [];
  for (const file of files) {
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line) as RunResult;
        if (row && typeof row.task === "string" && (row.condition === "baseline" || row.condition === "meko")) rows.push(row);
      } catch {
        // Skip a damaged line rather than failing the whole report.
      }
    }
  }
  return rows;
}

function num(value: number | null, suffix = ""): string {
  return value === null ? "-" : `${value.toLocaleString("en-US")}${suffix}`;
}

/** "median (mean)", or "-" when there is no data. */
function pair(m: Metric, scale = 1, suffix = "", digits = 0): string {
  if (m.median === null) return "-";
  const fmt = (value: number) => (value / scale).toLocaleString("en-US", { maximumFractionDigits: digits });
  return `${fmt(m.median)} (${m.mean === null ? "-" : fmt(m.mean)})${suffix}`;
}

function row(label: string, stats: Stats | undefined): string {
  if (!stats) return `| ${label} | 0 | - | - | - | - | - | - | - | - |`;
  return [
    label,
    String(stats.runs),
    `${Math.round(stats.passRate * 100)}%`,
    pair(stats.uncachedTokens),
    pair(stats.outputTokens),
    pair(stats.totalTokens),
    pair(stats.costUsd, 1, "", 3),
    pair(stats.turns, 1, "", 1),
    pair(stats.shellCommands, 1, "", 1),
    pair(stats.wallMs, 1000, "s"),
  ].reduce((line, cell) => `${line} ${cell} |`, "|");
}

const HEADER = [
  "| | Runs | Pass | Uncached tokens | Output tokens | Total tokens | Cost USD | Turns | Shell cmds | Wall |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
];

function recallRow(label: string, stats: Stats | undefined): string {
  if (!stats) return `| ${label} | 0 | - | - | - | - | - |`;
  const rate = stats.recallHitRate === null ? "-" : `${Math.round(stats.recallHitRate * 100)}%`;
  return `| ${label} | ${stats.runs} | ${pair(stats.recallMemories, 1, "", 1)} | ${rate} | ${pair(stats.recallTokens)} | ${pair(stats.recallTokensSaved)} | ${pair(stats.failedChecks, 1, "", 1)} |`;
}

export function renderMarkdown(report: Report): string {
  const lines: string[] = ["# Baton benchmark", "", `${report.totalRuns} runs, generated ${report.generatedAt}. Cells show median (mean).`, ""];

  lines.push("## Baseline vs Meko", "", ...HEADER, row("baseline", report.conditions.baseline), row("meko", report.conditions.meko), "");
  const s = report.savings;
  lines.push(
    "Saving with Meko, by median (positive means fewer):",
    "",
    `- uncached tokens ${num(s.uncachedTokensPct, "%")}, output tokens ${num(s.outputTokensPct, "%")}, total tokens ${num(s.totalTokensPct, "%")}`,
    `- cost ${num(s.costUsdPct, "%")}, turns ${num(s.turnsPct, "%")}, shell commands ${num(s.shellCommandsPct, "%")}, wall time ${num(s.wallMsPct, "%")}`,
    `- pass rate ${s.passRatePoints === null ? "-" : `${s.passRatePoints > 0 ? "+" : ""}${s.passRatePoints} points`}`,
    "",
  );

  lines.push("## By agent", "", ...HEADER);
  for (const [agent, parts] of Object.entries(report.byAgent)) {
    lines.push(row(`${agent} baseline`, parts?.baseline), row(`${agent} meko`, parts?.meko));
  }

  lines.push("", "## By task", "", ...HEADER);
  for (const [task, parts] of Object.entries(report.byTask)) {
    lines.push(row(`${task} baseline`, parts.baseline), row(`${task} meko`, parts.meko));
  }

  lines.push(
    "",
    "## Recall and review",
    "",
    "| | Runs | Memories recalled | Runs with a hit | Recall tokens | Meko tokens saved | Failed checks per run |",
    "|---|---:|---:|---:|---:|---:|---:|",
    recallRow("baseline", report.conditions.baseline),
    recallRow("meko", report.conditions.meko),
  );

  for (const condition of ["baseline", "meko"] as const) {
    const points = report.learningCurve[condition];
    if (!points) continue;
    lines.push(
      "",
      `## Learning curve (${condition})`,
      "",
      "Run number within each task's series; each row pools the n-th run of every task.",
      "",
      "| Run # | Runs | Pass | Median uncached tokens | Median total tokens | Median shell cmds | Mean failed checks |",
      "|---:|---:|---:|---:|---:|---:|---:|",
    );
    for (const point of points) {
      lines.push(
        `| ${point.n} | ${point.runs} | ${Math.round(point.passRate * 100)}% | ${num(point.medianUncachedTokens)} | ${num(point.medianTotalTokens)} | ${num(point.medianShellCommands)} | ${num(point.meanFailedChecks)} |`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
