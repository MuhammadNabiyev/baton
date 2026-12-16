import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import type { Ctx } from "../src/context.js";
import { MekoApi } from "../src/meko/api.js";
import type { MekoClient } from "../src/meko/client.js";

export interface RecordedCall {
  name: string;
  args: Record<string, unknown>;
}

export type Handler = (args: Record<string, unknown>, calls: RecordedCall[]) => unknown;

export const CONVERSATION_ID = "0123456789abcdef0123456789abcdef";
export const DATAPACK_ID = "7b0c1f3e-6a52-4c53-9d0e-1f2a3b4c5d6e";

/** In-memory stand-in for the Meko MCP server, answering in the shapes the real server uses. */
export class FakeMeko implements MekoClient {
  calls: RecordedCall[] = [];
  closed = false;
  handlers: Record<string, Handler> = {
    conversation_create: (args) => ({ id: CONVERSATION_ID, agent_id: args.agent_id, title: args.title }),
    datapack_create: (args) => ({ datapack_id: DATAPACK_ID, agent_id: "meko_agent", name: args.name }),
    datapack_list: () => [],
    context_search: () => ({
      results: {
        knowledge_base: [],
        memory: [
          {
            id: "m1",
            memory: "Run tests with node scripts/test.mjs, plain vitest fails on the seed file.",
            score: 0.48,
            agent_id: "codex",
            metadata: { kind: "gotcha", why: "the script regenerates and seeds", files: "scripts/test.mjs", meko_datapack_id: DATAPACK_ID },
            created_at: "2026-12-01T10:00:00Z",
          },
          { id: "m2", memory: "Dates go through src/lib/time.ts.", score: 0.31, agent_id: "claude", metadata: { kind: "convention" } },
        ],
        conversation: { hits: [], thread: [] },
      },
      token_savings: { total_tokens: 10000, memory: { tokens_sent: 400, tokens_saved: 9600 }, tokens_saved: 9600 },
      match_quality: "mid",
      agent_hint: "ok",
    }),
    memory_add: (args) => ({ results: [{ id: "new-memory-id", memory: args.text, event: "ADD", actor_id: null, role: "user" }] }),
    memory_get_all: () => ({ memories: [], total: 0, page: 1, page_size: 50, total_pages: 0, authors: [] }),
    memory_promote: () => ({ promoted: true }),
  };

  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    this.calls.push({ name, args });
    const handler = this.handlers[name];
    if (!handler) throw new Error(`FakeMeko: no handler for ${name}`);
    return handler(args, this.calls);
  }

  async close(): Promise<void> {
    this.closed = true;
  }

  named(name: string): RecordedCall[] {
    return this.calls.filter((call) => call.name === name);
  }
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "baton-test-"));
  dirs.push(dir);
  return dir;
}

export interface TestCtx {
  ctx: Ctx;
  fake: FakeMeko;
  out: string[];
  err: string[];
  dir: string;
}

export function makeCtx(overrides: Partial<Pick<Ctx, "env" | "debug">> & { dir?: string; fake?: FakeMeko } = {}): TestCtx {
  const fake = overrides.fake ?? new FakeMeko();
  const dir = overrides.dir ?? tempDir();
  const out: string[] = [];
  const err: string[] = [];
  const api = new MekoApi(fake);
  const ctx: Ctx = {
    cwd: dir,
    env: overrides.env ?? {},
    debug: overrides.debug ?? false,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    api: () => api,
  };
  return { ctx, fake, out, err, dir };
}
