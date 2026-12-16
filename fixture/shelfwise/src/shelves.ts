import type { Shelf } from "./generated/schema";
import { NotFoundError } from "./lib/errors";
import { loadCatalog } from "./store";

export function listShelves(): Shelf[] {
  return [...loadCatalog().shelves].sort((a, b) => a.name.localeCompare(b.name));
}

export function getShelf(id: string): Shelf {
  const shelf = loadCatalog().shelves.find((candidate) => candidate.id === id);
  if (!shelf) throw new NotFoundError("Shelf", id);
  return shelf;
}
