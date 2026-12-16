import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { MekoError, McpMekoClient } from "../src/meko/client.js";
import { MekoApi } from "../src/meko/api.js";

const KEY = "mko_tkn_local_test_key";
let server: Server | undefined;

/** A local stand-in for the Meko MCP endpoint, built with the official SDK server. */
async function startServer(): Promise<{ url: string; headers: IncomingHttpHeaders[]; calls: Array<{ tool: string; args: unknown }> }> {
  const headers: IncomingHttpHeaders[] = [];
  const calls: Array<{ tool: string; args: unknown }> = [];
  server = createServer(async (req, res) => {
    headers.push(req.headers);
    const mcp = new McpServer({ name: "fake-meko", version: "0.0.1" });
    mcp.registerTool(
      "conversation_create",
      { description: "start", inputSchema: { title: z.string().optional(), agent_id: z.string().optional() } },
      async (args) => {
        calls.push({ tool: "conversation_create", args });
        return { content: [{ type: "text" as const, text: JSON.stringify({ id: "0123456789abcdef0123456789abcdef", ...args }) }] };
      },
    );
    mcp.registerTool(
      "memory_add",
      { description: "add", inputSchema: { text: z.string(), conversation_id: z.string(), metadata: z.string().optional() } },
      async (args) => {
        calls.push({ tool: "memory_add", args });
        return { content: [{ type: "text" as const, text: JSON.stringify({ results: [{ id: "m-1", memory: args.text, event: "ADD" }] }) }] };
      },
    );
    mcp.registerTool("broken", { description: "fails", inputSchema: {} }, async () => ({
      content: [{ type: "text" as const, text: JSON.stringify({ error: "no grant", detail: "datapack is read only" }) }],
    }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void mcp.close();
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/mcp`, headers, calls };
}

afterEach(async () => {
  const current = server;
  server = undefined;
  if (current) await new Promise<void>((resolve) => current.close(() => resolve()));
});

describe("McpMekoClient against a local MCP server", () => {
  it("sends the bearer key and the baton user agent, and unwraps JSON text results", async () => {
    const local = await startServer();
    const client = new McpMekoClient({ apiKey: KEY, url: local.url });
    try {
      const result = await client.callTool("conversation_create", { title: "t", agent_id: "claude" });
      expect(result).toEqual({ id: "0123456789abcdef0123456789abcdef", title: "t", agent_id: "claude" });
    } finally {
      await client.close();
    }
    expect(local.headers.length).toBeGreaterThan(0);
    for (const sent of local.headers) {
      expect(sent.authorization).toBe(`Bearer ${KEY}`);
      expect(sent["user-agent"]).toBe("baton/0.1");
    }
  });

  it("throws a MekoError for an {error} result", async () => {
    const local = await startServer();
    const client = new McpMekoClient({ apiKey: KEY, url: local.url });
    try {
      await expect(client.callTool("broken", {})).rejects.toThrow(MekoError);
    } finally {
      await client.close();
    }
  });

  it("MekoApi creates one conversation and sends metadata as a JSON string", async () => {
    const local = await startServer();
    const client = new McpMekoClient({ apiKey: KEY, url: local.url });
    const api = new MekoApi(client);
    try {
      await api.memoryAdd({ text: "one", datapackId: "d", agentId: "codex", metadata: { kind: "gotcha" } });
      await api.memoryAdd({ text: "two", datapackId: "d", agentId: "codex", metadata: { kind: "decision" } });
    } finally {
      await api.close();
    }
    expect(local.calls.filter((call) => call.tool === "conversation_create")).toHaveLength(1);
    const adds = local.calls.filter((call) => call.tool === "memory_add");
    expect(adds).toHaveLength(2);
    expect((adds[0]?.args as { conversation_id: string }).conversation_id).toBe("0123456789abcdef0123456789abcdef");
    expect((adds[0]?.args as { metadata: string }).metadata).toBe('{"kind":"gotcha"}');
  });
});
