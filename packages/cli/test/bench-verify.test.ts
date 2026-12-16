import { describe, expect, it } from "vitest";
import { locateRepo } from "../src/bench/paths.js";
import { renderVerify, verifyBench } from "../src/bench/verify.js";

describe("fixture and reference solutions", () => {
  it("every trap works, every task fails without its solution and passes with it", async () => {
    const report = await verifyBench(locateRepo(undefined, import.meta.dirname));
    expect(renderVerify(report)).toContain("verify: all checks passed");
    expect(report.fixture).toHaveLength(4);
    expect(report.tasks.map((task) => task.task)).toEqual(["T1", "T2", "T3"]);
    for (const task of report.tasks) {
      expect(task.withSolution.failedChecks).toEqual([]);
      expect(task.naive.suitePass && task.naive.policyPass).toBe(true);
      expect(task.naiveSpecFailures).toEqual([]);
      expect(task.reviewCommentCount).toBe(task.naiveConventionFailures.length);
      expect(task.reviewCommentCount).toBeGreaterThanOrEqual(2);
    }
  }, 180_000);
});
