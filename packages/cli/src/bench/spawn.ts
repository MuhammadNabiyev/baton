import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { redact } from "../errors.js";
import { KEY_ENV } from "../meko/client.js";
import { resolveBin, type AgentCommand } from "./agents.js";

export interface AgentOutcome {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  wallMs: number;
}

export type SpawnAgentFn = (command: AgentCommand, timeoutMs: number) => Promise<AgentOutcome>;

const MAX_CAPTURE = 64 * 1024 * 1024;

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  } else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

/** Run an agent CLI to completion. Output is captured, never echoed, and scrubbed of the Meko key. */
export const spawnAgent: SpawnAgentFn = (command, timeoutMs) =>
  new Promise((resolve) => {
    for (const [path, content] of Object.entries(command.files)) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    const started = Date.now();
    const bin = resolveBin(command.agent, command.env);
    const child = spawn(bin.command, [...bin.prefixArgs, ...command.args], {
      cwd: command.cwd,
      env: command.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: bin.shell,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const finish = (exitCode: number | null, extra = "") => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const key = command.env[KEY_ENV];
      resolve({
        exitCode,
        stdout: redact(stdout, key),
        stderr: redact(stderr + extra, key),
        timedOut,
        wallMs: Date.now() - started,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_CAPTURE) stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_CAPTURE) stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => finish(null, `spawn error: ${error.message}`));
    child.on("close", (code) => finish(code));
    child.stdin.on("error", () => undefined);
    child.stdin.end(command.stdin ?? "");
  });
