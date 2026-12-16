import { join } from "node:path";
import type { RepoPaths } from "./paths.js";

function quote(path: string): string {
  return `"${path.split("\\").join("/")}"`;
}

/**
 * The command Claude Code's hook uses to start this same CLI: the built file when running from dist, otherwise tsx on
 * the TypeScript source. Forward slashes and double quotes work in Git Bash and in cmd.
 */
export function selfHookCommand(paths: RepoPaths, entry: string | undefined = process.argv[1]): string {
  if (entry && /\.[cm]?js$/.test(entry)) return `node ${quote(entry)} hook claude`;
  const tsxCli = join(paths.root, "node_modules", "tsx", "dist", "cli.mjs");
  const source = entry && entry.endsWith(".ts") ? entry : join(paths.root, "packages", "cli", "src", "index.ts");
  return `node ${quote(tsxCli)} ${quote(source)} hook claude`;
}
