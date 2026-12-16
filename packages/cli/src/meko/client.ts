import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CliError } from "../errors.js";

export const MEKO_URL = "https://mcp.mekodata.ai/mcp";
export const USER_AGENT = "baton/0.1";
export const KEY_ENV = "MEKO_API_KEY";

/**
 * The only surface the CLI needs from Meko. `callTool` returns the tool result already unwrapped:
 * parsed JSON when the server sent JSON text, otherwise the plain text. Tests swap in a fake.
 */
export interface MekoClient {
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
  close(): Promise<void>;
}

export class MekoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MekoError";
  }
}

export function requireApiKey(env: NodeJS.ProcessEnv): string {
  const key = env[KEY_ENV]?.trim();
  if (!key) {
    throw new CliError(
      `${KEY_ENV} is not set. Export it in your shell before running this command ` +
        `(PowerShell: $env:${KEY_ENV}="..."; bash: export ${KEY_ENV}=...). Baton never reads or writes the key from a file.`,
    );
  }
  return key;
}

interface RawToolResult {
  content?: unknown;
  isError?: boolean;
  structuredContent?: unknown;
}

function textParts(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  return content
    .map((part) => {
      const entry = part as { type?: unknown; text?: unknown } | null;
      return entry && typeof entry === "object" && entry.type === "text" ? String(entry.text ?? "") : "";
    })
    .filter((text) => text.length > 0);
}

function tryJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed || !/^[[{"]/.test(trimmed)) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

/** Turn an MCP tools/call result into plain data. Exported for tests. */
export function unwrapToolResult(tool: string, result: RawToolResult): unknown {
  const parts = textParts(result.content);
  const text = parts.join("\n");
  if (result.isError) {
    throw new MekoError(`${tool} failed: ${text.slice(0, 500) || "no error text returned"}`);
  }
  if (result.structuredContent !== undefined && result.structuredContent !== null) {
    const failure = describeFailure(tool, result.structuredContent, "");
    if (failure) throw new MekoError(failure);
    return result.structuredContent;
  }
  if (parts.length > 1) {
    const parsed = parts.map(tryJson);
    if (parsed.every((entry) => entry !== undefined)) return parsed;
  }
  const parsed = tryJson(text);
  const failure = describeFailure(tool, parsed, text);
  if (failure) throw new MekoError(failure);
  return parsed !== undefined ? parsed : text;
}

const VALIDATION_TEXT = /validation error|field required|input should be|missing required|unexpected keyword|is not valid under any of the given schemas/i;

/** Meko reports some failures as ordinary results: {"error": ...} or pydantic text with isError false. */
function describeFailure(tool: string, parsed: unknown, text: string): string | undefined {
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const dict = parsed as Record<string, unknown>;
    if (typeof dict.error === "string" || (dict.error && typeof dict.error === "object")) {
      const detail = dict.detail === undefined ? "" : ` (${typeof dict.detail === "string" ? dict.detail : JSON.stringify(dict.detail)})`;
      const error = typeof dict.error === "string" ? dict.error : JSON.stringify(dict.error);
      return `${tool} failed: ${error}${detail}`.slice(0, 600);
    }
    return undefined;
  }
  if (parsed === undefined && VALIDATION_TEXT.test(text)) {
    return `${tool} rejected the request: ${text.slice(0, 500)}`;
  }
  return undefined;
}

export interface McpClientOptions {
  apiKey: string;
  url?: string;
  userAgent?: string;
}

export class McpMekoClient implements MekoClient {
  private connecting: Promise<Client> | undefined;

  constructor(private readonly options: McpClientOptions) {}

  private connect(): Promise<Client> {
    this.connecting ??= (async () => {
      const transport = new StreamableHTTPClientTransport(new URL(this.options.url ?? MEKO_URL), {
        requestInit: {
          headers: {
            Authorization: `Bearer ${this.options.apiKey}`,
            "User-Agent": this.options.userAgent ?? USER_AGENT,
          },
        },
      });
      const client = new Client({ name: "baton", version: "0.1.0" });
      await client.connect(transport);
      return client;
    })();
    return this.connecting;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const client = await this.connect();
    const result = (await client.callTool({ name, arguments: args })) as RawToolResult;
    return unwrapToolResult(name, result);
  }

  async close(): Promise<void> {
    if (!this.connecting) return;
    try {
      const client = await this.connecting;
      await client.close();
    } catch {
      // A failed connect has nothing to close.
    }
  }
}

/** Describe the shape of a value without its content, for --debug output. */
export function describeShape(value: unknown, depth = 0): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return `array[${value.length}]${value.length > 0 && depth < 2 ? `<${describeShape(value[0], depth + 1)}>` : ""}`;
  if (typeof value === "object") {
    if (depth >= 3) return "object";
    const entries = Object.entries(value as Record<string, unknown>).map(([key, entry]) => `${key}:${describeShape(entry, depth + 1)}`);
    return `{${entries.join(",")}}`;
  }
  return typeof value;
}

/** Wrap a client so every call logs its arguments and the shape plus a truncated copy of the response. */
export function withDebug(client: MekoClient, log: (line: string) => void): MekoClient {
  return {
    async callTool(name, args) {
      log(`meko> ${name} ${JSON.stringify(args)}`);
      try {
        const result = await client.callTool(name, args);
        const raw = JSON.stringify(result) ?? String(result);
        log(`meko< ${name} shape=${describeShape(result)}`);
        log(`meko< ${name} raw=${raw.length > 2000 ? `${raw.slice(0, 2000)}... (${raw.length} chars)` : raw}`);
        return result;
      } catch (error) {
        log(`meko! ${name} ${error instanceof Error ? error.message : String(error)}`);
        throw error;
      }
    },
    close: () => client.close(),
  };
}
