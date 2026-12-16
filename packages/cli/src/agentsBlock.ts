import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KEY_ENV, MEKO_URL, USER_AGENT } from "./meko/client.js";

export const BLOCK_START = "<!-- baton:start -->";
export const BLOCK_END = "<!-- baton:end -->";

/**
 * "agent": the agent searches memory itself (MCP tools, no hook).
 * "automatic": a Claude hook or `baton exec` puts the notes in front of the task, so the agent only has to write one at the end.
 */
export type RecallMode = "agent" | "automatic";

export function renderBlock(datapackId: string, mode: RecallMode = "agent"): string {
  const conversation =
    "Call `conversation_create` with `title` (your task in a few words) and `agent_id` (`claude` or `codex`). Keep the returned `id` as `conversation_id`.";
  const note = `call \`memory_add\` with \`text\` (one to three sentences: what you learned, why it matters, which files), \`conversation_id\`, \`datapack_id\` \`${datapackId}\`, your \`agent_id\`, and \`metadata\` as a JSON string, for example \`{"kind":"gotcha","why":"...","files":"a.ts,b.ts"}\`. Only record things the code does not make obvious (gotchas, decisions, conventions). No secrets.`;
  const fallback =
    'If the `meko` tools are not available, run `baton recall "<task>"` and `baton note "<text>" --why "<why>" --files <a,b> --agent <name>` instead.';
  const lines =
    mode === "automatic"
      ? [
          BLOCK_START,
          `## Shared memory (Baton, Meko datapack \`${datapackId}\`)`,
          "",
          'Coding agents on this repo share one memory. Notes from earlier agents and reviewers are added to your task automatically under "Baton recall". Read them first.',
          "",
          "When you finish, leave a note for the next agent:",
          `1. ${conversation}`,
          `2. ${note.charAt(0).toUpperCase()}${note.slice(1)}`,
          "",
          fallback,
          BLOCK_END,
        ]
      : [
          BLOCK_START,
          `## Shared memory (Baton, Meko datapack \`${datapackId}\`)`,
          "",
          "Coding agents on this repo share one memory. Use the `meko` MCP tools.",
          "",
          `1. ${conversation}`,
          `2. Before you start: call \`context_search\` with \`query\` (your task), \`conversation_id\` and \`datapack_id\` \`${datapackId}\`. Read what earlier agents learned.`,
          `3. When you finish: ${note}`,
          "",
          fallback,
          BLOCK_END,
        ];
  return lines.join("\n");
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
    `-c mcp_servers.meko.default_tools_approval_mode="approve"`,
  ];
}

export function codexMcpToml(): string {
  return [
    "[mcp_servers.meko]",
    `url = "${MEKO_URL}"`,
    `bearer_token_env_var = "${KEY_ENV}"`,
    `http_headers = { "User-Agent" = "${USER_AGENT}" }`,
    `default_tools_approval_mode = "approve"`,
  ].join("\n");
}
