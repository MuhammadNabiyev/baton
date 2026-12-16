import { DEFAULT_AGENT, resolveDatapack, type Ctx } from "../context.js";
import { CliError } from "../errors.js";
import { fetchAllMemories } from "./memories.js";

export interface PromoteOptions {
  all?: boolean;
  datapack?: string;
}

export async function runPromote(ctx: Ctx, ids: string[], options: PromoteOptions): Promise<void> {
  let memoryIds = ids.map((id) => id.trim()).filter(Boolean);
  const datapackId = resolveDatapack(ctx, options.datapack, false);
  if (options.all) {
    const items = await fetchAllMemories(ctx.api(), datapackId, 100, 50);
    memoryIds = items.filter((item) => item.id && item.promoted !== true).map((item) => item.id as string);
  }
  if (memoryIds.length === 0) {
    if (options.all) {
      ctx.out("Nothing to promote.");
      return;
    }
    throw new CliError("Give memory ids to promote, or pass --all.");
  }
  await ctx.api().memoryPromote(DEFAULT_AGENT, memoryIds, datapackId);
  ctx.out(`Promoted ${memoryIds.length} ${memoryIds.length === 1 ? "memory" : "memories"}.`);
}
