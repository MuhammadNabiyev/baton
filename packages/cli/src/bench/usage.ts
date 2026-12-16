import type { ParsedUsage } from "./types.js";

type Dict = Record<string, unknown>;

function isDict(value: unknown): value is Dict {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function emptyUsage(): ParsedUsage {
  return {
    inputTokens: null,
    cachedTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    costUsd: null,
    turns: null,
    shellCommands: null,
    commands: [],
    mekoCalls: null,
    mekoByTool: {},
    finalMessage: undefined,
    errors: [],
  };
}

function parseLines(text: string): Dict[] {
  const events: Dict[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isDict(parsed)) events.push(parsed);
    } catch {
      // Not an event line (progress text, a partial line from a killed process).
    }
  }
  return events;
}

const MAX_COMMANDS = 300;

function shorten(command: unknown): string | undefined {
  if (typeof command !== "string") return undefined;
  const flat = command.replace(/\s+/g, " ").trim();
  return flat.length > 300 ? `${flat.slice(0, 297)}...` : flat;
}

function add(total: number | null, value: number | undefined): number | null {
  if (value === undefined) return total;
  return (total ?? 0) + value;
}

/**
 * `codex exec --json` prints one JSON event per line. Token usage is on `turn.completed` events and is summed;
 * shell commands are `command_execution` items and Meko calls are `mcp_tool_call` items on the meko server.
 */
export function parseCodexJsonl(stdout: string): ParsedUsage {
  const usage = emptyUsage();
  const commandIds = new Set<string>();
  const mekoIds = new Set<string>();
  let commands = 0;
  let meko = 0;
  let sawItems = false;
  let turns = 0;

  for (const event of parseLines(stdout)) {
    const type = event.type;
    if (type === "turn.completed") {
      turns += 1;
      const u = isDict(event.usage) ? event.usage : {};
      usage.inputTokens = add(usage.inputTokens, num(u.input_tokens));
      usage.cachedTokens = add(usage.cachedTokens, num(u.cached_input_tokens));
      usage.outputTokens = add(usage.outputTokens, num(u.output_tokens));
      usage.reasoningTokens = add(usage.reasoningTokens, num(u.reasoning_output_tokens));
    } else if (type === "turn.failed" || type === "error") {
      const error = isDict(event.error) ? event.error.message : event.message;
      usage.errors.push(typeof error === "string" ? error : JSON.stringify(event).slice(0, 300));
    } else if (type === "item.completed" && isDict(event.item)) {
      sawItems = true;
      const item = event.item;
      const id = typeof item.id === "string" ? item.id : undefined;
      if (item.type === "command_execution") {
        if (id === undefined || !commandIds.has(id)) {
          commands += 1;
          const text = shorten(item.command);
          if (text && usage.commands.length < MAX_COMMANDS) usage.commands.push(text);
        }
        if (id !== undefined) commandIds.add(id);
      } else if (item.type === "mcp_tool_call") {
        const server = typeof item.server === "string" ? item.server : "";
        if (server.toLowerCase().includes("meko") && (id === undefined || !mekoIds.has(id))) {
          meko += 1;
          const tool = typeof item.tool === "string" ? item.tool : "unknown";
          usage.mekoByTool[tool] = (usage.mekoByTool[tool] ?? 0) + 1;
        }
        if (id !== undefined) mekoIds.add(id);
      } else if (item.type === "agent_message" && typeof item.text === "string") {
        usage.finalMessage = item.text;
      }
    }
  }

  usage.turns = turns > 0 ? turns : null;
  if (sawItems || turns > 0) {
    usage.shellCommands = commands;
    usage.mekoCalls = meko;
  }
  return usage;
}

function claudeEvents(stdout: string): Dict[] {
  const trimmed = stdout.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.filter(isDict);
      if (isDict(parsed)) return [parsed];
    } catch {
      // Several JSON lines (stream-json), handled below.
    }
  }
  return parseLines(stdout);
}

/**
 * `claude -p --output-format json` prints one result object; with `stream-json --verbose` it prints events followed by
 * the same result object. The result carries `usage` and `total_cost_usd`. Tool calls are only visible in stream mode.
 */
export function parseClaudeOutput(stdout: string): ParsedUsage {
  const usage = emptyUsage();
  const events = claudeEvents(stdout);
  const toolIds = new Set<string>();
  let streamed = false;
  let shell = 0;
  let meko = 0;

  for (const event of events) {
    if (event.type === "assistant" && isDict(event.message) && Array.isArray(event.message.content)) {
      streamed = true;
      for (const block of event.message.content) {
        if (!isDict(block) || block.type !== "tool_use") continue;
        const id = typeof block.id === "string" ? block.id : undefined;
        if (id !== undefined) {
          if (toolIds.has(id)) continue;
          toolIds.add(id);
        }
        const name = typeof block.name === "string" ? block.name : "";
        if (name === "Bash") {
          shell += 1;
          const text = shorten(isDict(block.input) ? block.input.command : undefined);
          if (text && usage.commands.length < MAX_COMMANDS) usage.commands.push(text);
        }
        else if (name.startsWith("mcp__meko__")) {
          meko += 1;
          const tool = name.slice("mcp__meko__".length);
          usage.mekoByTool[tool] = (usage.mekoByTool[tool] ?? 0) + 1;
        }
      }
    } else if (event.type === "result") {
      const u = isDict(event.usage) ? event.usage : {};
      const fresh = num(u.input_tokens) ?? 0;
      const created = num(u.cache_creation_input_tokens) ?? 0;
      const read = num(u.cache_read_input_tokens) ?? 0;
      if (isDict(event.usage)) {
        usage.inputTokens = fresh + created + read;
        usage.cachedTokens = read;
        usage.outputTokens = num(u.output_tokens) ?? null;
      }
      usage.costUsd = num(event.total_cost_usd) ?? null;
      usage.turns = num(event.num_turns) ?? null;
      if (typeof event.result === "string") usage.finalMessage = event.result;
      if (event.is_error === true) {
        usage.errors.push(typeof event.result === "string" ? event.result.slice(0, 300) : `result error (${String(event.subtype)})`);
      }
    }
  }

  if (streamed) {
    usage.shellCommands = shell;
    usage.mekoCalls = meko;
  }
  return usage;
}
