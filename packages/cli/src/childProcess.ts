import { spawn } from "node:child_process";
import { basename, extname } from "node:path";
import { resolveBin } from "./bench/agents.js";

export interface ChildSpec {
  command: string;
  args: string[];
  /** When set, the child's stdin is a pipe that receives this text; otherwise stdin is inherited. */
  stdin?: string;
  env: NodeJS.ProcessEnv;
  cwd: string;
}

export type RunChildFn = (spec: ChildSpec) => Promise<number>;

/** Run a command with stdout and stderr passed straight through, and resolve with its exit code. */
export const runChild: RunChildFn = (spec) =>
  new Promise((resolve) => {
    const name = basename(spec.command, extname(spec.command)).toLowerCase();
    const bin = name === "codex" || name === "claude" ? resolveBin(name, spec.env) : { command: spec.command, prefixArgs: [], shell: false };
    const child = spawn(bin.command, [...bin.prefixArgs, ...spec.args], {
      cwd: spec.cwd,
      env: spec.env,
      stdio: [spec.stdin === undefined ? "inherit" : "pipe", "inherit", "inherit"],
      shell: bin.shell,
      windowsHide: true,
    });
    child.on("error", (error) => {
      process.stderr.write(`baton: could not start ${spec.command}: ${error.message}\n`);
      resolve(127);
    });
    child.on("close", (code) => resolve(code ?? 1));
    if (spec.stdin !== undefined) {
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(spec.stdin);
    }
  });
