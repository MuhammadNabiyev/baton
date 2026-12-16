import { beforeEach, describe, expect, it } from "vitest";
import { getShelf, listShelves } from "../src/shelves";
import { NotFoundError } from "../src/lib/errors";
import { resetCatalog } from "../src/store";

describe("shelves", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("lists shelves by name", () => {
    expect(listShelves().map((shelf) => shelf.name)).toEqual([
      "Fiction",
      "History",
      "Poetry",
      "Reference",
      "Science",
    ]);
  });

  it("returns the creation day as a plain day string", () => {
    expect(getShelf("shf_5000000003").createdDay).toBe("2025-09-14");
  });

  it("throws for an unknown shelf", () => {
    expect(() => getShelf("shf_ffffffffff")).toThrow(NotFoundError);
  });
});
