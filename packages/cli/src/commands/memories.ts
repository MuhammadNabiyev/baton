import { DEFAULT_AGENT, resolveDatapack, type Ctx } from "../context.js";
import { formatTable } from "../format.js";
import type { MekoApi } from "../meko/api.js";
import { extractPaging, toMemoryItems, type MemoryItem } from "../meko/parse.js";

export interface MemoriesOptions {
  datapack?: string;
  json?: boolean;
  pageSize?: number;
  maxPages?: number;
  allDatapacks?: boolean;
}

/** Walk memory_get_all page by page until a short page, an explicit end marker, or a repeated page. */
export async function fetchAllMemories(
  api: MekoApi,
  datapackId: string | undefined,
  pageSize: number,
  maxPages: number,
): Promise<MemoryItem[]> {
  const all: MemoryItem[] = [];
  let previousFirst: string | undefined;
  for (let page = 1; page <= maxPages; page += 1) {
    const data = await api.memoryGetAll(DEFAULT_AGENT, { page, pageSize, datapackId });
    const items = toMemoryItems(data);
    if (items.length === 0) break;
    const first = items[0]?.id ?? items[0]?.text;
    if (page > 1 && first !== undefined && first === previousFirst) break;
    previousFirst = first;
    all.push(...items);
    // Trust an explicit end marker; only guess from the page length when the server gives none.
    const paging = extractPaging(data);
    if (paging.hasMore !== undefined) {
      if (!paging.hasMore) break;
    } else if (paging.totalPages !== undefined) {
      if (page >= paging.totalPages) break;
    } else if (items.length < pageSize) {
      break;
    }
  }
  return all;
}

export async function runMemories(ctx: Ctx, options: MemoriesOptions): Promise<void> {
  const datapackId = options.allDatapacks ? undefined : resolveDatapack(ctx, options.datapack, false);
  const items = await fetchAllMemories(ctx.api(), datapackId, options.pageSize ?? 50, options.maxPages ?? 20);
  ctx.out(options.json ? JSON.stringify(items, null, 2) : formatTable(items));
}
