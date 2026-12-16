import { resolveAgent, resolveDatapack, type Ctx } from "../context.js";
import { CliError } from "../errors.js";
import { formatBrief } from "../format.js";
import { asPlainText, extractSearchMeta, toMemoryItems } from "../meko/parse.js";

export interface RecallOptions {
  datapack?: string;
  limit?: number;
  agent?: string;
  json?: boolean;
}

export async function runRecall(ctx: Ctx, query: string, options: RecallOptions): Promise<void> {
  if (!query.trim()) throw new CliError("Give a task description to recall against.");
  const datapackId = resolveDatapack(ctx, options.datapack, true);
  const data = await ctx.api().contextSearch({
    query,
    datapackId,
    limit: options.limit ?? 8,
    agentId: resolveAgent(ctx, options.agent),
  });
  const items = toMemoryItems(data);
  if (options.json) {
    ctx.out(JSON.stringify(items, null, 2));
    return;
  }
  ctx.out(formatBrief(query, items, asPlainText(data), extractSearchMeta(data)));
}
