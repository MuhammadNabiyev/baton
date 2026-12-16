import type { MemoryItem, SearchMeta } from "./meko/parse.js";

export function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, Math.max(0, max - 3))}...` : flat;
}

function describe(item: MemoryItem): string {
  const bits: string[] = [];
  // `baton note` already writes "[kind] text Why: ... Files: ..." into the memory text, so only add what is missing.
  if (item.kind && !item.text.startsWith(`[${item.kind}]`)) bits.push(item.kind);
  if (item.agent) bits.push(`by ${item.agent}`);
  if (item.files.length > 0 && !item.text.includes("Files:")) bits.push(`files: ${item.files.join(", ")}`);
  return bits.length > 0 ? ` (${bits.join("; ")})` : "";
}

/** One memory as a line of text: the note, its reason when separate, then who wrote it and which files. */
export function formatItemLine(item: MemoryItem): string {
  const why = item.why && !item.text.includes(item.why) ? ` Why: ${truncate(item.why, 200)}` : "";
  return `${truncate(item.text, 500)}${why}${describe(item)}`;
}

/** Compact brief for an agent to read before it starts: one numbered line per memory. */
export function formatBrief(query: string, items: MemoryItem[], plainText?: string, meta: SearchMeta = {}): string {
  if (items.length === 0) {
    if (plainText) return `Baton recall for "${truncate(query, 80)}":\n${truncate(plainText, 3000)}`;
    return `Baton recall for "${truncate(query, 80)}": nothing found yet.`;
  }
  const lines = items.map((item, index) => `${index + 1}. ${formatItemLine(item)}`);
  const quality = meta.matchQuality ? ` (match: ${meta.matchQuality})` : "";
  return [`Baton recall for "${truncate(query, 80)}": ${items.length} ${items.length === 1 ? "memory" : "memories"}${quality}`, ...lines].join("\n");
}

export function formatTable(items: MemoryItem[]): string {
  if (items.length === 0) return "No memories yet.";
  const rows = items.map((item) => [
    item.id ? truncate(item.id, 12) : "-",
    item.agent ?? "-",
    item.kind ?? "-",
    item.createdAt ? item.createdAt.slice(0, 10) : "-",
    truncate(item.text, 90),
  ]);
  const header = ["ID", "AGENT", "KIND", "CREATED", "TEXT"];
  const widths = header.map((title, column) => Math.max(title.length, ...rows.map((row) => (row[column] ?? "").length)));
  const line = (cells: string[]) => cells.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("  ").trimEnd();
  return [line(header), ...rows.map(line)].join("\n");
}
