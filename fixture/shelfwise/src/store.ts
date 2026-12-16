import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseCatalog, type Catalog } from "./generated/schema";

const seedPath = fileURLToPath(new URL("../data/catalog.json", import.meta.url));

let state: Catalog | undefined;

export function loadCatalog(): Catalog {
  if (!state) {
    state = parseCatalog(JSON.parse(readFileSync(seedPath, "utf8")));
  }
  return state;
}

export function resetCatalog(): void {
  state = undefined;
}
