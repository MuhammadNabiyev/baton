import { basename } from "node:path";
import { claudeMcpConfig, codexMcpFlags, codexMcpToml, renderBlock, writeBlockFile } from "../agentsBlock.js";
import { readConfigAt, writeConfig, CONFIG_FILE } from "../config.js";
import type { Ctx } from "../context.js";
import { KEY_ENV } from "../meko/client.js";

export interface InitOptions {
  name?: string;
  force?: boolean;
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

  const block = renderBlock(datapackId);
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
}
