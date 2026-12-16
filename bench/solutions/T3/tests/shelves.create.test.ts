import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setClock } from "../src/lib/time";
import { createShelf, listShelves } from "../src/shelves";
import { resetCatalog } from "../src/store";

describe("createShelf", () => {
  beforeEach(() => {
    resetCatalog();
    setClock(() => new Date("2026-06-15T12:00:00.000Z"));
  });

  afterEach(() => {
    setClock(null);
  });

  it("creates a shelf stamped with today", () => {
    const shelf = createShelf("Travel");
    expect(shelf.id).toMatch(/^shf_[0-9a-f]{10}$/);
    expect(shelf.createdDay).toBe("2026-06-15");
    expect(listShelves().map((entry) => entry.id)).toContain(shelf.id);
  });

  it("rejects a blank name", () => {
    expect(() => createShelf("  ")).toThrow();
  });
});
