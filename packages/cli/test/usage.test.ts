import { describe, expect, it } from "vitest";
import { totals } from "../src/bench/runner.js";
import { parseClaudeOutput, parseCodexJsonl } from "../src/bench/usage.js";

const line = (value: unknown) => JSON.stringify(value);

// Hand-written to follow the event names `codex exec --json` emits.
const CODEX_SAMPLE = [
  line({ type: "thread.started", thread_id: "t1" }),
  line({ type: "turn.started" }),
  line({ type: "item.started", item: { id: "item_0", type: "command_execution", command: "ls", status: "in_progress" } }),
  line({ type: "item.completed", item: { id: "item_0", type: "command_execution", command: "ls", aggregated_output: "src", exit_code: 0, status: "completed" } }),
  line({ type: "item.completed", item: { id: "item_1", type: "mcp_tool_call", server: "meko", tool: "context_search", arguments: {}, status: "completed" } }),
  line({ type: "item.completed", item: { id: "item_2", type: "command_execution", command: "node scripts/test.mjs", exit_code: 0, status: "completed" } }),
  line({ type: "item.completed", item: { id: "item_3", type: "mcp_tool_call", server: "meko", tool: "memory_add", status: "completed" } }),
  line({ type: "item.completed", item: { id: "item_4", type: "mcp_tool_call", server: "other", tool: "noise", status: "completed" } }),
  line({ type: "item.completed", item: { id: "item_5", type: "agent_message", text: "Done." } }),
  line({ type: "turn.completed", usage: { input_tokens: 1000, cached_input_tokens: 600, output_tokens: 80, reasoning_output_tokens: 30 } }),
  line({ type: "turn.completed", usage: { input_tokens: 500, cached_input_tokens: 400, output_tokens: 20 } }),
  "not json at all",
  '{"type":"turn.comp',
].join("\n");

describe("parseCodexJsonl", () => {
  it("sums usage over turn.completed events", () => {
    const usage = parseCodexJsonl(CODEX_SAMPLE);
    expect(usage.inputTokens).toBe(1500);
    expect(usage.cachedTokens).toBe(1000);
    expect(usage.outputTokens).toBe(100);
    expect(usage.reasoningTokens).toBe(30);
    expect(usage.turns).toBe(2);
  });

  it("counts shell commands once each and only meko tool calls", () => {
    const usage = parseCodexJsonl(CODEX_SAMPLE);
    expect(usage.shellCommands).toBe(2);
    expect(usage.commands).toEqual(["ls", "node scripts/test.mjs"]);
    expect(usage.mekoCalls).toBe(2);
    expect(usage.mekoByTool).toEqual({ context_search: 1, memory_add: 1 });
    expect(usage.finalMessage).toBe("Done.");
  });

  it("returns nulls for output with no usage", () => {
    const usage = parseCodexJsonl("garbage\n");
    expect(usage.inputTokens).toBeNull();
    expect(usage.shellCommands).toBeNull();
  });

  it("records failures", () => {
    const usage = parseCodexJsonl([line({ type: "turn.failed", error: { message: "rate limited" } }), line({ type: "error", message: "boom" })].join("\n"));
    expect(usage.errors).toEqual(["rate limited", "boom"]);
  });

  it("feeds totals", () => {
    expect(totals(parseCodexJsonl(CODEX_SAMPLE))).toEqual({ totalTokens: 1600, uncachedTokens: 600 });
  });
});

const CLAUDE_RESULT = {
  type: "result",
  subtype: "success",
  is_error: false,
  duration_ms: 41234,
  num_turns: 9,
  result: "All done.",
  total_cost_usd: 0.1234,
  usage: { input_tokens: 12, cache_creation_input_tokens: 3000, cache_read_input_tokens: 20000, output_tokens: 900 },
};

describe("parseClaudeOutput", () => {
  it("reads a single json result", () => {
    const usage = parseClaudeOutput(JSON.stringify(CLAUDE_RESULT));
    expect(usage.inputTokens).toBe(23012);
    expect(usage.cachedTokens).toBe(20000);
    expect(usage.outputTokens).toBe(900);
    expect(usage.costUsd).toBe(0.1234);
    expect(usage.turns).toBe(9);
    expect(usage.shellCommands).toBeNull();
    expect(usage.mekoCalls).toBeNull();
    expect(totals(usage)).toEqual({ totalTokens: 23912, uncachedTokens: 3912 });
  });

  it("reads stream-json events, counting Bash and meko tool calls", () => {
    const stream = [
      line({ type: "system", subtype: "init" }),
      line({ type: "assistant", message: { content: [{ type: "text", text: "plan" }, { type: "tool_use", id: "u1", name: "mcp__meko__context_search", input: {} }] } }),
      line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "u1", content: "..." }] } }),
      line({ type: "assistant", message: { content: [{ type: "tool_use", id: "u2", name: "Bash", input: { command: "node scripts/test.mjs" } }] } }),
      line({ type: "assistant", message: { content: [{ type: "tool_use", id: "u2", name: "Bash", input: { command: "node scripts/test.mjs" } }] } }),
      line({ type: "assistant", message: { content: [{ type: "tool_use", id: "u3", name: "Edit", input: {} }, { type: "tool_use", id: "u4", name: "mcp__meko__memory_add", input: {} }] } }),
      line(CLAUDE_RESULT),
    ].join("\n");
    const usage = parseClaudeOutput(stream);
    expect(usage.shellCommands).toBe(1);
    expect(usage.commands).toEqual(["node scripts/test.mjs"]);
    expect(usage.mekoCalls).toBe(2);
    expect(usage.mekoByTool).toEqual({ context_search: 1, memory_add: 1 });
    expect(usage.costUsd).toBe(0.1234);
  });

  it("shortens long multi-line commands", () => {
    const long = `echo ${"x".repeat(400)}\nsecond line`;
    const stream = line({ type: "assistant", message: { content: [{ type: "tool_use", id: "u1", name: "Bash", input: { command: long } }] } });
    const [command] = parseClaudeOutput(stream).commands;
    expect(command?.length).toBe(300);
    expect(command?.endsWith("...")).toBe(true);
    expect(command).not.toContain("\n");
  });

  it("reads the array form of --output-format json --verbose", () => {
    const usage = parseClaudeOutput(JSON.stringify([{ type: "system" }, CLAUDE_RESULT]));
    expect(usage.outputTokens).toBe(900);
  });

  it("records error results", () => {
    const usage = parseClaudeOutput(JSON.stringify({ ...CLAUDE_RESULT, is_error: true, result: "Credit balance too low" }));
    expect(usage.errors).toEqual(["Credit balance too low"]);
  });

  it("returns nulls for output that is not JSON", () => {
    expect(parseClaudeOutput("Error: not logged in").inputTokens).toBeNull();
  });
});
