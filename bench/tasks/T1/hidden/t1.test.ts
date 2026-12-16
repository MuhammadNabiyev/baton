import { beforeEach, describe, expect, it } from "vitest";
import { addBook, listBooks, resetCatalog } from "../../src/index";

describe("T1: book language", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("lists a two-letter language for every book", () => {
    const books = listBooks();
    expect(books.length).toBeGreaterThan(0);
    for (const book of books) {
      expect(book).toHaveProperty("language");
      expect(book.language).toMatch(/^[a-z]{2}$/);
    }
  });

  it("defaults existing records to en", () => {
    const dune = listBooks().find((book) => book.title === "Dune");
    expect(dune?.language).toBe("en");
  });

  it("keeps the language given when a book is added", () => {
    const book = addBook({
      title: "Ali and Nino",
      author: "Kurban Said",
      year: 1937,
      shelfId: "shf_5000000001",
      language: "az",
    } as Parameters<typeof addBook>[0]);
    expect(listBooks().find((entry) => entry.id === book.id)?.language).toBe("az");
  });

  it("still lists the original fields", () => {
    const dune = listBooks().find((book) => book.title === "Dune");
    expect(dune).toMatchObject({ author: "Frank Herbert", year: 1965, shelf: "Fiction" });
  });
});
