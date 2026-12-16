import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { locateRepo } from "../src/bench/paths.js";
import { reviewComments, reviewMemoryText } from "../src/bench/review.js";
import { extractCheckIds, listTaskIds, loadReview, loadTask } from "../src/bench/tasks.js";
import { tempDir } from "./helpers.js";

const repo = locateRepo(undefined, import.meta.dirname);

describe("tasks", () => {
  it("loads every task with its checks and reviewer comments", () => {
    expect(listTaskIds(repo)).toEqual(["T1", "T2", "T3"]);
    for (const id of listTaskIds(repo)) {
      const task = loadTask(repo, id);
      expect(task.checkIds.length).toBeGreaterThanOrEqual(6);
      expect(new Set(task.checkIds).size).toBe(task.checkIds.length);
      expect(task.checkIds.every((check) => check.startsWith(`${id}.`))).toBe(true);
      expect(Object.keys(task.review).length).toBeGreaterThanOrEqual(2);
      expect(Object.keys(task.review).every((check) => task.checkIds.includes(check))).toBe(true);
      expect(task.title.endsWith(".")).toBe(true);
      expect(task.prompt.length).toBeLessThan(500);
    }
  });

  it("the prompts do not give the conventions away", () => {
    const prompts = listTaskIds(repo).map((id) => loadTask(repo, id).prompt.toLowerCase());
    for (const text of prompts) {
      expect(text).not.toMatch(/validationerror|conflicterror|supported_languages|lowercase|case-insensitiv|sorted|daysoverdue|trim/);
    }
  });

  it("extractCheckIds reads ids from test titles only", () => {
    const source = `it("[T9.one] a", () => {});\n  test('[T9.two-b] b', () => {});\nit("no id", () => {});\n// it("[T9.commented]"`;
    expect(extractCheckIds(source)).toEqual(["T9.one", "T9.two-b"]);
  });

  it("loadReview rejects anything but an object of non-empty strings", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "a.json"), JSON.stringify(["x"]));
    writeFileSync(join(dir, "b.json"), JSON.stringify({ "T1.x": "" }));
    writeFileSync(join(dir, "c.json"), JSON.stringify({ "T1.x": " comment " }));
    expect(() => loadReview(join(dir, "a.json"))).toThrow(/JSON object/);
    expect(() => loadReview(join(dir, "b.json"))).toThrow(/non-empty/);
    expect(loadReview(join(dir, "c.json"))).toEqual({ "T1.x": "comment" });
    expect(loadReview(join(dir, "missing.json"))).toEqual({});
  });
});

describe("the simulated reviewer", () => {
  const task = loadTask(repo, "T1");

  it("comments only on failed checks that have a comment", () => {
    const comments = reviewComments(task, ["T1.lists-language", "T1.lowercase", "T1.supported-languages"]);
    expect(comments.map((comment) => comment.check)).toEqual(["T1.lowercase", "T1.supported-languages"]);
    expect(reviewComments(task, [])).toEqual([]);
  });

  it("writes self-contained memory text anchored to the ticket", () => {
    const [comment] = reviewComments(task, ["T1.lowercase"]);
    const text = reviewMemoryText(task, comment!);
    expect(text.startsWith("[review] Code review of \"Books need a language.\" (T1): ")).toBe(true);
    expect(text).toContain("stored lowercase");
  });
});
