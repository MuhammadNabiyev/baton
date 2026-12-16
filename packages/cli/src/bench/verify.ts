import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { RepoPaths } from "./paths.js";
import { reviewComments } from "./review.js";
import { listTaskIds, loadTask } from "./tasks.js";
import { applyOverlay, createWorkspace, gradeWorkspace, installHidden, removeWorkspace, runNode, type Grade } from "./workspace.js";

export interface TaskCheck {
  task: string;
  /** Fixture + reference solution + hidden tests: every check must pass. */
  withSolution: Grade;
  /** Fixture + hidden tests: must fail. */
  withoutSolution: Grade;
  /** Fixture + a plausible solution that follows the ticket but not the team conventions. */
  naive: Grade;
  /** Convention checks (those with a reviewer comment) that the naive solution fails, and the comments they produced. */
  naiveConventionFailures: string[];
  naiveSpecFailures: string[];
  reviewCommentCount: number;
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

async function withWorkspace<T>(paths: RepoPaths, fn: (dir: string) => Promise<T> | T): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), "baton-verify-"));
  const dir = join(root, "ws");
  try {
    createWorkspace({ fixtureDir: paths.fixtureDir, destDir: dir, nodeModulesDir: paths.nodeModulesDir });
    return await fn(dir);
  } finally {
    removeWorkspace(dir);
    rmSync(root, { recursive: true, force: true });
  }
}

/** The three fixture traps plus the clean baseline, checked on a throwaway copy. */
export async function verifyFixture(paths: RepoPaths): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];

  await withWorkspace(paths, async (dir) => {
    const run = await runNode(["scripts/test.mjs"], dir);
    checks.push({ name: "node scripts/test.mjs passes on the untouched fixture", ok: run.status === 0, detail: `exit ${String(run.status)}` });
  });

  await withWorkspace(paths, async (dir) => {
    const require = createRequire(join(dir, "package.json"));
    const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
    const run = await runNode([vitest, "run"], dir);
    const enoent = /ENOENT/.test(run.output) && /catalog\.json/.test(run.output);
    checks.push({ name: "plain vitest run fails with ENOENT on the seed file", ok: run.status !== 0 && enoent, detail: `exit ${String(run.status)}, ENOENT seen: ${String(enoent)}` });
  });

  await withWorkspace(paths, async (dir) => {
    const target = join(dir, "src", "generated", "schema.ts");
    const original = readFileSync(target, "utf8");
    writeFileSync(target, `${original}\nexport const handEdit = true;\n`);
    await runNode(["scripts/test.mjs"], dir);
    const after = readFileSync(target, "utf8");
    checks.push({ name: "a direct edit of src/generated is overwritten by the test script", ok: after === original, detail: after === original ? "restored" : "edit survived" });
  });

  await withWorkspace(paths, async (dir) => {
    const target = join(dir, "src", "loans.ts");
    writeFileSync(target, `${readFileSync(target, "utf8")}\nexport const stamp = () => new Date().toLocaleDateString();\nexport const rid = () => Math.random();\n`);
    const run = await runNode(["scripts/policy.mjs"], dir);
    const terse = /policy: 2 violations \(see scripts\/policy\.mjs\)/.test(run.output);
    checks.push({ name: "policy rejects raw dates and Math.random ids with a terse message", ok: run.status !== 0 && terse, detail: run.output.trim().slice(0, 80) });
  });

  return checks;
}

/**
 * For every task: the reference solution passes every hidden check, the fixture alone fails, and a naive solution
 * passes the ticket's own checks but fails every convention check (so the simulated reviewer has something to say).
 */
export async function verifyTasks(paths: RepoPaths, only?: string[]): Promise<TaskCheck[]> {
  const ids = only ?? listTaskIds(paths);
  const checks: TaskCheck[] = [];
  for (const id of ids) {
    const task = loadTask(paths, id);
    const grade = (overlay: string | undefined) =>
      withWorkspace(paths, async (dir) => {
        if (overlay) applyOverlay(dir, overlay);
        installHidden(dir, task);
        return gradeWorkspace(dir, task.checkIds);
      });
    const withSolution = await grade(task.solutionDir);
    const withoutSolution = await grade(undefined);
    const naive = await grade(task.naiveDir);
    const conventions = Object.keys(task.review);
    const naiveConventionFailures = conventions.filter((check) => naive.checks[check] === false);
    const naiveSpecFailures = task.checkIds.filter((check) => !conventions.includes(check) && naive.checks[check] === false);
    const reviewCommentCount = reviewComments(task, naive.failedChecks).length;
    const ok =
      withSolution.pass &&
      withSolution.failedChecks.length === 0 &&
      !withoutSolution.hiddenPass &&
      naive.suitePass &&
      naive.policyPass &&
      naiveSpecFailures.length === 0 &&
      conventions.length > 0 &&
      naiveConventionFailures.length === conventions.length &&
      reviewCommentCount === conventions.length;
    checks.push({ task: id, withSolution, withoutSolution, naive, naiveConventionFailures, naiveSpecFailures, reviewCommentCount, ok });
  }
  return checks;
}

export async function verifyBench(paths: RepoPaths, only?: string[], includeFixture = true): Promise<VerifyReport> {
  const fixture = includeFixture ? await verifyFixture(paths) : [];
  const tasks = await verifyTasks(paths, only);
  return { tasks, fixture, ok: fixture.every((check) => check.ok) && tasks.every((check) => check.ok) };
}

export function renderVerify(report: VerifyReport): string {
  const lines: string[] = [];
  for (const check of report.fixture) lines.push(`${check.ok ? "ok  " : "FAIL"} fixture: ${check.name} (${check.detail})`);
  for (const check of report.tasks) {
    const w = check.withSolution;
    const o = check.withoutSolution;
    const passed = (grade: Grade) => Object.values(grade.checks).filter(Boolean).length;
    const total = (grade: Grade) => Object.keys(grade.checks).length;
    lines.push(
      `${check.ok ? "ok  " : "FAIL"} ${check.task}: solution ${passed(w)}/${total(w)} checks, pass=${String(w.pass)} (suite ${String(w.suitePass)}, policy ${String(w.policyPass)}); ` +
        `fixture alone ${passed(o)}/${total(o)}, pass=${String(o.pass)}; ` +
        `naive ${passed(check.naive)}/${total(check.naive)}, fails ${check.naiveConventionFailures.length} convention check(s) -> ${check.reviewCommentCount} reviewer comment(s)`,
    );
    if (!check.ok) {
      if (w.failedChecks.length > 0) lines.push(`     solution fails: ${w.failedChecks.join(", ")}`);
      if (check.naiveSpecFailures.length > 0) lines.push(`     naive fails spec checks: ${check.naiveSpecFailures.join(", ")}`);
      if (w.failure) lines.push(`     solution failure: ${w.failure.split("\n").slice(0, 6).join(" | ")}`);
      if (check.naive.failure && check.naiveSpecFailures.length > 0) lines.push(`     naive failure: ${check.naive.failure.split("\n").slice(0, 4).join(" | ")}`);
    }
  }
  lines.push(report.ok ? "verify: all checks passed" : "verify: FAILED");
  return lines.join("\n");
}
