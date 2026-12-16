import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CliError } from "../errors.js";

export interface RepoPaths {
  root: string;
  fixtureDir: string;
  tasksDir: string;
  solutionsDir: string;
  resultsDir: string;
  nodeModulesDir: string;
}

function isRepoRoot(dir: string): boolean {
  return existsSync(join(dir, "bench", "tasks")) && existsSync(join(dir, "fixture", "shelfwise"));
}

function walkUp(start: string): string | undefined {
  let dir = resolve(start);
  for (;;) {
    if (isRepoRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export function repoPaths(root: string): RepoPaths {
  return {
    root,
    fixtureDir: join(root, "fixture", "shelfwise"),
    tasksDir: join(root, "bench", "tasks"),
    solutionsDir: join(root, "bench", "solutions"),
    resultsDir: join(root, "bench", "results"),
    nodeModulesDir: join(root, "node_modules"),
  };
}

/** Find the repo that holds bench/ and fixture/: an explicit path, then cwd upwards, then this file upwards. */
export function locateRepo(explicit: string | undefined, cwd: string): RepoPaths {
  const root =
    (explicit ? (isRepoRoot(resolve(cwd, explicit)) ? resolve(cwd, explicit) : undefined) : undefined) ??
    walkUp(cwd) ??
    walkUp(dirname(fileURLToPath(import.meta.url)));
  if (!root) {
    throw new CliError("Could not find the baton repo (a folder with bench/tasks and fixture/shelfwise). Run from inside it or pass --repo <path>.");
  }
  return repoPaths(root);
}
