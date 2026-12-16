import type { Book } from "./generated/schema";
import { NotFoundError, ValidationError } from "./lib/errors";
import { newId } from "./lib/id";
import { normalizeLanguage } from "./lib/languages";
import { loadCatalog } from "./store";

export interface BookListing {
  id: string;
  title: string;
  author: string;
  year: number;
  language: string;
  shelf: string;
}

export interface ListOptions {
  shelfId?: string;
  author?: string;
}

export function listBooks(options: ListOptions = {}): BookListing[] {
  const { books, shelves } = loadCatalog();
  const shelfNames = new Map(shelves.map((shelf) => [shelf.id, shelf.name]));
  return books
    .filter((book) => !options.shelfId || book.shelfId === options.shelfId)
    .filter((book) => !options.author || book.author === options.author)
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      year: book.year,
      language: book.language,
      shelf: shelfNames.get(book.shelfId) ?? "unshelved",
    }));
}

export function getBook(id: string): Book {
  const book = loadCatalog().books.find((candidate) => candidate.id === id);
  if (!book) throw new NotFoundError("Book", id);
  return book;
}

export function addBook(input: Omit<Book, "id">): Book {
  const catalog = loadCatalog();
  if (input.title.trim() === "") {
    throw new ValidationError("title", "Title is required");
  }
  if (!catalog.shelves.some((shelf) => shelf.id === input.shelfId)) {
    throw new NotFoundError("Shelf", input.shelfId);
  }
  const book: Book = { id: newId("bk"), ...input, language: normalizeLanguage(input.language) };
  catalog.books.push(book);
  return book;
}
