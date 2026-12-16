import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildClaudeCommand, buildCodexCommand, displayCommand, resolveBin } from "../src/bench/agents.js";
import { planRuns } from "../src/bench/runner.js";
import type { Task } from "../src/bench/tasks.js";
import { tempDir } from "./helpers.js";

const base = { prompt: "Add a thing.", workDir: "/tmp/run/ws", runDir: "/tmp/run", env: { MEKO_API_KEY: "mko_tkn_x", PATH: "/bin" } };

describe("codex command", () => {
  it("builds the baseline command with the prompt on stdin", () => {
    const command = buildCodexCommand({ ...base, agent: "codex", condition: "baseline" });
    expect(command.args.slice(0, 2)).toEqual(["exec", "--json"]);
    expect(command.args).toContain("--skip-git-repo-check");
    expect(command.args[command.args.indexOf("-m") + 1]).toBe("gpt-6.1-sol");
    expect(command.args[command.args.indexOf("-s") + 1]).toBe("workspace-write");
    expect(command.args[command.args.indexOf("-C") + 1]).toBe("/tmp/run/ws");
    expect(command.args.at(-1)).toBe("-");
    expect(command.stdin).toBe("Add a thing.");
    expect(displayCommand(command)).not.toContain("mcp_servers");
    expect(command.env.MEKO_API_KEY).toBeUndefined();
  });

  it("adds the Meko MCP server through -c flags that name the key variable only", () => {
    const command = buildCodexCommand({ ...base, agent: "codex", condition: "meko", model: "gpt-x" });
    const shown = displayCommand(command);
    expect(shown).toContain(`'mcp_servers.meko.url="https://mcp.mekodata.ai/mcp"'`);
    expect(shown).toContain(`bearer_token_env_var="MEKO_API_KEY"`);
    expect(shown).toContain("User-Agent");
    expect(shown).not.toContain("mko_tkn_x");
    expect(command.args[command.args.indexOf("-m") + 1]).toBe("gpt-x");
    expect(command.env.MEKO_API_KEY).toBe("mko_tkn_x");
  });
});

describe("claude command", () => {
  it("runs headless with a strict MCP config and no Meko in the baseline", () => {
    const command = buildClaudeCommand({ ...base, agent: "claude", condition: "baseline" });
    expect(command.args.slice(0, 2)).toEqual(["-p", "Add a thing."]);
    expect(command.args).toContain("--strict-mcp-config");
    expect(command.args[command.args.indexOf("--output-format") + 1]).toBe("stream-json");
    expect(command.args).toContain("--verbose");
    expect(command.args[command.args.indexOf("--allowedTools") + 1]).not.toContain("meko");
    const [path, content] = Object.entries(command.files)[0] ?? [];
    expect(path).toMatch(/mcp\.json$/);
    expect(JSON.parse(content ?? "{}")).toEqual({ mcpServers: {} });
    expect(command.env.MEKO_API_KEY).toBeUndefined();
  });

  it("the meko condition writes an MCP config that expands the key from the environment", () => {
    const command = buildClaudeCommand({ ...base, agent: "claude", condition: "meko", model: "sonnet" });
    const content = Object.values(command.files)[0] ?? "";
    expect(content).toContain("${MEKO_API_KEY}");
    expect(content).not.toContain("mko_tkn_x");
    expect(JSON.parse(content).mcpServers.meko.url).toBe("https://mcp.mekodata.ai/mcp");
    expect(command.args[command.args.indexOf("--allowedTools") + 1]).toContain("mcp__meko");
    expect(command.args[command.args.indexOf("--model") + 1]).toBe("sonnet");
    expect(command.env.MEKO_API_KEY).toBe("mko_tkn_x");
  });

  it("passes extra environment, such as the recall log path", () => {
    const command = buildClaudeCommand({ ...base, agent: "claude", condition: "meko", extraEnv: { BATON_HOOK_LOG: "/tmp/run/recall.jsonl" } });
    expect(command.env.BATON_HOOK_LOG).toBe("/tmp/run/recall.jsonl");
  });

  it("supports the plain json format and extra args", () => {
    const command = buildClaudeCommand({ ...base, agent: "claude", condition: "baseline", claudeFormat: "json", extraArgs: ["--max-turns", "30"] });
    expect(command.args).not.toContain("--verbose");
    expect(command.args.slice(-2)).toEqual(["--max-turns", "30"]);
  });
});

describe("resolveBin", () => {
  it("honours an override and plain names off Windows", () => {
    expect(resolveBin("codex", { BATON_CODEX_BIN: "/opt/codex" }, "linux")).toEqual({ command: "/opt/codex", prefixArgs: [], shell: false });
    expect(resolveBin("claude", {}, "linux")).toEqual({ command: "claude", prefixArgs: [], shell: false });
  });

  it("reads an npm .cmd shim on Windows and runs the real entry point directly", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "node_modules", "@openai", "codex", "bin"), { recursive: true });
    writeFileSync(join(dir, "node_modules", "@openai", "codex", "bin", "codex.js"), "");
    writeFileSync(
      join(dir, "codex.cmd"),
      [
        "@ECHO off",
        'IF EXIST "%dp0%\\node.exe" (',
        '  SET "_prog=%dp0%\\node.exe"',
        ")",
        'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*',
      ].join("\r\n"),
    );
    const resolved = resolveBin("codex", { PATH: dir }, "win32");
    expect(resolved.shell).toBe(false);
    expect(resolved.command).toBe(process.execPath);
    expect(resolved.prefixArgs[0]).toBe(join(dir, "node_modules", "@openai", "codex", "bin", "codex.js"));
  });

  it("falls back to a shell when the shim cannot be understood", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "codex.cmd"), "@echo hello");
    expect(resolveBin("codex", { PATH: dir }, "win32")).toEqual({ command: "codex", prefixArgs: [], shell: true });
  });
});

function task(id: string): Task {
  return { id, prompt: id, title: id, hiddenFiles: [], checkIds: [], review: {}, solutionDir: "", naiveDir: "" };
}

describe("planRuns", () => {
  it("goes round by round over the tasks", () => {
    const plan = planRuns([task("T1"), task("T2")], 2, "codex");
    expect(plan.map((item) => `${item.task.id}#${item.run}`)).toEqual(["T1#1", "T2#1", "T1#2", "T2#2"]);
  });

  it("alternates agents, also for the same task across rounds", () => {
    for (const taskCount of [1, 2, 3]) {
      const tasks = ["T1", "T2", "T3"].slice(0, taskCount).map(task);
      const plan = planRuns(tasks, 4, "alternate");
      for (const id of tasks.map((entry) => entry.id)) {
        const agents = plan.filter((item) => item.task.id === id).map((item) => item.agent);
        expect(new Set(agents)).toEqual(new Set(["claude", "codex"]));
        agents.forEach((agent, index) => {
          if (index > 0) expect(agent).not.toBe(agents[index - 1]);
        });
      }
    }
  });
});
