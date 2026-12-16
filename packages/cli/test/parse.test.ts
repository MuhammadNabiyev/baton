import { describe, expect, it } from "vitest";
import { extractConversationId, extractDatapackId, extractItems, extractPaging, extractSearchMeta, toMemoryItem, toMemoryItems } from "../src/meko/parse.js";

describe("extractDatapackId", () => {
  it("reads datapack_id", () => {
    expect(extractDatapackId({ datapack_id: "abc-123", agent_id: "meko_agent", name: "x" })).toBe("abc-123");
  });

  it("finds ids in other envelopes", () => {
    expect(extractDatapackId({ datapack: { id: "dp-1" } })).toBe("dp-1");
    expect(extractDatapackId({ data: { datapackId: "dp-2" } })).toBe("dp-2");
    expect(extractDatapackId({ id: "dp-3" })).toBe("dp-3");
    expect(extractDatapackId("Created datapack 7b0c1f3e-6a52-4c53-9d0e-1f2a3b4c5d6e ok")).toBe("7b0c1f3e-6a52-4c53-9d0e-1f2a3b4c5d6e");
  });

  it("returns undefined when there is nothing", () => {
    expect(extractDatapackId({ ok: true })).toBeUndefined();
    expect(extractDatapackId("something went fine")).toBeUndefined();
  });
});

describe("extractConversationId and extractSearchMeta", () => {
  it("reads the conversation id", () => {
    expect(extractConversationId({ id: "0123456789abcdef0123456789abcdef", agent_id: "claude" })).toBe("0123456789abcdef0123456789abcdef");
    expect(extractConversationId({ ok: 1 })).toBeUndefined();
  });

  it("reads match quality, hint and savings", () => {
    const meta = extractSearchMeta({ match_quality: "high", agent_hint: "use it", token_savings: { tokens_saved: 9600 } });
    expect(meta).toEqual({ matchQuality: "high", hint: "use it", tokensSaved: 9600 });
  });
});

describe("response shapes", () => {
  const search = {
    results: { knowledge_base: [], memory: [{ id: "a", memory: "first", score: 0.4, agent_id: "codex", metadata: { kind: "gotcha", files: "a.ts,b.ts", why: "because" } }], conversation: { hits: [{ id: "x", memory: "chat" }], thread: [] } },
    match_quality: "low",
  };

  it("context_search: reads results.memory and ignores conversation hits", () => {
    const items = toMemoryItems(search);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "a", text: "first", score: 0.4, agent: "codex", kind: "gotcha", why: "because", files: ["a.ts", "b.ts"] });
  });

  it("memory_search: results is a flat array", () => {
    expect(toMemoryItems({ results: [{ id: "a", memory: "one" }, { id: "b", memory: "two" }] }).map((item) => item.text)).toEqual(["one", "two"]);
  });

  it("memory_get_all: memories with data as the text", () => {
    const data = { memories: [{ id: "m1", data: "stored text", agent_id: "claude", conversation_id: "c-1", created_at: "2026-12-02T08:00:00Z" }], total: 1, page: 1, page_size: 50, total_pages: 1 };
    const [item] = toMemoryItems(data);
    expect(item).toMatchObject({ id: "m1", text: "stored text", agent: "claude", createdAt: "2026-12-02T08:00:00Z", conversationId: "c-1" });
    expect(extractPaging(data)).toEqual({ hasMore: undefined, totalPages: 1, total: 1 });
  });

  it("accepts metadata as a JSON string", () => {
    expect(toMemoryItem({ id: "a", memory: "t", metadata: '{"kind":"decision"}' })?.kind).toBe("decision");
  });

  it("falls back to bare arrays, strings and unknown envelopes", () => {
    expect(extractItems([{ memory: "x" }])).toHaveLength(1);
    expect(toMemoryItems({ weird: [{ text: "found it" }] })[0]?.text).toBe("found it");
    expect(toMemoryItems("just text")).toEqual([]);
    expect(toMemoryItem("plain")).toMatchObject({ text: "plain" });
  });
});
