export type Raw = Record<string, unknown>;

function fail(entity: string, field: string, want: string): never {
  throw new Error(`${entity}.${field}: expected ${want}`);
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

export interface Shelf {
  id: string;
  name: string;
  createdDay: string;
}

export function parseShelf(raw: Raw): Shelf {
  return {
    id: str(raw, "Shelf", "id"),
    name: str(raw, "Shelf", "name"),
    createdDay: str(raw, "Shelf", "createdDay"),
  };
}

export interface Book {
  id: string;
  title: string;
  author: string;
  year: number;
  shelfId: string;
}

export function parseBook(raw: Raw): Book {
  return {
    id: str(raw, "Book", "id"),
    title: str(raw, "Book", "title"),
    author: str(raw, "Book", "author"),
    year: int(raw, "Book", "year"),
    shelfId: str(raw, "Book", "shelfId"),
  };
}

export interface Loan {
  id: string;
  bookId: string;
  outAt: string;
  dueAt: string;
  returnedAt?: string;
}

export function parseLoan(raw: Raw): Loan {
  return {
    id: str(raw, "Loan", "id"),
    bookId: str(raw, "Loan", "bookId"),
    outAt: str(raw, "Loan", "outAt"),
    dueAt: str(raw, "Loan", "dueAt"),
    returnedAt: opt(raw, "returnedAt", () => str(raw, "Loan", "returnedAt")),
  };
}

export interface Catalog {
  shelves: Shelf[];
  books: Book[];
  loans: Loan[];
}

function list(root: Raw, key: string): Raw[] {
  const value = root[key];
  if (!Array.isArray(value)) fail("Catalog", key, "array");
  return value as Raw[];
}

export function parseCatalog(input: unknown): Catalog {
  const root = (input ?? {}) as Raw;
  return {
    shelves: list(root, "shelves").map(parseShelf),
    books: list(root, "books").map(parseBook),
    loans: list(root, "loans").map(parseLoan),
  };
}
