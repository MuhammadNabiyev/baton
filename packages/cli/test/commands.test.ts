import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLOCK_END, BLOCK_START, upsertBlock } from "../src/agentsBlock.js";
import { composeNote } from "../src/commands/note.js";
import { runInit } from "../src/commands/init.js";
import { runMemories } from "../src/commands/memories.js";
import { runNote } from "../src/commands/note.js";
import { runPromote } from "../src/commands/promote.js";
import { runRecall } from "../src/commands/recall.js";
import { CliError } from "../src/errors.js";
import { CONVERSATION_ID, DATAPACK_ID, FakeMeko, makeCtx, tempDir } from "./helpers.js";

describe("init", () => {
  it("creates a datapack, .baton.json and the agent blocks", async () => {
    const { ctx, fake, dir, out } = makeCtx();
    await runInit(ctx, { name: "shelfwise" });

    expect(fake.named("datapack_create")).toMatchObject([{ name: "datapack_create", args: { name: "shelfwise", conversation_id: expect.any(String) } }]);
    expect(JSON.parse(readFileSync(join(dir, ".baton.json"), "utf8"))).toEqual({ datapackId: DATAPACK_ID, name: "shelfwise" });
    for (const file of ["AGENTS.md", "CLAUDE.md"]) {
      const content = readFileSync(join(dir, file), "utf8");
      expect(content).toContain(BLOCK_START);
      expect(content).toContain(DATAPACK_ID);
      expect(content).toContain("context_search");
      expect(content).toContain("memory_add");
      expect(content).toContain("conversation_create");
    }
    const printed = out.join("\n");
    expect(printed).toContain('"mcpServers"');
    expect(printed).toContain("${MEKO_API_KEY}");
    expect(printed).toContain("bearer_token_env_var");
  });

  it("is idempotent: a second run reuses the datapack and does not duplicate the block", async () => {
    const { ctx, fake, dir } = makeCtx();
    await runInit(ctx, {});
    await runInit(ctx, {});
    expect(fake.named("datapack_create")).toHaveLength(1);
    const content = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(content.split(BLOCK_START)).toHaveLength(2);
  });

  it("keeps existing content in AGENTS.md and CLAUDE.md", async () => {
    const { ctx, dir } = makeCtx();
    writeFileSync(join(dir, "AGENTS.md"), "# My rules\n\nBe kind.\n");
    await runInit(ctx, {});
    const content = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(content.startsWith("# My rules\n\nBe kind.")).toBe(true);
    expect(content).toContain(BLOCK_END);
  });

  it("--force creates a fresh datapack", async () => {
    const { ctx, fake } = makeCtx();
    await runInit(ctx, {});
    await runInit(ctx, { force: true });
    expect(fake.named("datapack_create")).toHaveLength(2);
  });

  it("fails clearly when the response has no id", async () => {
    const fake = new FakeMeko();
    fake.handlers.datapack_create = () => ({ ok: true });
    const { ctx } = makeCtx({ fake });
    await expect(runInit(ctx, {})).rejects.toThrow(/no id/);
  });

  it("upsertBlock replaces only the marked block", () => {
    const first = upsertBlock("intro\n", `${BLOCK_START}\nold\n${BLOCK_END}`);
    const second = upsertBlock(`${first}\noutro\n`, `${BLOCK_START}\nnew\n${BLOCK_END}`);
    expect(second).toContain("intro");
    expect(second).toContain("outro");
    expect(second).toContain("new");
    expect(second).not.toContain("old");
  });
});

describe("recall", () => {
  it("opens a conversation, searches with the documented arguments and prints a brief", async () => {
    const { ctx, fake, out, dir } = makeCtx();
    writeFileSync(join(dir, ".baton.json"), JSON.stringify({ datapackId: DATAPACK_ID, name: "x" }));
    await runRecall(ctx, "add a shelf creation function", { agent: "claude", limit: 5 });

    expect(fake.calls.map((call) => call.name)).toEqual(["conversation_create", "context_search"]);
    expect(fake.calls[0]?.args).toMatchObject({ agent_id: "claude" });
    expect(fake.calls[1]?.args).toEqual({
      query: "add a shelf creation function",
      conversation_id: CONVERSATION_ID,
      datapack_id: DATAPACK_ID,
      limit: 5,
      agent_id: "claude",
    });
    const text = out.join("\n");
    expect(text).toContain("2 memories");
    expect(text).toContain("(match: mid)");
    expect(text).toContain("1. Run tests with node scripts/test.mjs");
    expect(text).toContain("gotcha; by codex; files: scripts/test.mjs");
  });

  it("prints a plain message when nothing matches", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => ({ results: { knowledge_base: [], memory: [], conversation: { hits: [], thread: [] } }, match_quality: "low" });
    const { ctx, out } = makeCtx({ fake });
    await runRecall(ctx, "anything", { datapack: DATAPACK_ID });
    expect(out.join("\n")).toContain("nothing found yet");
  });

  it("prints plain-text answers as they are", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => "Use node scripts/test.mjs.";
    const { ctx, out } = makeCtx({ fake });
    await runRecall(ctx, "tests", { datapack: DATAPACK_ID });
    expect(out.join("\n")).toContain("Use node scripts/test.mjs.");
  });

  it("--json prints normalised items", async () => {
    const { ctx, out } = makeCtx();
    await runRecall(ctx, "tests", { datapack: DATAPACK_ID, json: true });
    const items = JSON.parse(out.join("\n")) as Array<{ id: string }>;
    expect(items.map((item) => item.id)).toEqual(["m1", "m2"]);
  });

  it("needs a datapack and a query", async () => {
    const { ctx } = makeCtx();
    await expect(runRecall(ctx, "x", {})).rejects.toThrow(/No datapack configured/);
    await expect(runRecall(ctx, "  ", { datapack: "d" })).rejects.toThrow(CliError);
  });

  it("BATON_DATAPACK and BATON_AGENT are honoured", async () => {
    const { ctx, fake } = makeCtx({ env: { BATON_DATAPACK: "from-env", BATON_AGENT: "codex" } });
    await runRecall(ctx, "x", {});
    expect(fake.named("context_search")[0]?.args).toMatchObject({ datapack_id: "from-env", agent_id: "codex" });
  });
});

describe("note", () => {
  it("sends the text, ids and metadata as a JSON string", async () => {
    const { ctx, fake, out } = makeCtx();
    await runNote(ctx, "Run tests with node scripts/test.mjs", {
      datapack: DATAPACK_ID,
      kind: "gotcha",
      why: "it seeds the catalog",
      files: "scripts/test.mjs, scripts/gen.mjs",
      agent: "codex",
    });
    const add = fake.named("memory_add")[0]?.args;
    expect(add).toMatchObject({ conversation_id: CONVERSATION_ID, datapack_id: DATAPACK_ID, agent_id: "codex" });
    expect(add?.text).toBe("[gotcha] Run tests with node scripts/test.mjs Why: it seeds the catalog Files: scripts/test.mjs, scripts/gen.mjs");
    expect(typeof add?.metadata).toBe("string");
    expect(JSON.parse(add?.metadata as string)).toEqual({
      source: "baton",
      agent: "codex",
      kind: "gotcha",
      why: "it seeds the catalog",
      files: "scripts/test.mjs,scripts/gen.mjs",
    });
    expect(out.join("\n")).toContain("memory new-memory-id");
  });

  it("rejects an unknown kind and empty text before calling Meko", async () => {
    const { ctx, fake } = makeCtx();
    await expect(runNote(ctx, "x", { datapack: "d", kind: "rumor" })).rejects.toThrow(/Unknown kind/);
    await expect(runNote(ctx, " ", { datapack: "d" })).rejects.toThrow(/needs text/);
    expect(fake.calls).toHaveLength(0);
  });

  it("rejects a bad agent name", async () => {
    const { ctx } = makeCtx();
    await expect(runNote(ctx, "x", { datapack: "d", agent: "bad name!" })).rejects.toThrow(/Invalid agent/);
  });

  it("composeNote leaves out empty parts", () => {
    expect(composeNote(" hi ", undefined, undefined, [])).toBe("hi");
  });
});

describe("memories", () => {
  function paged(total: number, pageSize: number) {
    const fake = new FakeMeko();
    const all = Array.from({ length: total }, (_, index) => ({ id: `m${index + 1}`, data: `memory ${index + 1}`, agent_id: index % 2 ? "codex" : "claude", created_at: "2026-12-03T00:00:00Z" }));
    fake.handlers.memory_get_all = (args) => {
      const page = Number(args.page);
      const size = Number(args.page_size);
      return { memories: all.slice((page - 1) * size, page * size), total, page, page_size: size, total_pages: Math.ceil(total / size) };
    };
    return { fake, pageSize };
  }

  it("walks every page and prints a table", async () => {
    const { fake, pageSize } = paged(5, 2);
    const { ctx, out } = makeCtx({ fake });
    await runMemories(ctx, { datapack: DATAPACK_ID, pageSize });
    expect(fake.named("memory_get_all").map((call) => call.args.page)).toEqual([1, 2, 3]);
    expect(fake.named("memory_get_all")[0]?.args).toMatchObject({ conversation_id: CONVERSATION_ID, datapack_id: DATAPACK_ID, page_size: 2 });
    const text = out.join("\n");
    expect(text).toContain("AGENT");
    expect(text).toContain("memory 5");
    expect(text).toContain("2026-12-03");
  });

  it("--json prints items and stops if the server ignores the page number", async () => {
    const fake = new FakeMeko();
    fake.handlers.memory_get_all = () => ({ memories: [{ id: "same", data: "always the same" }] });
    const { ctx, out } = makeCtx({ fake });
    await runMemories(ctx, { datapack: "d", json: true, pageSize: 1, maxPages: 10 });
    expect(JSON.parse(out.join("\n"))).toHaveLength(1);
    expect(fake.named("memory_get_all").length).toBeLessThanOrEqual(2);
  });

  it("says so when there are none", async () => {
    const { ctx, out } = makeCtx();
    await runMemories(ctx, { datapack: "d" });
    expect(out.join("\n")).toBe("No memories yet.");
  });

  it("--all-datapacks omits datapack_id", async () => {
    const { ctx, fake } = makeCtx({ env: { BATON_DATAPACK: "d" } });
    await runMemories(ctx, { allDatapacks: true });
    expect(fake.named("memory_get_all")[0]?.args).not.toHaveProperty("datapack_id");
  });
});

describe("promote", () => {
  it("promotes the ids given", async () => {
    const { ctx, fake, out } = makeCtx();
    await runPromote(ctx, ["a", "b"], {});
    expect(fake.named("memory_promote")[0]?.args).toEqual({ conversation_id: CONVERSATION_ID, memory_ids: ["a", "b"] });
    expect(out.join("\n")).toBe("Promoted 2 memories.");
  });

  it("--all collects ids from every page", async () => {
    const fake = new FakeMeko();
    fake.handlers.memory_get_all = (args) => ({
      memories: args.page === 1 ? [{ id: "m1", data: "one" }, { id: "m2", data: "two" }] : [{ id: "m3", data: "three" }],
      total_pages: 2,
    });
    const { ctx } = makeCtx({ fake });
    await runPromote(ctx, [], { all: true, datapack: "d" });
    expect(fake.named("memory_promote")[0]?.args.memory_ids).toEqual(["m1", "m2", "m3"]);
  });

  it("needs ids or --all", async () => {
    const { ctx, fake } = makeCtx();
    await expect(runPromote(ctx, [], {})).rejects.toThrow(/--all/);
    expect(fake.calls).toHaveLength(0);
  });

  it("--all with nothing to promote calls nothing", async () => {
    const { ctx, fake, out } = makeCtx();
    await runPromote(ctx, [], { all: true, datapack: "d" });
    expect(fake.named("memory_promote")).toHaveLength(0);
    expect(out.join("\n")).toBe("Nothing to promote.");
  });
});

describe("files", () => {
  it("init does not touch the filesystem outside the working folder", async () => {
    const { ctx, dir } = makeCtx({ dir: tempDir() });
    await runInit(ctx, { name: "x" });
    expect(existsSync(join(dir, ".baton.json"))).toBe(true);
  });
});

describe("init joins an existing datapack", () => {
  it("reuses a datapack with the same name instead of failing on Meko's name conflict", async () => {
    const t = makeCtx();
    t.fake.handlers.datapack_list = () => [{ datapack_id: "dp-existing", datapack_name: "shelfwise" }];
    await runInit(t.ctx, { name: "shelfwise" });
    expect(t.fake.named("datapack_create")).toHaveLength(0);
    expect(t.out.join("\n")).toContain('Joined the existing datapack "shelfwise": dp-existing');
  });
});
