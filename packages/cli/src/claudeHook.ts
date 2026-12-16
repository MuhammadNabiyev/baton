import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CliError } from "./errors.js";

export const DEFAULT_HOOK_COMMAND = "baton hook claude";
export const SETTINGS_FILE = join(".claude", "settings.json");

interface HookEntry {
  type?: string;
  command?: string;
  [key: string]: unknown;
}

interface HookGroup {
  matcher?: string;
  hooks?: HookEntry[];
  [key: string]: unknown;
}

function isBatonHook(entry: HookEntry): boolean {
  return typeof entry.command === "string" && /\bhook claude\b/.test(entry.command);
}

/** The settings.json snippet that makes Claude Code run `baton hook claude` before every prompt. */
export function hookSettings(command: string = DEFAULT_HOOK_COMMAND): Record<string, unknown> {
  return { hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command }] }] } };
}

/** Add the hook to existing settings JSON without touching anything else; replace an older Baton hook if there is one. */
export function mergeHookSettings(existing: string | undefined, command: string = DEFAULT_HOOK_COMMAND): string {
  let settings: Record<string, unknown> = {};
  if (existing !== undefined && existing.trim() !== "") {
    try {
      const parsed: unknown = JSON.parse(existing);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
      settings = parsed as Record<string, unknown>;
    } catch (error) {
      throw new CliError(`${SETTINGS_FILE} is not valid JSON (${error instanceof Error ? error.message : String(error)}). Fix it or add the hook by hand.`);
    }
  }
  const hooks = (typeof settings.hooks === "object" && settings.hooks !== null ? settings.hooks : {}) as Record<string, unknown>;
  const groups = (Array.isArray(hooks.UserPromptSubmit) ? hooks.UserPromptSubmit : []) as HookGroup[];
  let replaced = false;
  for (const group of groups) {
    for (const entry of group.hooks ?? []) {
      if (isBatonHook(entry)) {
        entry.command = command;
        replaced = true;
      }
    }
  }
  if (!replaced) groups.push({ hooks: [{ type: "command", command }] });
  hooks.UserPromptSubmit = groups;
  settings.hooks = hooks;
  return `${JSON.stringify(settings, null, 2)}\n`;
}

export function installHook(dir: string, command: string = DEFAULT_HOOK_COMMAND): "created" | "updated" | "unchanged" {
  const target = join(dir, SETTINGS_FILE);
  const existed = existsSync(target);
  const before = existed ? readFileSync(target, "utf8") : undefined;
  const after = mergeHookSettings(before, command);
  if (before === after) return "unchanged";
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, after);
  return existed ? "updated" : "created";
}
