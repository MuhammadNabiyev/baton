import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, parse } from "node:path";
import { CliError } from "./errors.js";

export const CONFIG_FILE = ".baton.json";

export interface BatonConfig {
  datapackId: string;
  name: string;
}

export function readConfigAt(dir: string): BatonConfig | undefined {
  const file = join(dir, CONFIG_FILE);
  if (!existsSync(file)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<BatonConfig>;
    if (typeof parsed.datapackId !== "string" || parsed.datapackId === "") {
      throw new Error("missing datapackId");
    }
    return { datapackId: parsed.datapackId, name: typeof parsed.name === "string" ? parsed.name : "" };
  } catch (error) {
    throw new CliError(`${file} is not valid: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Walk up from `start` to the filesystem root looking for .baton.json. */
export function findConfig(start: string): { config: BatonConfig; dir: string } | undefined {
  let dir = start;
  for (;;) {
    const config = readConfigAt(dir);
    if (config) return { config, dir };
    const parent = dirname(dir);
    if (parent === dir || dir === parse(dir).root) return undefined;
    dir = parent;
  }
}

export function writeConfig(dir: string, config: BatonConfig): void {
  writeFileSync(join(dir, CONFIG_FILE), `${JSON.stringify(config, null, 2)}\n`);
}
