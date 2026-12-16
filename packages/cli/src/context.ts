import { CliError } from "./errors.js";
import { findConfig } from "./config.js";
import type { MekoApi } from "./meko/api.js";

export interface Ctx {
  cwd: string;
  env: NodeJS.ProcessEnv;
  debug: boolean;
  out: (line: string) => void;
  err: (line: string) => void;
  /** Lazy so that commands which never reach Meko do not need the key. */
  api: () => MekoApi;
}

export const DEFAULT_AGENT = "cli";
export const KINDS = ["gotcha", "decision", "convention", "review"] as const;
export type Kind = (typeof KINDS)[number];

/** Datapack precedence: --datapack, then BATON_DATAPACK, then the nearest .baton.json. */
export function resolveDatapack(ctx: Ctx, explicit: string | undefined, required: true): string;
export function resolveDatapack(ctx: Ctx, explicit: string | undefined, required: boolean): string | undefined;
export function resolveDatapack(ctx: Ctx, explicit: string | undefined, required: boolean): string | undefined {
  const fromEnv = ctx.env.BATON_DATAPACK?.trim();
  const found = explicit?.trim() || fromEnv || findConfig(ctx.cwd)?.config.datapackId;
  if (!found && required) {
    throw new CliError("No datapack configured. Run `baton init` in your repo, or pass --datapack <id>.");
  }
  return found || undefined;
}

export function resolveAgent(ctx: Ctx, explicit: string | undefined): string {
  const agent = (explicit ?? ctx.env.BATON_AGENT ?? DEFAULT_AGENT).trim();
  if (!/^[A-Za-z0-9_.-]{1,32}$/.test(agent)) {
    throw new CliError(`Invalid agent name "${agent}". Use letters, digits, dot, dash or underscore (max 32).`);
  }
  return agent;
}
