export type Stats = { median: number | null; mean: number | null };
export type Summary = {
  runs: number | null;
  passes: number | null;
  passRate: number | null;
  totalTokens: Stats;
  uncachedTokens: Stats;
  shellCommands: Stats;
  wallMs: Stats;
  turns: Stats;
  costUsd: Stats;
  recallMemories: Stats;
  recallTokens: Stats;
  recallTokensSaved: Stats;
  failedChecks: Stats;
  recallHitRate: number | null;
};
export type Pair = { baseline: Summary; meko: Summary };
export type CurvePoint = {
  n: number;
  runs: number | null;
  passRate: number | null;
  medianTotalTokens: number | null;
  medianUncachedTokens: number | null;
};
export type Report = {
  model: string;
  generatedAt: string;
  totalRuns: number | null;
  conditions: Pair;
  savings: Record<string, number | null>;
  byTask: Record<string, Pair>;
  byAgent: Record<string, Pair>;
  learningCurve: { baseline: CurvePoint[]; meko: CurvePoint[] };
};
export type Memory = {
  id: string;
  text: string;
  agent: string;
  files: string[];
  createdAt: string;
  conversationId: string;
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function stats(value: unknown): Stats {
  const data = record(value);
  return { median: number(data.median), mean: number(data.mean) };
}
function summary(value: unknown): Summary {
  const data = record(value);
  return {
    runs: number(data.runs),
    passes: number(data.passes),
    passRate: number(data.passRate),
    totalTokens: stats(data.totalTokens),
    uncachedTokens: stats(data.uncachedTokens),
    shellCommands: stats(data.shellCommands),
    wallMs: stats(data.wallMs),
    turns: stats(data.turns),
    costUsd: stats(data.costUsd),
    recallMemories: stats(data.recallMemories),
    recallTokens: stats(data.recallTokens),
    recallTokensSaved: stats(data.recallTokensSaved),
    failedChecks: stats(data.failedChecks),
    recallHitRate: number(data.recallHitRate),
  };
}
function pair(value: unknown): Pair {
  const data = record(value);
  return { baseline: summary(data.baseline), meko: summary(data.meko) };
}
function groups(value: unknown): Record<string, Pair> {
  return Object.fromEntries(
    Object.entries(record(value)).map(([key, data]) => [key, pair(data)]),
  );
}
function curve(value: unknown): CurvePoint[] {
  return (Array.isArray(value) ? value : [])
    .flatMap((point) => {
      const data = record(point),
        n = number(data.n);
      return n === null
        ? []
        : [
            {
              n,
              runs: number(data.runs),
              passRate: number(data.passRate),
              medianTotalTokens: number(data.medianTotalTokens),
              medianUncachedTokens: number(data.medianUncachedTokens),
            },
          ];
    })
    .sort((a, b) => a.n - b.n);
}
export function parseReport(value: unknown): Report {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("The report is not a JSON object.");
  const data = record(value),
    learning = record(data.learningCurve);
  return {
    model: text(data.model),
    generatedAt: text(data.generatedAt),
    totalRuns: number(data.totalRuns),
    conditions: pair(data.conditions ?? data.overall),
    savings: Object.fromEntries(
      Object.entries(record(data.savings)).map(([key, val]) => [
        key,
        number(val),
      ]),
    ),
    byTask: groups(data.byTask),
    byAgent: groups(data.byAgent),
    learningCurve: {
      baseline: curve(learning.baseline),
      meko: curve(learning.meko),
    },
  };
}
export function parseMemories(value: unknown): Memory[] {
  if (!Array.isArray(value))
    throw new Error("The memory ledger is not a JSON array.");
  return value
    .flatMap((item, index) => {
      const data = record(item);
      if (!text(data.text).trim()) return [];
      return [
        {
          id: text(data.id) || `memory-${index}`,
          text: text(data.text),
          agent: text(data.agent) || "unknown",
          files: Array.isArray(data.files)
            ? data.files.filter(
                (file): file is string => typeof file === "string",
              )
            : [],
          createdAt: text(data.createdAt),
          conversationId: text(data.conversationId),
        },
      ];
    })
    .sort(
      (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
    );
}
export const fmt = (value: number | null | undefined, digits = 1) =>
  value == null
    ? "N/A"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(
        value,
      );
export const pct = (value: number | null | undefined) =>
  value == null ? "N/A" : `${fmt(value * 100)}%`;
export const compact = (value: number | null | undefined) =>
  value == null
    ? "N/A"
    : new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      })
        .format(value)
        .toLowerCase();
export const seconds = (value: number | null | undefined) =>
  value == null ? "N/A" : `${fmt(value / 1000)}s`;
export const dollars = (value: number | null | undefined) =>
  value == null ? "N/A" : `$${fmt(value, 4)}`;
export function author(agent: string) {
  if (agent.startsWith("claude")) return "claude";
  if (agent.startsWith("codex")) return "codex";
  if (agent === "reviewer") return "reviewer";
  return "other";
}
export const authorName = (agent: string) =>
  ({
    claude: "Claude Code",
    codex: "Codex",
    reviewer: "Reviewer",
    other: agent,
  })[author(agent)];
export const isRule = (memory: Memory) =>
  author(memory.agent) === "reviewer" || /^\[review\]/i.test(memory.text);
export function memoryLine(memory: Memory) {
  // Mirrors the CLI's formatItemLine: 500 characters, then attribution and file metadata.
  const body =
    memory.text.length > 500 ? `${memory.text.slice(0, 499)}…` : memory.text;
  const bits = [`by ${memory.agent}`];
  if (memory.files.length && !memory.text.includes("Files:"))
    bits.push(`files: ${memory.files.join(", ")}`);
  return `${body} (${bits.join("; ")})`;
}
export function recallBlock(memories: Memory[]) {
  if (!memories.length)
    return "Baton recall: no notes from earlier agents on this yet.";
  const rules = memories.filter(isRule),
    notes = memories.filter((memory) => !isRule(memory));
  return [
    "Baton recall: team knowledge for this repo that is not written down in the code (most relevant first).",
    ...(rules.length
      ? [
          "Team rules from earlier code reviews. They are binding: apply every rule that touches the code you write, even when the task does not repeat it.",
          ...rules.map(
            (memory, index) => `R${index + 1}. ${memoryLine(memory)}`,
          ),
        ]
      : []),
    ...(notes.length
      ? [
          "Notes from earlier agents (check them against the code before relying on them):",
          ...notes.map(
            (memory, index) => `${index + 1}. ${memoryLine(memory)}`,
          ),
        ]
      : []),
  ].join("\n");
}
export const tasks: Record<string, { title: string; rule: string }> = {
  T1: {
    title: "Give books a language",
    rule: "Accept the supported codes only. Store them lowercase.",
  },
  T2: {
    title: "Find overdue loans",
    rule: "Sort by due day, then title. Count whole calendar days.",
  },
  T3: {
    title: "Create a shelf",
    rule: "Trim names. Reject duplicates, ignoring case.",
  },
};
