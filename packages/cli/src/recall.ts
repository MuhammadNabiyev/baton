import { formatItemLine, truncate } from "./format.js";
import type { MekoApi } from "./meko/api.js";
import { extractSearchMeta, toMemoryItems, type MemoryItem } from "./meko/parse.js";

export interface RecallArgs {
  query: string;
  datapackId: string;
  agentId: string;
  limit?: number;
}

export interface RecallOutcome {
  items: MemoryItem[];
  /** Number of memories Meko returned. */
  memories: number;
  /** The text to hand to an agent: the numbered notes, or a one-line "nothing yet". */
  injection: string;
  /** Rough token size of `injection` (characters divided by four). */
  tokens: number;
  matchQuality?: string;
  /** Meko's own estimate of tokens saved by sending memories instead of raw history. */
  tokensSaved?: number;
  ms: number;
  raw: unknown;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export const NO_NOTES = "Baton recall: no notes from earlier agents on this yet.";

/** The block put in front of an agent. Same text for the Claude hook and for `baton exec`. */
export function formatInjection(items: MemoryItem[], datapackId?: string): string {
  const leave = datapackId ? [writeReminder(datapackId)] : [];
  if (items.length === 0) return [NO_NOTES, ...leave].join("\n");
  const isReview = (item: MemoryItem) => item.kind === "review" || item.agent === "reviewer";
  const rules = items.filter(isReview);
  const notes = items.filter((item) => !isReview(item));
  const out: string[] = ["Baton recall: team knowledge for this repo that is not written down in the code (most relevant first)."];
  if (rules.length > 0) {
    out.push(
      "Team rules from earlier code reviews. They are binding: apply every rule that touches the code you write, even when the task does not repeat it.",
      ...rules.map((item, index) => `R${index + 1}. ${formatItemLine(item)}`),
    );
  }
  if (notes.length > 0) {
    out.push(
      "Notes from earlier agents (check them against the code before relying on them):",
      ...notes.map((item, index) => `${index + 1}. ${formatItemLine(item)}`),
    );
  }
  return [...out, ...leave].join("\n");
}

/** Hooks and wrappers carry the "leave a note" half too, so it works even where CLAUDE.md or AGENTS.md is not read. */
export function writeReminder(datapackId: string): string {
  return [
    "When you finish, leave a short note for the next agent: call the Meko tool conversation_create, then memory_add",
    `with datapack_id "${datapackId}" and one sentence per non-obvious lesson (how to build or test, conventions, traps).`,
  ].join(" ");
}

export async function recallBrief(api: MekoApi, args: RecallArgs): Promise<RecallOutcome> {
  const started = Date.now();
  const raw = await api.contextSearch({
    query: truncate(args.query, 1500),
    datapackId: args.datapackId,
    limit: args.limit ?? 8,
    agentId: args.agentId,
  });
  const items = toMemoryItems(raw);
  const meta = extractSearchMeta(raw);
  const injection = formatInjection(items, args.datapackId);
  return {
    items,
    memories: items.length,
    injection,
    tokens: estimateTokens(injection),
    matchQuality: meta.matchQuality,
    tokensSaved: meta.tokensSaved,
    ms: Date.now() - started,
    raw,
  };
}

/** The prompt an agent without a hook gets: the recall block, a blank line, then the original task. */
export function buildPrompt(task: string, outcome: Pick<RecallOutcome, "injection">): string {
  return `${outcome.injection}\n\nTask:\n${task}`;
}
