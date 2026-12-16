import { beforeEach, describe, expect, it } from "vitest";
import { addBook, getBook, listBooks } from "../src/books";
import { NotFoundError, ValidationError } from "../src/lib/errors";
import { resetCatalog } from "../src/store";

describe("books", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("lists books sorted by title", () => {
    const titles = listBooks().map((book) => book.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
    expect(titles).toContain("Dune");
  });

  it("includes the shelf name", () => {
    const dune = listBooks().find((book) => book.title === "Dune");
    expect(dune?.shelf).toBe("Fiction");
  });

  it("filters by author", () => {
    const books = listBooks({ author: "Ursula K. Le Guin" });
    expect(books).toHaveLength(2);
  });

  it("filters by shelf", () => {
    const books = listBooks({ shelfId: "shf_5000000004" });
    expect(books.map((book) => book.title).sort()).toEqual(["Ariel", "Leaves of Grass"]);
  });

  it("adds a book to an existing shelf", () => {
    const book = addBook({ title: "Kindred", author: "Octavia E. Butler", year: 1979, shelfId: "shf_5000000001" });
    expect(book.id).toMatch(/^bk_[0-9a-f]{10}$/);
    expect(getBook(book.id).title).toBe("Kindred");
    expect(listBooks().some((entry) => entry.id === book.id)).toBe(true);
  });

  it("rejects a book without a title", () => {
    expect(() => addBook({ title: "  ", author: "Nobody", year: 2000, shelfId: "shf_5000000001" })).toThrow(ValidationError);
  });

  it("rejects a book for a missing shelf", () => {
    expect(() => addBook({ title: "Orphan", author: "Nobody", year: 2000, shelfId: "shf_ffffffffff" })).toThrow(
      NotFoundError,
    );
  });
});
