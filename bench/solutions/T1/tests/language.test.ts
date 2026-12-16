import { beforeEach, describe, expect, it } from "vitest";
import { addBook, listBooks } from "../src/books";
import { resetCatalog } from "../src/store";

describe("book language", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("defaults existing books to en", () => {
    expect(listBooks().every((book) => book.language === "en")).toBe(true);
  });

  it("lists the language of a new book", () => {
    const book = addBook({ title: "Sevgi", author: "Unknown", year: 2001, shelfId: "shf_5000000001", language: "az" });
    expect(listBooks().find((entry) => entry.id === book.id)?.language).toBe("az");
  });
});
