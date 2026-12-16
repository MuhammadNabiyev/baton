import { appendFileSync } from "node:fs";
import { findConfig } from "../config.js";
import type { Ctx } from "../context.js";
import { redact } from "../errors.js";
import { KEY_ENV } from "../meko/client.js";
import { recallBrief } from "../recall.js";

export const HOOK_TIMEOUT_MS = 8000;

export interface HookDeps {
  readStdin: () => Promise<string>;
  timeoutMs?: number;
}

interface HookInput {
  prompt?: unknown;
  cwd?: unknown;
}

/** One JSON line per hook run, if BATON_HOOK_LOG is set. The benchmark reads it; it is never written otherwise. */
function logEvent(ctx: Ctx, event: Record<string, unknown>): void {
  const file = ctx.env.BATON_HOOK_LOG;
  if (!file) return;
  try {
    appendFileSync(file, `${JSON.stringify({ ts: new Date().toISOString(), ...event })}\n`);
  } catch {
    // Logging must never be the reason the hook fails.
  }
}

async function compute(ctx: Ctx, deps: HookDeps): Promise<string | undefined> {
  const input = JSON.parse(await deps.readStdin()) as HookInput;
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  if (prompt.length < 3 || prompt.startsWith("/")) return undefined;
  const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : ctx.cwd;
  const datapackId = ctx.env.BATON_DATAPACK?.trim() || findConfig(cwd)?.config.datapackId;
  if (!datapackId) return undefined;

  const outcome = await recallBrief(ctx.api(), { query: prompt, datapackId, agentId: ctx.env.BATON_AGENT?.trim() || "claude" });
  logEvent(ctx, {
    event: "recall",
    memories: outcome.memories,
    tokens: outcome.tokens,
    ms: outcome.ms,
    matchQuality: outcome.matchQuality ?? null,
    tokensSaved: outcome.tokensSaved ?? null,
  });
  return JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: outcome.injection } });
}

/**
 * Claude Code UserPromptSubmit hook. Reads the hook JSON from stdin, searches shared memory with the prompt and prints
 * the notes as additional context. It must never get in the way of the user: any error, or no answer within the
 * time limit, prints nothing and the prompt goes through untouched.
 */
export async function runHook(ctx: Ctx, deps: HookDeps): Promise<void> {
  const timeoutMs = deps.timeoutMs ?? HOOK_TIMEOUT_MS;
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), timeoutMs);
    });
    const result = await Promise.race([compute(ctx, deps), timeout]);
    if (result === "timeout") {
      logEvent(ctx, { event: "error", message: `no answer within ${timeoutMs} ms` });
    } else if (result !== undefined) {
      ctx.out(result);
    }
  } catch (error) {
    logEvent(ctx, { event: "error", message: redact(error instanceof Error ? error.message : String(error), ctx.env[KEY_ENV]).slice(0, 300) });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
