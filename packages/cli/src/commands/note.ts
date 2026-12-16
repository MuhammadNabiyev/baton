import { KINDS, resolveAgent, resolveDatapack, type Ctx, type Kind } from "../context.js";
import { CliError } from "../errors.js";
import { extractItems, isDict } from "../meko/parse.js";

export interface NoteOptions {
  datapack?: string;
  kind?: string;
  why?: string;
  files?: string;
  agent?: string;
}

export function composeNote(text: string, kind: Kind | undefined, why: string | undefined, files: string[]): string {
  const parts = [`${kind ? `[${kind}] ` : ""}${text.trim()}`];
  if (why?.trim()) parts.push(`Why: ${why.trim()}`);
  if (files.length > 0) parts.push(`Files: ${files.join(", ")}`);
  return parts.join(" ");
}

export async function runNote(ctx: Ctx, text: string, options: NoteOptions): Promise<void> {
  if (!text.trim()) throw new CliError("A note needs text.");
  let kind: Kind | undefined;
  if (options.kind !== undefined) {
    if (!(KINDS as readonly string[]).includes(options.kind)) {
      throw new CliError(`Unknown kind "${options.kind}". Use one of: ${KINDS.join(", ")}.`);
    }
    kind = options.kind as Kind;
  }
  const files = (options.files ?? "").split(",").map((file) => file.trim()).filter(Boolean);
  const agent = resolveAgent(ctx, options.agent);
  const datapackId = resolveDatapack(ctx, options.datapack, true);

  // Values stay plain strings; MekoApi serialises the whole object to the JSON string the server wants.
  const metadata: Record<string, string> = { source: "baton", agent };
  if (kind) metadata.kind = kind;
  if (options.why?.trim()) metadata.why = options.why.trim();
  if (files.length > 0) metadata.files = files.join(",");

  const result = await ctx.api().memoryAdd({
    text: composeNote(text, kind, options.why, files),
    datapackId,
    agentId: agent,
    metadata,
  });
  // memory_add answers {results: [{id, memory, event: "ADD", ...}]}.
  const first = extractItems(result)[0];
  const id = isDict(first) ? (first.id ?? first.memory_id) : isDict(result) ? (result.id ?? result.memory_id) : undefined;
  ctx.out(`Saved ${kind ?? "note"} from ${agent} to datapack ${datapackId}${id ? ` (memory ${String(id)})` : ""}.`);
}
