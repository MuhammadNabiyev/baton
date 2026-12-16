import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KEY_ENV, MEKO_URL, USER_AGENT } from "./meko/client.js";

export const BLOCK_START = "<!-- baton:start -->";
export const BLOCK_END = "<!-- baton:end -->";

export function renderBlock(datapackId: string): string {
  return [
    BLOCK_START,
    `## Shared memory (Baton, Meko datapack \`${datapackId}\`)`,
    "",
    "Coding agents on this repo share one memory. Use the `meko` MCP tools.",
    "",
    "1. Call `conversation_create` with `title` (your task in a few words) and `agent_id` (`claude` or `codex`). Keep the returned `id` as `conversation_id`.",
    `2. Before you start: call \`context_search\` with \`query\` (your task), \`conversation_id\` and \`datapack_id\` \`${datapackId}\`. Read what earlier agents learned.`,
    `3. When you finish: call \`memory_add\` with \`text\` (one to three sentences: what you learned, why it matters, which files), \`conversation_id\`, \`datapack_id\` \`${datapackId}\`, your \`agent_id\`, and \`metadata\` as a JSON string, for example \`{"kind":"gotcha","why":"...","files":"a.ts,b.ts"}\`. Only record things the code does not make obvious (gotchas, decisions, conventions). No secrets.`,
    "",
    'If the `meko` tools are not available, run `baton recall "<task>"` and `baton note "<text>" --why "<why>" --files <a,b> --agent <name>` instead.',
    BLOCK_END,
  ].join("\n");
}

/** Replace the marked block if present, otherwise append it. Everything outside the markers is left alone. */
export function upsertBlock(existing: string | undefined, block: string): string {
  if (existing === undefined || existing.trim() === "") return `${block}\n`;
  const start = existing.indexOf(BLOCK_START);
  const end = existing.indexOf(BLOCK_END);
  if (start !== -1 && end > start) {
    return `${existing.slice(0, start)}${block}${existing.slice(end + BLOCK_END.length)}`;
  }
  return `${existing.replace(/\s*$/, "")}\n\n${block}\n`;
}

export function writeBlockFile(dir: string, file: string, block: string): "created" | "updated" {
  const target = join(dir, file);
  const existed = existsSync(target);
  const current = existed ? readFileSync(target, "utf8") : undefined;
  writeFileSync(target, upsertBlock(current, block));
  return existed ? "updated" : "created";
}

export function claudeMcpConfig(): string {
  return JSON.stringify(
    {
      mcpServers: {
        meko: {
          type: "http",
          url: MEKO_URL,
          headers: { Authorization: `Bearer \${${KEY_ENV}}`, "User-Agent": USER_AGENT },
        },
      },
    },
    null,
    2,
  );
}

export function codexMcpFlags(): string[] {
  return [
    `-c mcp_servers.meko.url="${MEKO_URL}"`,
    `-c mcp_servers.meko.bearer_token_env_var="${KEY_ENV}"`,
    `-c mcp_servers.meko.http_headers={"User-Agent"="${USER_AGENT}"}`,
  ];
}

export function codexMcpToml(): string {
  return [
    "[mcp_servers.meko]",
    `url = "${MEKO_URL}"`,
    `bearer_token_env_var = "${KEY_ENV}"`,
    `http_headers = { "User-Agent" = "${USER_AGENT}" }`,
  ].join("\n");
}
