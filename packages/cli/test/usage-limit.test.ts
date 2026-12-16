import { describe, expect, it } from "vitest";
import { planRuns, usageLimit } from "../src/bench/runner.js";

describe("usageLimit", () => {
  const now = new Date(2026, 11, 17, 2, 20, 0);

  it("finds Claude's 5-hour limit and waits until a few minutes after the reset", () => {
    const stdout = '{"type":"result","is_error":true,"result":"You\'ve hit your 5-hour limit \\u00b7 resets 2:40am (Asia/Baku)"}';
    const limit = usageLimit({ stdout, stderr: "" }, now);
    expect(limit?.message).toContain("hit your 5-hour limit");
    expect(limit?.waitMs).toBe(23 * 60_000);
  });

  it("rolls a reset time that already passed over to the next day, capped at six hours", () => {
    const limit = usageLimit({ stdout: "", stderr: "You've hit your usage limit, resets 1am" }, now);
    expect(limit?.waitMs).toBe(6 * 60 * 60_000);
  });

  it("falls back to 30 minutes without a reset time and ignores normal output", () => {
    expect(usageLimit({ stdout: "", stderr: "Rate limit reached for requests" }, now)?.waitMs).toBe(30 * 60_000);
    expect(usageLimit({ stdout: '{"type":"result","result":"Done, tests pass."}', stderr: "" }, now)).toBeNull();
  });
});

describe("planRuns with firstRun", () => {
  it("numbers runs from the given start", () => {
    const tasks = [{ id: "T1" }, { id: "T2" }] as never[];
    expect(planRuns(tasks, 2, "claude", 6).map((item) => `${(item.task as { id: string }).id}-${item.run}`)).toEqual(["T1-6", "T2-6", "T1-7", "T2-7"]);
  });
});
