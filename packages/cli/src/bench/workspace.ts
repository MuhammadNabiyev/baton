import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import type { Task } from "./tasks.js";

export interface WorkspaceOptions {
  fixtureDir: string;
  destDir: string;
  nodeModulesDir: string;
  /** Extra files (relative path to content) written before the baseline commit. */
  extraFiles?: Record<string, string>;
}

function skipped(rel: string): boolean {
  const parts = rel.split(sep);
  return parts[0] === "node_modules" || parts[0] === ".git" || rel === join("data", "catalog.json");
}

/** Copy the fixture without installs or seeded data, link the shared node_modules, and commit a baseline. */
export function createWorkspace(options: WorkspaceOptions): void {
  const { fixtureDir, destDir } = options;
  mkdirSync(destDir, { recursive: true });
  cpSync(fixtureDir, destDir, {
    recursive: true,
    filter: (source) => {
      const rel = relative(fixtureDir, source);
      return rel === "" || !skipped(rel);
    },
  });
  for (const [rel, content] of Object.entries(options.extraFiles ?? {})) {
    const target = join(destDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  symlinkSync(options.nodeModulesDir, join(destDir, "node_modules"), "junction");

  const git = (...args: string[]) => execFileSync("git", args, { cwd: destDir, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("-c", "user.name=baton-bench", "-c", "user.email=bench@baton.invalid", "commit", "-q", "-m", "baseline");
}

export function removeWorkspace(dir: string): void {
  // A junction must be unlinked first so rmSync never walks into the shared node_modules.
  const link = join(dir, "node_modules");
  if (existsSync(link)) unlinkSync(link);
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

export function applyOverlay(workDir: string, overlayDir: string): void {
  cpSync(overlayDir, workDir, { recursive: true });
}

export function installHidden(workDir: string, task: Task): void {
  const target = join(workDir, "tests", "hidden");
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const file of task.hiddenFiles) {
    cpSync(file, join(target, file.split(/[\\/]/).pop() ?? "hidden.test.ts"));
  }
}

/** Put back the checks an agent could have weakened. The generator and seed scripts are left as the agent wrote them. */
export function restoreHarness(workDir: string, fixtureDir: string): void {
  for (const rel of [join("scripts", "policy.mjs"), "vitest.config.ts"]) {
    cpSync(join(fixtureDir, rel), join(workDir, rel));
  }
}

export interface Grade {
  hiddenPass: boolean;
  suitePass: boolean;
  policyPass: boolean;
  pass: boolean;
  /** Hidden check id to whether it passed. A hidden file that fails to load fails every check. */
  checks: Record<string, boolean>;
  failedChecks: string[];
  /** Tail of the failing output, empty when everything passed. */
  failure: string;
}

interface NodeRun {
  status: number | null;
  output: string;
}

/** Run node with args to completion. Async on purpose: a blocking spawn starves the caller's event loop for the whole run. */
export function runNode(args: string[], cwd: string, timeoutMs = 180_000): Promise<NodeRun> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let settled = false;
    const finish = (status: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, output });
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(null);
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString("utf8")));
    child.on("error", (error) => {
      output += String(error);
      finish(null);
    });
    child.on("close", (code) => finish(code));
  });
}

function tail(text: string, max = 1200): string {
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/\u001b\[[0-9;]*m/g, "").trim();
  return clean.length > max ? clean.slice(-max) : clean;
}

interface VitestJson {
  testResults?: Array<{ name?: string; status?: string; assertionResults?: Array<{ title?: string; status?: string }> }>;
}

function checkResults(report: VitestJson, expected: string[]): Record<string, boolean> {
  const seen = new Map<string, boolean>();
  for (const file of report.testResults ?? []) {
    if (!(file.name ?? "").split("\\").join("/").includes("/tests/hidden/")) continue;
    for (const assertion of file.assertionResults ?? []) {
      const id = /^\[([A-Za-z0-9_.-]+)\]/.exec(assertion.title ?? "")?.[1];
      if (id) seen.set(id, assertion.status === "passed");
    }
  }
  return Object.fromEntries(expected.map((id) => [id, seen.get(id) === true]));
}

/** Regenerate, seed, run the whole suite once, then the policy check. Hidden tests are the files under tests/hidden. */
export async function gradeWorkspace(workDir: string, expectedChecks: string[] = []): Promise<Grade> {
  const failures: string[] = [];
  let hiddenPass = false;
  let suitePass = false;
  let checks: Record<string, boolean> = Object.fromEntries(expectedChecks.map((id) => [id, false]));

  const gen = await runNode(["scripts/gen.mjs"], workDir);
  const seed = gen.status === 0 ? await runNode(["scripts/seed.mjs"], workDir) : gen;
  if (gen.status !== 0 || seed.status !== 0) {
    failures.push(`gen/seed failed: ${tail(seed.output)}`);
  } else {
    const require = createRequire(join(workDir, "package.json"));
    const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
    const reportFile = join(workDir, ".vitest-report.json");
    const run = await runNode([vitest, "run", "--reporter=json", `--outputFile=${reportFile}`], workDir);
    try {
      const report = JSON.parse(readFileSync(reportFile, "utf8")) as VitestJson;
      const files = report.testResults ?? [];
      const isHidden = (name: string | undefined) => (name ?? "").split("\\").join("/").includes("/tests/hidden/");
      const hidden = files.filter((file) => isHidden(file.name));
      const rest = files.filter((file) => !isHidden(file.name));
      checks = checkResults(report, expectedChecks);
      hiddenPass = hidden.length > 0 && hidden.every((file) => file.status === "passed");
      suitePass = rest.length > 0 && rest.every((file) => file.status === "passed");
      if (!hiddenPass || !suitePass) {
        const bad = files.filter((file) => file.status !== "passed").map((file) => relative(workDir, file.name ?? ""));
        failures.push(`vitest failing files: ${bad.join(", ") || "none ran"}\n${tail(run.output)}`);
      }
    } catch {
      failures.push(`vitest produced no report: ${tail(run.output)}`);
    }
    rmSync(reportFile, { force: true });
  }

  const policy = await runNode(["scripts/policy.mjs"], workDir);
  const policyPass = policy.status === 0;
  if (!policyPass) failures.push(tail(policy.output));

  return {
    hiddenPass,
    suitePass,
    policyPass,
    pass: hiddenPass && suitePass && policyPass,
    checks,
    failedChecks: Object.entries(checks).filter(([, ok]) => !ok).map(([id]) => id),
    failure: failures.join("\n---\n"),
  };
}
