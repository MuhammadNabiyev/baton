import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { MEKO_URL, KEY_ENV, USER_AGENT } from "../meko/client.js";
import type { AgentName, Condition } from "./types.js";

export const DEFAULT_CODEX_MODEL = "gpt-6.1-sol";
export type ClaudeFormat = "json" | "stream-json";

export interface AgentCommand {
  agent: AgentName;
  args: string[];
  /** Text written to the agent's stdin (Codex reads its prompt from there). */
  stdin: string | undefined;
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Files to write before launching, keyed by absolute path (outside the workspace). */
  files: Record<string, string>;
}

export interface BuildOptions {
  agent: AgentName;
  condition: Condition;
  prompt: string;
  workDir: string;
  runDir: string;
  env: NodeJS.ProcessEnv;
  model?: string;
  claudeFormat?: ClaudeFormat;
  extraArgs?: string[];
  /** Extra environment for the agent process (Claude's hook reads BATON_HOOK_LOG from here). */
  extraEnv?: Record<string, string>;
}

function childEnv(base: NodeJS.ProcessEnv, condition: Condition, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, ...extra };
  if (condition === "baseline") {
    for (const key of Object.keys(env)) {
      if (key.toUpperCase() === KEY_ENV) delete env[key];
    }
  }
  return env;
}

export function mcpConfigForClaude(): string {
  return JSON.stringify({
    mcpServers: {
      meko: {
        type: "http",
        url: MEKO_URL,
        headers: { Authorization: `Bearer \${${KEY_ENV}}`, "User-Agent": USER_AGENT },
      },
    },
  });
}

export function buildCodexCommand(options: BuildOptions): AgentCommand {
  const args = [
    "exec",
    "--json",
    "-m",
    options.model ?? DEFAULT_CODEX_MODEL,
    "--skip-git-repo-check",
    "-s",
    "workspace-write",
    "-C",
    options.workDir,
    "--ephemeral",
    "--ignore-user-config",
    "-c",
    'approval_policy="never"',
  ];
  if (options.condition === "meko") {
    args.push(
      "-c",
      `mcp_servers.meko.url="${MEKO_URL}"`,
      "-c",
      `mcp_servers.meko.bearer_token_env_var="${KEY_ENV}"`,
      "-c",
      `mcp_servers.meko.http_headers={"User-Agent"="${USER_AGENT}"}`,
      // codex exec cannot ask anyone, and without this every Meko tool call is refused as "needs approval".
      "-c",
      'mcp_servers.meko.default_tools_approval_mode="approve"',
    );
  }
  args.push(...(options.extraArgs ?? []), "-");
  return {
    agent: "codex",
    args,
    stdin: options.prompt,
    cwd: options.workDir,
    env: childEnv(options.env, options.condition, options.extraEnv),
    files: {},
  };
}

export function buildClaudeCommand(options: BuildOptions): AgentCommand {
  const mcpPath = join(options.runDir, "mcp.json");
  const tools = ["Bash", "Edit", "Write", "Read", "Glob", "Grep"];
  if (options.condition === "meko") tools.push("mcp__meko");
  const args = [
    "-p",
    options.prompt,
    "--output-format",
    options.claudeFormat ?? "stream-json",
    ...((options.claudeFormat ?? "stream-json") === "stream-json" ? ["--verbose"] : []),
    "--permission-mode",
    "acceptEdits",
    "--allowedTools",
    tools.join(","),
    "--mcp-config",
    mcpPath,
    "--strict-mcp-config",
    "--setting-sources",
    "project,local",
    "--no-session-persistence",
  ];
  if (options.model) args.push("--model", options.model);
  args.push(...(options.extraArgs ?? []));
  return {
    agent: "claude",
    args,
    stdin: undefined,
    cwd: options.workDir,
    // Keep the owner's user-level CLAUDE.md out of both conditions; the meko condition gets its instructions from the hook.
    env: childEnv(options.env, options.condition, { CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1", ...options.extraEnv }),
    files: { [mcpPath]: options.condition === "meko" ? mcpConfigForClaude() : JSON.stringify({ mcpServers: {} }) },
  };
}

export function buildCommand(options: BuildOptions): AgentCommand {
  return options.agent === "codex" ? buildCodexCommand(options) : buildClaudeCommand(options);
}

function quote(arg: string): string {
  if (/^[\w@%+=:,./\\-]+$/.test(arg)) return arg;
  if (!arg.includes("'")) return `'${arg}'`;
  return `"${arg.replace(/(["\\$`])/g, "\\$1")}"`;
}

/** One-line rendering for logs and --dry-run. The key is never part of any argument, only its variable name. */
export function displayCommand(command: AgentCommand): string {
  return `${command.agent} ${command.args.map(quote).join(" ")}`;
}

export interface ResolvedBin {
  command: string;
  prefixArgs: string[];
  shell: boolean;
}

function findOnPath(names: string[], env: NodeJS.ProcessEnv): string | undefined {
  const path = env.PATH ?? env.Path ?? "";
  for (const dir of path.split(delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

/**
 * npm installs agent CLIs on Windows as .cmd shims, which Node refuses to spawn without a shell and which
 * mangle quoting with one. Read the shim, find the real .js or .exe it launches, and run that directly.
 */
export function resolveBin(agent: AgentName, env: NodeJS.ProcessEnv = process.env, platform = process.platform): ResolvedBin {
  const override = env[`BATON_${agent.toUpperCase()}_BIN`];
  if (override) return { command: override, prefixArgs: [], shell: false };
  if (platform !== "win32") return { command: agent, prefixArgs: [], shell: false };

  const exe = findOnPath([`${agent}.exe`], env);
  if (exe) return { command: exe, prefixArgs: [], shell: false };
  const shim = findOnPath([`${agent}.cmd`], env);
  if (shim) {
    const text = readFileSync(shim, "utf8");
    // The shim also mentions node.exe (to pick the interpreter); the agent itself is the other path.
    const targets = [...text.matchAll(/%dp0%\\([^"\s]+\.(?:js|exe))/gi)]
      .map((match) => resolve(dirname(shim), match[1] ?? ""))
      .filter((target) => !/[\\/]node\.exe$/i.test(target) && existsSync(target));
    const target = targets.at(-1);
    if (target) {
      return target.toLowerCase().endsWith(".js")
        ? { command: process.execPath, prefixArgs: [target], shell: false }
        : { command: target, prefixArgs: [], shell: false };
    }
  }
  return { command: agent, prefixArgs: [], shell: true };
}
