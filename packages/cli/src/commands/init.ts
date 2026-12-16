import { basename } from "node:path";
import { claudeMcpConfig, codexMcpFlags, codexMcpToml, renderBlock, writeBlockFile } from "../agentsBlock.js";
import { DEFAULT_HOOK_COMMAND, SETTINGS_FILE, hookSettings, installHook } from "../claudeHook.js";
import { readConfigAt, writeConfig, CONFIG_FILE } from "../config.js";
import type { Ctx } from "../context.js";
import { KEY_ENV } from "../meko/client.js";

export interface InitOptions {
  name?: string;
  force?: boolean;
  /** Write the Claude Code recall hook into .claude/settings.json instead of only printing it. */
  installHook?: boolean;
  /** How the hook starts Baton. Default: baton hook claude. */
  hookCommand?: string;
}

export async function runInit(ctx: Ctx, options: InitOptions): Promise<void> {
  const existing = readConfigAt(ctx.cwd);
  let datapackId: string;
  let name: string;

  if (existing && !options.force) {
    datapackId = existing.datapackId;
    name = existing.name;
    ctx.out(`Using the datapack from ${CONFIG_FILE}: ${datapackId}`);
  } else {
    name = options.name?.trim() || basename(ctx.cwd) || "baton";
    datapackId = await ctx.api().createDatapack(name);
    writeConfig(ctx.cwd, { datapackId, name });
    ctx.out(`Created datapack "${name}": ${datapackId}`);
  }

  const hookCommand = options.hookCommand ?? DEFAULT_HOOK_COMMAND;
  const block = renderBlock(datapackId, options.installHook ? "automatic" : "agent");
  for (const file of ["AGENTS.md", "CLAUDE.md"]) {
    ctx.out(`${writeBlockFile(ctx.cwd, file, block)} ${file}`);
  }

  ctx.out("");
  ctx.out(`Wrote ${CONFIG_FILE}. Keep your key in the environment (${KEY_ENV}), never in a file.`);
  ctx.out("");
  ctx.out("Claude Code: save this as .mcp.json in the repo (the key is read from the environment):");
  ctx.out(claudeMcpConfig());
  ctx.out("");
  ctx.out("Codex CLI: add this to ~/.codex/config.toml:");
  ctx.out(codexMcpToml());
  ctx.out("");
  ctx.out("or pass it per run:");
  ctx.out(`codex exec ${codexMcpFlags().join(" ")} "<task>"`);
  ctx.out("");
  if (options.installHook) {
    ctx.out(`${installHook(ctx.cwd, hookCommand)} ${SETTINGS_FILE} (Claude Code now recalls shared memory before every prompt)`);
  } else {
    ctx.out(`Guaranteed recall for Claude Code: add this to ${SETTINGS_FILE}, or run \`baton init --install-hook\`:`);
    ctx.out(JSON.stringify(hookSettings(hookCommand), null, 2));
  }
  ctx.out("");
  ctx.out("Guaranteed recall for Codex, which has no prompt hook: run it through baton, with the prompt last:");
  ctx.out('baton exec -- codex exec --json "<task>"');
}
