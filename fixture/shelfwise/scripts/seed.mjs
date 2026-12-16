import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const shelves = [
  ["shf_5000000001", "Fiction", "2025-09-01"],
  ["shf_5000000002", "Science", "2025-09-01"],
  ["shf_5000000003", "History", "2025-09-14"],
  ["shf_5000000004", "Poetry", "2025-10-02"],
  ["shf_5000000005", "Reference", "2025-10-02"],
].map(([id, name, createdDay]) => ({ id, name, createdDay }));

const books = [
  ["bk_b000000001", "Dune", "Frank Herbert", 1965, "shf_5000000001"],
  ["bk_b000000002", "The Left Hand of Darkness", "Ursula K. Le Guin", 1969, "shf_5000000001"],
  ["bk_b000000003", "The Dispossessed", "Ursula K. Le Guin", 1974, "shf_5000000001"],
  ["bk_b000000004", "Cosmos", "Carl Sagan", 1980, "shf_5000000002"],
  ["bk_b000000005", "The Selfish Gene", "Richard Dawkins", 1976, "shf_5000000002"],
  ["bk_b000000006", "Silent Spring", "Rachel Carson", 1962, "shf_5000000002"],
  ["bk_b000000007", "The Histories", "Herodotus", -430, "shf_5000000003"],
  ["bk_b000000008", "A People's History of the United States", "Howard Zinn", 1980, "shf_5000000003"],
  ["bk_b000000009", "Leaves of Grass", "Walt Whitman", 1855, "shf_5000000004"],
  ["bk_b00000000a", "Ariel", "Sylvia Plath", 1965, "shf_5000000004"],
  ["bk_b00000000b", "The Chicago Manual of Style", "University of Chicago Press", 1906, "shf_5000000005"],
  ["bk_b00000000c", "Roget's Thesaurus", "Peter Mark Roget", 1852, "shf_5000000005"],
].map(([id, title, author, year, shelfId]) => ({ id, title, author, year, shelfId }));

const loans = [
  ["lon_1000000001", "bk_b000000001", "2026-01-05T09:00:00.000Z", "2026-01-19T09:00:00.000Z", "2026-01-17T15:30:00.000Z"],
  ["lon_1000000002", "bk_b000000004", "2026-02-02T10:15:00.000Z", "2026-02-16T10:15:00.000Z", undefined],
  ["lon_1000000003", "bk_b000000006", "2026-02-10T13:40:00.000Z", "2026-02-24T13:40:00.000Z", undefined],
  ["lon_1000000004", "bk_b000000009", "2026-02-20T08:05:00.000Z", "2026-03-06T08:05:00.000Z", "2026-03-01T11:00:00.000Z"],
  ["lon_1000000005", "bk_b00000000a", "2026-02-26T16:20:00.000Z", "2026-03-12T16:20:00.000Z", undefined],
].map(([id, bookId, outAt, dueAt, returnedAt]) => ({ id, bookId, outAt, dueAt, returnedAt }));

const dir = join(root, "data");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "catalog.json"), JSON.stringify({ shelves, books, loans }, null, 2) + "\n");
console.log(`seed: data/catalog.json (${shelves.length} shelves, ${books.length} books, ${loans.length} loans)`);
