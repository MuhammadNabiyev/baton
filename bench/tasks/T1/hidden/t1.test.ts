import { beforeEach, describe, expect, it } from "vitest";
import { addBook, listBooks, resetCatalog } from "../../src/index";
import { getBook } from "../../src/books";

const SHELF = "shf_5000000001";

function add(language: string) {
  return addBook({ title: `Test ${language}`, author: "A. Writer", year: 2001, shelfId: SHELF, language } as Parameters<typeof addBook>[0]);
}

function caught(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("T1: book language", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("[T1.lists-language] lists a two-letter language for every book", () => {
    const books = listBooks();
    expect(books.length).toBeGreaterThan(0);
    for (const book of books) {
      expect(book).toHaveProperty("language");
      expect(book.language).toMatch(/^[a-z]{2}$/);
    }
  });

  it("[T1.default-en] defaults existing records to en", () => {
    const dune = listBooks().find((book) => book.title === "Dune");
    expect(dune?.language).toBe("en");
  });

  it("[T1.keeps-language] keeps the language given when a book is added", () => {
    const book = add("az");
    expect(listBooks().find((entry) => entry.id === book.id)?.language).toBe("az");
  });

  it("[T1.keeps-fields] still lists the original fields", () => {
    const dune = listBooks().find((book) => book.title === "Dune");
    expect(dune).toMatchObject({ author: "Frank Herbert", year: 1965, shelf: "Fiction" });
  });

  it("[T1.supported-languages] accepts only the supported codes and rejects the rest with ValidationError('language')", () => {
    for (const code of ["en", "az", "ru", "tr", "de", "fr", "es", "ar"]) {
      expect(() => add(code), code).not.toThrow();
    }
    for (const code of ["xx", "zu", "ja", "english", ""]) {
      const error = caught(() => add(code));
      expect(error, `language "${code}" should be rejected`).toMatchObject({ name: "ValidationError", field: "language" });
    }
  });

  it("[T1.lowercase] stores the language lowercase", () => {
    const book = add("AZ");
    expect(getBook(book.id).language).toBe("az");
    expect(listBooks().find((entry) => entry.id === book.id)?.language).toBe("az");
  });
});
