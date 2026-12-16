import { beforeEach, describe, expect, it } from "vitest";
import { addBook, getBook, listBooks } from "../src/books";
import { ValidationError } from "../src/lib/errors";
import { resetCatalog } from "../src/store";

const base = { title: "Sevgi", author: "Unknown", year: 2001, shelfId: "shf_5000000001" };

describe("book language", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("defaults existing books to en", () => {
    expect(listBooks().every((book) => book.language === "en")).toBe(true);
  });

  it("lists the language of a new book, lowercased", () => {
    const book = addBook({ ...base, language: "AZ" });
    expect(getBook(book.id).language).toBe("az");
    expect(listBooks().find((entry) => entry.id === book.id)?.language).toBe("az");
  });

  it("rejects a language that is not supported", () => {
    expect(() => addBook({ ...base, language: "zu" })).toThrow(ValidationError);
  });
});
