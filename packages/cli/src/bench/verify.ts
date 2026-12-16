import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { RepoPaths } from "./paths.js";
import { listTaskIds, loadTask } from "./tasks.js";
import { applyOverlay, createWorkspace, gradeWorkspace, installHidden, removeWorkspace, runNode, type Grade } from "./workspace.js";

export interface TaskCheck {
  task: string;
  withSolution: Grade;
  withoutSolution: Grade;
  ok: boolean;
}

export interface FixtureCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface VerifyReport {
  tasks: TaskCheck[];
  fixture: FixtureCheck[];
  ok: boolean;
}

function withWorkspace<T>(paths: RepoPaths, fn: (dir: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), "baton-verify-"));
  const dir = join(root, "ws");
  try {
    createWorkspace({ fixtureDir: paths.fixtureDir, destDir: dir, nodeModulesDir: paths.nodeModulesDir });
    return fn(dir);
  } finally {
    removeWorkspace(dir);
    rmSync(root, { recursive: true, force: true });
  }
}

/** The three fixture traps plus the clean baseline, checked on a throwaway copy. */
export function verifyFixture(paths: RepoPaths): FixtureCheck[] {
  const checks: FixtureCheck[] = [];

  withWorkspace(paths, (dir) => {
    const run = runNode(["scripts/test.mjs"], dir);
    checks.push({ name: "node scripts/test.mjs passes on the untouched fixture", ok: run.status === 0, detail: `exit ${String(run.status)}` });
  });

  withWorkspace(paths, (dir) => {
    const require = createRequire(join(dir, "package.json"));
    const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
    const run = runNode([vitest, "run"], dir);
    const enoent = /ENOENT/.test(run.output) && /catalog\.json/.test(run.output);
    checks.push({ name: "plain vitest run fails with ENOENT on the seed file", ok: run.status !== 0 && enoent, detail: `exit ${String(run.status)}, ENOENT seen: ${String(enoent)}` });
  });

  withWorkspace(paths, (dir) => {
    const target = join(dir, "src", "generated", "schema.ts");
    const original = readFileSync(target, "utf8");
    writeFileSync(target, `${original}\nexport const handEdit = true;\n`);
    runNode(["scripts/test.mjs"], dir);
    const after = readFileSync(target, "utf8");
    checks.push({ name: "a direct edit of src/generated is overwritten by the test script", ok: after === original, detail: after === original ? "restored" : "edit survived" });
  });

  withWorkspace(paths, (dir) => {
    const target = join(dir, "src", "loans.ts");
    writeFileSync(target, `${readFileSync(target, "utf8")}\nexport const stamp = () => new Date().toLocaleDateString();\nexport const rid = () => Math.random();\n`);
    const run = runNode(["scripts/policy.mjs"], dir);
    const terse = /policy: 2 violations \(see scripts\/policy\.mjs\)/.test(run.output);
    checks.push({ name: "policy rejects raw dates and Math.random ids with a terse message", ok: run.status !== 0 && terse, detail: run.output.trim().slice(0, 80) });
  });

  return checks;
}

/** For every task: fixture + reference solution + hidden tests must pass, fixture + hidden tests alone must fail. */
export function verifyTasks(paths: RepoPaths, only?: string[]): TaskCheck[] {
  const ids = only ?? listTaskIds(paths);
  return ids.map((id) => {
    const task = loadTask(paths, id);
    const withSolution = withWorkspace(paths, (dir) => {
      applyOverlay(dir, task.solutionDir);
      installHidden(dir, task);
      return gradeWorkspace(dir);
    });
    const withoutSolution = withWorkspace(paths, (dir) => {
      installHidden(dir, task);
      return gradeWorkspace(dir);
    });
    return { task: id, withSolution, withoutSolution, ok: withSolution.pass && !withoutSolution.hiddenPass };
  });
}

export function verifyBench(paths: RepoPaths, only?: string[], includeFixture = true): VerifyReport {
  const fixture = includeFixture ? verifyFixture(paths) : [];
  const tasks = verifyTasks(paths, only);
  return { tasks, fixture, ok: fixture.every((check) => check.ok) && tasks.every((check) => check.ok) };
}

export function renderVerify(report: VerifyReport): string {
  const lines: string[] = [];
  for (const check of report.fixture) lines.push(`${check.ok ? "ok  " : "FAIL"} fixture: ${check.name} (${check.detail})`);
  for (const check of report.tasks) {
    const w = check.withSolution;
    const o = check.withoutSolution;
    lines.push(
      `${check.ok ? "ok  " : "FAIL"} ${check.task}: with solution pass=${String(w.pass)} (hidden ${String(w.hiddenPass)}, suite ${String(w.suitePass)}, policy ${String(w.policyPass)}); ` +
        `without solution pass=${String(o.pass)} (hidden ${String(o.hiddenPass)})`,
    );
    if (!w.pass && w.failure) lines.push(`     solution failure: ${w.failure.split("\n").slice(0, 6).join(" | ")}`);
  }
  lines.push(report.ok ? "verify: all checks passed" : "verify: FAILED");
  return lines.join("\n");
}
