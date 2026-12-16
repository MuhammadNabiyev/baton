import type { Shelf } from "./generated/schema";
import { ConflictError, NotFoundError } from "./lib/errors";
import { newId } from "./lib/id";
import { today } from "./lib/time";
import { loadCatalog } from "./store";

export function listShelves(): Shelf[] {
  return [...loadCatalog().shelves].sort((a, b) => a.name.localeCompare(b.name));
}

export function getShelf(id: string): Shelf {
  const shelf = loadCatalog().shelves.find((candidate) => candidate.id === id);
  if (!shelf) throw new NotFoundError("Shelf", id);
  return shelf;
}

export function createShelf(name: string): Shelf {
  const trimmed = name.trim();
  if (trimmed === "") throw new Error("Shelf name must not be blank");
  const taken = loadCatalog().shelves.some((shelf) => shelf.name.toLowerCase() === trimmed.toLowerCase());
  if (taken) throw new ConflictError(`Shelf already exists: ${trimmed}`);
  const shelf: Shelf = { id: newId("shf"), name: trimmed, createdDay: today() };
  loadCatalog().shelves.push(shelf);
  return shelf;
}
