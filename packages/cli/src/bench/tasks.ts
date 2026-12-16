import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CliError } from "../errors.js";
import type { RepoPaths } from "./paths.js";

export interface Task {
  id: string;
  prompt: string;
  /** First sentence of the ticket, used to anchor review notes in memory. */
  title: string;
  hiddenFiles: string[];
  /** Every check id found in the hidden tests, in file order. Titles look like "[T1.lowercase] ...". */
  checkIds: string[];
  /** Reviewer comment per check id. Only convention checks have one; the others are plain spec checks. */
  review: Record<string, string>;
  solutionDir: string;
  naiveDir: string;
}

export function listTaskIds(paths: RepoPaths): string[] {
  return readdirSync(paths.tasksDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^T\d+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
}

const CHECK_TITLE = /^[ \t]*(?:it|test)\(\s*(["'`])\[([A-Za-z0-9_.-]+)\]/gm;

export function extractCheckIds(source: string): string[] {
  return [...source.matchAll(CHECK_TITLE)].map((match) => match[2] as string);
}

export function loadReview(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new CliError(`${file} must be a JSON object of check id to comment.`);
  }
  const review: Record<string, string> = {};
  for (const [id, comment] of Object.entries(parsed)) {
    if (typeof comment !== "string" || comment.trim() === "") throw new CliError(`${file}: the comment for ${id} must be a non-empty string.`);
    review[id] = comment.trim();
  }
  return review;
}

export function loadTask(paths: RepoPaths, id: string): Task {
  const dir = join(paths.tasksDir, id);
  const promptFile = join(dir, "prompt.txt");
  if (!existsSync(promptFile)) {
    throw new CliError(`Unknown task "${id}". Available: ${listTaskIds(paths).join(", ")}.`);
  }
  const hiddenDir = join(dir, "hidden");
  const hiddenFiles = existsSync(hiddenDir)
    ? readdirSync(hiddenDir).filter((name) => name.endsWith(".test.ts")).map((name) => join(hiddenDir, name))
    : [];
  const checkIds = hiddenFiles.flatMap((file) => extractCheckIds(readFileSync(file, "utf8")));
  const review = loadReview(join(dir, "review.json"));
  for (const checkId of Object.keys(review)) {
    if (!checkIds.includes(checkId)) throw new CliError(`${id}/review.json has a comment for ${checkId}, which no hidden test defines.`);
  }
  const prompt = readFileSync(promptFile, "utf8").trim();
  return {
    id,
    prompt,
    title: prompt.split(/(?<=\.)\s/)[0] ?? prompt,
    hiddenFiles,
    checkIds,
    review,
    solutionDir: join(paths.solutionsDir, id),
    naiveDir: join(paths.root, "bench", "naive", id),
  };
}

/** "all", or a comma separated list such as "T1,T3". */
export function resolveTaskIds(paths: RepoPaths, spec: string): string[] {
  const known = listTaskIds(paths);
  if (spec.trim().toLowerCase() === "all") return known;
  const ids = spec.split(",").map((part) => part.trim().toUpperCase()).filter(Boolean);
  for (const id of ids) {
    if (!known.includes(id)) throw new CliError(`Unknown task "${id}". Available: ${known.join(", ")}.`);
  }
  if (ids.length === 0) throw new CliError("No task given.");
  return ids;
}
