import { basename, join } from "node:path";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { CliError } from "../errors.js";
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
    const found = await ctx.api().findDatapackByName(name);
    if (found) {
      datapackId = found;
      ctx.out(`Joined the existing datapack "${name}": ${datapackId}`);
    } else {
      datapackId = await ctx.api().createDatapack(name);
      ctx.out(`Created datapack "${name}": ${datapackId}`);
    }
    writeConfig(ctx.cwd, { datapackId, name });
  }

  const hookCommand = options.hookCommand ?? DEFAULT_HOOK_COMMAND;
  const block = renderBlock(datapackId, options.installHook ? "automatic" : "agent");
  for (const file of ["AGENTS.md", "CLAUDE.md"]) {
    ctx.out(`${writeBlockFile(ctx.cwd, file, block)} ${file}`);
  }

  ctx.out("");
  ctx.out(`Wrote ${CONFIG_FILE}. Keep your key in the environment (${KEY_ENV}), never in a file.`);
  ctx.out("");
  if (options.installHook) {
    // Claude Code gets the Meko MCP server from the repo's .mcp.json; the key stays a ${MEKO_API_KEY} reference.
    ctx.out(`${writeMcpJson(ctx.cwd)} .mcp.json (Meko MCP server for Claude Code; the key is read from the environment)`);
  } else {
    ctx.out("Claude Code: save this as .mcp.json in the repo (the key is read from the environment):");
    ctx.out(claudeMcpConfig());
  }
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

function writeMcpJson(dir: string): "created" | "updated" {
  const target = join(dir, ".mcp.json");
  const existed = existsSync(target);
  let current: { mcpServers?: Record<string, unknown> } = {};
  if (existed) {
    try {
      current = JSON.parse(readFileSync(target, "utf8")) as typeof current;
    } catch {
      throw new CliError(".mcp.json exists but is not valid JSON; fix it or add the Meko server by hand.");
    }
  }
  const meko = (JSON.parse(claudeMcpConfig()) as { mcpServers: Record<string, unknown> }).mcpServers.meko;
  current.mcpServers = { ...(current.mcpServers ?? {}), meko };
  writeFileSync(target, `${JSON.stringify(current, null, 2)}\n`);
  return existed ? "updated" : "created";
}
