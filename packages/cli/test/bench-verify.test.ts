import { describe, expect, it } from "vitest";
import { locateRepo } from "../src/bench/paths.js";
import { renderVerify, verifyBench } from "../src/bench/verify.js";

describe("fixture and reference solutions", () => {
  it("every trap works, every task fails without its solution and passes with it", () => {
    const report = verifyBench(locateRepo(undefined, import.meta.dirname));
    expect(renderVerify(report)).toContain("verify: all checks passed");
    expect(report.fixture).toHaveLength(4);
    expect(report.tasks.map((task) => task.task)).toEqual(["T1", "T2", "T3"]);
  }, 180_000);
});
