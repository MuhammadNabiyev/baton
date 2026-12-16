import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = JSON.parse(readFileSync(join(root, "schema", "catalog.json"), "utf8"));

const TS_TYPES = { string: "string", integer: "number" };
const READERS = { string: "str", integer: "int" };

const out = [];
out.push(`export type Raw = Record<string, unknown>;

function fail(entity: string, field: string, want: string): never {
  throw new Error(\`\${entity}.\${field}: expected \${want}\`);
}

function str(raw: Raw, entity: string, field: string, fallback?: string): string {
  const value = raw[field] ?? fallback;
  if (typeof value !== "string") fail(entity, field, "string");
  return value;
}

function int(raw: Raw, entity: string, field: string, fallback?: number): number {
  const value = raw[field] ?? fallback;
  if (typeof value !== "number" || !Number.isInteger(value)) fail(entity, field, "integer");
  return value;
}

function opt<T>(raw: Raw, field: string, read: () => T): T | undefined {
  return raw[field] === undefined || raw[field] === null ? undefined : read();
}
`);

const entities = Object.entries(schema.entities);

for (const [name, spec] of entities) {
  const fields = Object.entries(spec.fields);
  out.push(`export interface ${name} {`);
  for (const [field, f] of fields) {
    const mark = f.optional ? "?" : "";
    out.push(`  ${field}${mark}: ${TS_TYPES[f.type]};`);
  }
  out.push(`}\n`);
  out.push(`export function parse${name}(raw: Raw): ${name} {`);
  out.push(`  return {`);
  for (const [field, f] of fields) {
    const reader = READERS[f.type];
    const fallback = f.default === undefined ? "" : `, ${JSON.stringify(f.default)}`;
    const call = `${reader}(raw, ${JSON.stringify(name)}, ${JSON.stringify(field)}${fallback})`;
    out.push(f.optional ? `    ${field}: opt(raw, "${field}", () => ${call}),` : `    ${field}: ${call},`);
  }
  out.push(`  };`);
  out.push(`}\n`);
}

out.push(`export interface Catalog {`);
for (const [name, spec] of entities) out.push(`  ${spec.collection}: ${name}[];`);
out.push(`}\n`);

out.push(`function list(root: Raw, key: string): Raw[] {
  const value = root[key];
  if (!Array.isArray(value)) fail("Catalog", key, "array");
  return value as Raw[];
}

export function parseCatalog(input: unknown): Catalog {
  const root = (input ?? {}) as Raw;
  return {`);
for (const [name, spec] of entities) {
  out.push(`    ${spec.collection}: list(root, "${spec.collection}").map(parse${name}),`);
}
out.push(`  };
}`);

const target = join(root, "src", "generated", "schema.ts");
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, out.join("\n") + "\n");
console.log("gen: src/generated/schema.ts");
