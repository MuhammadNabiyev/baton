/**
 * Meko response shapes were not documented when this was written, so everything here is tolerant:
 * it looks for the usual key names and falls back to plain text. Run with --debug to see raw shapes.
 */

export type Dict = Record<string, unknown>;

export function isDict(value: unknown): value is Dict {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

const ID_PATTERNS = [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, /\bdp_[A-Za-z0-9]{6,}\b/];

export function extractDatapackId(data: unknown): string | undefined {
  if (typeof data === "string") {
    const trimmed = data.trim();
    if (/^[\w-]{6,80}$/.test(trimmed)) return trimmed;
    for (const pattern of ID_PATTERNS) {
      const match = pattern.exec(trimmed);
      if (match) return match[0];
    }
    return undefined;
  }
  if (!isDict(data)) {
    if (Array.isArray(data) && data.length > 0) return extractDatapackId(data[0]);
    return undefined;
  }
  const direct = str(data.datapack_id) ?? str(data.datapackId);
  if (direct) return direct;
  for (const key of ["datapack", "data", "result"]) {
    const nested = data[key];
    if (isDict(nested)) {
      const found = str(nested.datapack_id) ?? str(nested.datapackId) ?? str(nested.id) ?? extractDatapackId(nested);
      if (found) return found;
    }
  }
  const own = str(data.id);
  if (own) return own;
  const text = JSON.stringify(data);
  for (const pattern of ID_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  return undefined;
}

// Meko 3.x: context_search returns {results: {knowledge_base: [], memory: [...], conversation: {...}}},
// memory_search returns {results: [...]}, memory_get_all returns {memories: [...], total, page, ...}.
const LIST_KEYS = ["results", "memory", "memories", "knowledge_base", "items", "matches", "hits", "contexts", "chunks", "documents", "records", "entries"];
const WRAP_KEYS = ["data", "result", "response", "payload"];

/** Pull the list of result objects out of whatever envelope the server used. */
export function extractItems(data: unknown, depth = 0): unknown[] {
  if (Array.isArray(data)) return data;
  if (!isDict(data) || depth > 3) return [];
  const found: unknown[] = [];
  for (const key of LIST_KEYS) {
    const value = data[key];
    if (Array.isArray(value)) found.push(...value);
    else if (isDict(value)) found.push(...extractItems(value, depth + 1));
  }
  if (found.length > 0) return found;
  for (const key of WRAP_KEYS) {
    const inner = extractItems(data[key], depth + 1);
    if (inner.length > 0) return inner;
  }
  for (const value of Object.values(data)) {
    if (Array.isArray(value) && value.some(isDict)) return value;
  }
  return [];
}

export interface MemoryItem {
  id?: string;
  text: string;
  score?: number;
  agent?: string;
  kind?: string;
  why?: string;
  files: string[];
  promoted?: boolean;
  createdAt?: string;
  conversationId?: string;
}

function toFiles(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((entry) => entry.trim()).filter(Boolean);
  return [];
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** metadata arrives as a parsed object from searches; tolerate a JSON string too. */
function metadataOf(raw: Dict): Dict {
  const value = raw.metadata ?? raw.meta;
  if (isDict(value)) return value;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (isDict(parsed)) return parsed;
    } catch {
      // Not JSON: ignore.
    }
  }
  return {};
}

export function toMemoryItem(raw: unknown): MemoryItem | undefined {
  if (typeof raw === "string") {
    return raw.trim() === "" ? undefined : { text: raw.trim(), files: [] };
  }
  if (!isDict(raw)) return undefined;
  const meta = metadataOf(raw);
  const text =
    str(raw.memory) ?? str(raw.text) ?? str(raw.data) ?? str(raw.content) ?? str(raw.summary) ?? str(raw.snippet) ?? str(raw.fact) ?? str(raw.value);
  if (!text) return undefined;
  const promotedFlag = raw.promoted ?? raw.is_promoted ?? meta.promoted;
  return {
    id: str(raw.id) ?? str(raw.memory_id) ?? str(raw.uuid),
    text: text.trim(),
    score: num(raw.score) ?? num(raw.relevance) ?? num(raw.similarity),
    agent: str(raw.agent_id) ?? str(meta.agent) ?? str(meta.agent_id) ?? str(raw.user_name),
    kind: str(meta.kind) ?? str(raw.kind),
    why: str(meta.why) ?? str(raw.why),
    files: toFiles(meta.files ?? raw.files),
    promoted: typeof promotedFlag === "boolean" ? promotedFlag : undefined,
    createdAt: str(raw.created_at) ?? str(raw.createdAt) ?? str(raw.timestamp),
    conversationId: str(raw.conversation_id) ?? str(raw.run_id),
  };
}

export function toMemoryItems(data: unknown): MemoryItem[] {
  return extractItems(data)
    .map(toMemoryItem)
    .filter((item): item is MemoryItem => item !== undefined);
}

export interface Paging {
  hasMore?: boolean;
  totalPages?: number;
  total?: number;
}

export function extractPaging(data: unknown): Paging {
  if (!isDict(data)) return {};
  const holder = isDict(data.pagination) ? data.pagination : isDict(data.paging) ? data.paging : data;
  const hasMore = holder.has_more ?? holder.hasMore ?? holder.has_next;
  return {
    hasMore: typeof hasMore === "boolean" ? hasMore : undefined,
    totalPages: num(holder.total_pages) ?? num(holder.totalPages) ?? num(holder.pages),
    total: num(holder.total) ?? num(holder.total_count) ?? num(holder.count),
  };
}

/** Plain-text response with no recognisable list, for the "no structure" fallback. */
export function asPlainText(data: unknown): string | undefined {
  return typeof data === "string" && data.trim() !== "" ? data.trim() : undefined;
}

/** conversation_create returns {id, agent_id, title, ...}. */
export function extractConversationId(data: unknown): string | undefined {
  if (typeof data === "string") {
    const match = /\b[0-9a-f]{32}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.exec(data);
    return match?.[0];
  }
  if (!isDict(data)) return undefined;
  return str(data.conversation_id) ?? str(data.id) ?? (isDict(data.conversation) ? str(data.conversation.id) : undefined);
}

export interface SearchMeta {
  matchQuality?: string;
  tokensSaved?: number;
  hint?: string;
}

/** The extra fields context_search sends next to its results. */
export function extractSearchMeta(data: unknown): SearchMeta {
  if (!isDict(data)) return {};
  const savings = isDict(data.token_savings) ? data.token_savings : {};
  return {
    matchQuality: str(data.match_quality),
    tokensSaved: num(savings.tokens_saved),
    hint: str(data.agent_hint),
  };
}
