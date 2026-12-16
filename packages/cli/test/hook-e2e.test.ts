import { spawn } from "node:child_process";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { tempDir } from "./helpers.js";

const KEY = "mko_tkn_e2e_secret";
const entry = join(import.meta.dirname, "..", "src", "index.ts");
const tsx = join(import.meta.dirname, "..", "..", "..", "node_modules", "tsx", "dist", "cli.mjs");

let server: Server | undefined;

async function startMeko(delayMs = 0): Promise<{ url: string; headers: IncomingHttpHeaders[] }> {
  const headers: IncomingHttpHeaders[] = [];
  server = createServer(async (req, res) => {
    headers.push(req.headers);
    const mcp = new McpServer({ name: "fake-meko", version: "0.0.1" });
    mcp.registerTool("conversation_create", { description: "start", inputSchema: { title: z.string().optional(), agent_id: z.string().optional() } }, async (args) => ({
      content: [{ type: "text" as const, text: JSON.stringify({ id: "0123456789abcdef0123456789abcdef", ...args }) }],
    }));
    mcp.registerTool(
      "context_search",
      { description: "search", inputSchema: { query: z.string(), conversation_id: z.string(), datapack_id: z.string().optional(), limit: z.number().optional(), agent_id: z.string().optional() } },
      async () => {
        if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
        const body = {
          results: { knowledge_base: [], memory: [{ id: "m1", memory: "Shelf names are unique ignoring case.", score: 0.5, agent_id: "reviewer", metadata: { kind: "review" } }], conversation: { hits: [], thread: [] } },
          token_savings: { tokens_saved: 4200 },
          match_quality: "high",
        };
        return { content: [{ type: "text" as const, text: JSON.stringify(body) }] };
      },
    );
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void mcp.close();
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, headers };
}

afterEach(async () => {
  const current = server;
  server = undefined;
  if (current) await new Promise<void>((resolve) => current.close(() => resolve()));
});

/** The real process: stdin in, stdout out, exit code. Resolves with how long it took. */
function runHookProcess(cwd: string, env: Record<string, string>, stdin: string): Promise<{ code: number | null; stdout: string; stderr: string; ms: number }> {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [tsx, entry, "hook", "claude"], { cwd, env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("close", (code) => resolve({ code, stdout, stderr, ms: Date.now() - started }));
    child.stdin.end(stdin);
  });
}

describe("baton hook claude as a real process", () => {
  it("talks to the MCP server, prints the context JSON, logs the recall and exits", async () => {
    const meko = await startMeko();
    const project = tempDir();
    writeFileSync(join(project, ".baton.json"), JSON.stringify({ datapackId: "dp-e2e", name: "e2e" }));
    const log = join(tempDir(), "recall.jsonl");
    const result = await runHookProcess(project, { MEKO_API_KEY: KEY, BATON_MEKO_URL: meko.url, BATON_HOOK_LOG: log }, JSON.stringify({ cwd: project, prompt: "add createShelf to shelves" }));

    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
    expect(parsed.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(parsed.hookSpecificOutput.additionalContext).toContain("Shelf names are unique ignoring case.");
    expect(result.stdout + result.stderr).not.toContain(KEY);
    expect(JSON.parse(readFileSync(log, "utf8").trim())).toMatchObject({ event: "recall", memories: 1, matchQuality: "high", tokensSaved: 4200 });
    expect(meko.headers.every((sent) => sent.authorization === `Bearer ${KEY}` && sent["user-agent"] === "baton/0.1")).toBe(true);
  }, 30_000);

  it("prints nothing, exits 0 and does not hang when Meko is not reachable", async () => {
    const project = tempDir();
    writeFileSync(join(project, ".baton.json"), JSON.stringify({ datapackId: "dp-e2e", name: "e2e" }));
    const result = await runHookProcess(project, { MEKO_API_KEY: KEY, BATON_MEKO_URL: "http://127.0.0.1:9/mcp" }, JSON.stringify({ cwd: project, prompt: "add createShelf to shelves" }));
    expect(result.code).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.ms).toBeLessThan(15_000);
  }, 30_000);

  it("gives up on a Meko that is too slow: nothing printed, exit 0, within the time limit", async () => {
    const meko = await startMeko(30_000);
    const project = tempDir();
    writeFileSync(join(project, ".baton.json"), JSON.stringify({ datapackId: "dp-e2e", name: "e2e" }));
    const log = join(tempDir(), "recall.jsonl");
    const result = await runHookProcess(project, { MEKO_API_KEY: KEY, BATON_MEKO_URL: meko.url, BATON_HOOK_LOG: log }, JSON.stringify({ cwd: project, prompt: "add createShelf to shelves" }));
    expect(result.code).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.ms).toBeGreaterThan(7000);
    expect(result.ms).toBeLessThan(14_000);
    expect(readFileSync(log, "utf8")).toContain("no answer within 8000 ms");
  }, 40_000);

  it("prints nothing and exits 0 without a key", async () => {
    const project = tempDir();
    writeFileSync(join(project, ".baton.json"), JSON.stringify({ datapackId: "dp-e2e", name: "e2e" }));
    const result = await runHookProcess(project, { MEKO_API_KEY: "" }, JSON.stringify({ cwd: project, prompt: "add createShelf to shelves" }));
    expect(result.code).toBe(0);
    expect(result.stdout).toBe("");
  }, 30_000);
});
