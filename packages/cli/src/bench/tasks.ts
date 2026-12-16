import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CliError } from "../errors.js";
import type { RepoPaths } from "./paths.js";

export interface Task {
  id: string;
  prompt: string;
  hiddenFiles: string[];
  solutionDir: string;
}

export function listTaskIds(paths: RepoPaths): string[] {
  return readdirSync(paths.tasksDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^T\d+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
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
  return {
    id,
    prompt: readFileSync(promptFile, "utf8").trim(),
    hiddenFiles,
    solutionDir: join(paths.solutionsDir, id),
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
