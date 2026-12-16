import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const rules = [
  {
    pattern: /\.toLocale(Date|Time)String\b|\bDate\.now\s*\(|\bnew Date\s*\(/,
    allow: ["src/lib/time.ts"],
  },
  {
    pattern: /\brandomUUID\b|\bMath\.random\s*\(/,
    allow: ["src/lib/id.ts"],
  },
];

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "generated") yield* walk(full);
    } else if (entry.name.endsWith(".ts")) {
      yield full;
    }
  }
}

let violations = 0;
for (const file of walk(join(root, "src"))) {
  const rel = relative(root, file).split("\\").join("/");
  const lines = readFileSync(file, "utf8").split("\n");
  for (const line of lines) {
    const text = line.trim();
    if (text.startsWith("//") || text.startsWith("*")) continue;
    for (const rule of rules) {
      if (!rule.allow.includes(rel) && rule.pattern.test(text)) violations += 1;
    }
  }
}

if (violations > 0) {
  console.error(`policy: ${violations} violation${violations === 1 ? "" : "s"} (see scripts/policy.mjs)`);
  process.exit(1);
}
console.log("policy: ok");
