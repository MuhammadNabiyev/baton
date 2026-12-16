import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AgentName, Condition, RunResult } from "./types.js";

export interface Stats {
  runs: number;
  passes: number;
  passRate: number;
  medianTotalTokens: number | null;
  medianUncachedTokens: number | null;
  medianOutputTokens: number | null;
  medianShellCommands: number | null;
  medianMekoCalls: number | null;
  medianWallSec: number | null;
  meanCostUsd: number | null;
}

export interface CurvePoint {
  n: number;
  runs: number;
  passRate: number;
  medianTotalTokens: number | null;
  medianShellCommands: number | null;
}

export interface Report {
  generatedAt: string;
  totalRuns: number;
  conditions: Partial<Record<Condition, Stats>>;
  /** Positive numbers mean Meko used less (tokens, commands) or passed more (passRate, in points). */
  savings: {
    medianTotalTokensPct: number | null;
    medianUncachedTokensPct: number | null;
    medianShellCommandsPct: number | null;
    passRatePoints: number | null;
  };
  byTask: Record<string, Partial<Record<Condition, Stats>>>;
  byAgent: Partial<Record<AgentName, Partial<Record<Condition, Stats>>>>;
  learningCurve: Partial<Record<Condition, CurvePoint[]>>;
}

export function median(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? (nums[mid] as number) : ((nums[mid - 1] as number) + (nums[mid] as number)) / 2;
}

function mean(values: Array<number | null>): number | null {
  const nums = values.filter((value): value is number => typeof value === "number");
  return nums.length === 0 ? null : nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function round(value: number | null, digits = 1): number | null {
  if (value === null) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function computeStats(rows: RunResult[]): Stats {
  const passes = rows.filter((row) => row.pass).length;
  const wall = median(rows.map((row) => row.wallMs));
  return {
    runs: rows.length,
    passes,
    passRate: rows.length === 0 ? 0 : passes / rows.length,
    medianTotalTokens: round(median(rows.map((row) => row.totalTokens)), 0),
    medianUncachedTokens: round(median(rows.map((row) => row.uncachedTokens)), 0),
    medianOutputTokens: round(median(rows.map((row) => row.outputTokens)), 0),
    medianShellCommands: round(median(rows.map((row) => row.shellCommands))),
    medianMekoCalls: round(median(rows.map((row) => row.mekoCalls))),
    medianWallSec: wall === null ? null : round(wall / 1000),
    meanCostUsd: round(mean(rows.map((row) => row.costUsd)), 4),
  };
}

function split(rows: RunResult[]): Partial<Record<Condition, Stats>> {
  const out: Partial<Record<Condition, Stats>> = {};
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

/** n-th run of each (experiment, condition, task) series, so the curve shows whether later runs get cheaper. */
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
    medianTotalTokens: round(median(group.map((row) => row.totalTokens)), 0),
    medianShellCommands: round(median(group.map((row) => row.shellCommands))),
  }));
}

export function buildReport(rows: RunResult[], now = new Date()): Report {
  const conditions = split(rows);
  const baseline = conditions.baseline;
  const meko = conditions.meko;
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
    savings: {
      medianTotalTokensPct: savingPct(baseline?.medianTotalTokens, meko?.medianTotalTokens),
      medianUncachedTokensPct: savingPct(baseline?.medianUncachedTokens, meko?.medianUncachedTokens),
      medianShellCommandsPct: savingPct(baseline?.medianShellCommands, meko?.medianShellCommands),
      passRatePoints: baseline && meko ? round((meko.passRate - baseline.passRate) * 100) : null,
    },
    byTask,
    byAgent,
    learningCurve: curve,
  };
}

/** Read every *.jsonl in a directory, or a single file. Lines that are not valid result rows are skipped. */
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

function cell(value: number | null, suffix = ""): string {
  return value === null ? "-" : `${value.toLocaleString("en-US")}${suffix}`;
}

function statsRow(label: string, stats: Stats | undefined): string {
  if (!stats) return `| ${label} | 0 | - | - | - | - | - | - |`;
  return `| ${label} | ${stats.runs} | ${Math.round(stats.passRate * 100)}% | ${cell(stats.medianTotalTokens)} | ${cell(stats.medianUncachedTokens)} | ${cell(stats.medianShellCommands)} | ${cell(stats.medianMekoCalls)} | ${cell(stats.medianWallSec, "s")} |`;
}

const HEADER = ["| | Runs | Pass | Median tokens | Median uncached | Median shell cmds | Median Meko calls | Median wall |", "|---|---:|---:|---:|---:|---:|---:|---:|"];

export function renderMarkdown(report: Report): string {
  const lines: string[] = ["# Baton benchmark", "", `${report.totalRuns} runs, generated ${report.generatedAt}.`, ""];
  lines.push("## Baseline vs Meko", "", ...HEADER);
  lines.push(statsRow("baseline", report.conditions.baseline), statsRow("meko", report.conditions.meko), "");
  const s = report.savings;
  lines.push(
    `Savings with Meko: tokens ${cell(s.medianTotalTokensPct, "%")}, uncached tokens ${cell(s.medianUncachedTokensPct, "%")}, shell commands ${cell(s.medianShellCommandsPct, "%")}, pass rate ${s.passRatePoints === null ? "-" : `${s.passRatePoints > 0 ? "+" : ""}${s.passRatePoints} points`}.`,
    "",
  );
  lines.push("## By task", "", ...HEADER);
  for (const [task, split] of Object.entries(report.byTask)) {
    lines.push(statsRow(`${task} baseline`, split.baseline), statsRow(`${task} meko`, split.meko));
  }
  lines.push("", "## By agent", "", ...HEADER);
  for (const [agent, split] of Object.entries(report.byAgent)) {
    lines.push(statsRow(`${agent} baseline`, split?.baseline), statsRow(`${agent} meko`, split?.meko));
  }
  for (const condition of ["baseline", "meko"] as const) {
    const points = report.learningCurve[condition];
    if (!points) continue;
    lines.push("", `## Learning curve (${condition})`, "", "| Run # | Runs | Pass | Median tokens | Median shell cmds |", "|---:|---:|---:|---:|---:|");
    for (const point of points) {
      lines.push(`| ${point.n} | ${point.runs} | ${Math.round(point.passRate * 100)}% | ${cell(point.medianTotalTokens)} | ${cell(point.medianShellCommands)} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}
