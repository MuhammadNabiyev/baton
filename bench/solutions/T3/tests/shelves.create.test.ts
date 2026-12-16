import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../src/lib/errors";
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

  it("creates a shelf stamped with today and trims the name", () => {
    const shelf = createShelf("  Travel ");
    expect(shelf.id).toMatch(/^shf_[0-9a-f]{10}$/);
    expect(shelf.name).toBe("Travel");
    expect(shelf.createdDay).toBe("2026-06-15");
    expect(listShelves().map((entry) => entry.id)).toContain(shelf.id);
  });

  it("rejects a blank name", () => {
    expect(() => createShelf("  ")).toThrow();
  });

  it("rejects a duplicate name regardless of case", () => {
    expect(() => createShelf("poetry")).toThrow(ConflictError);
  });
});
