import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "package.json"));
const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");

const steps = [
  ["gen", ["scripts/gen.mjs"]],
  ["seed", ["scripts/seed.mjs"]],
  ["vitest", [vitest, "run", ...process.argv.slice(2)]],
  ["policy", ["scripts/policy.mjs"]],
];

let failed = 0;
for (const [label, args] of steps) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) {
    failed += 1;
    console.error(`${label}: failed`);
    if (label === "gen" || label === "seed") break;
  }
}
process.exit(failed === 0 ? 0 : 1);
