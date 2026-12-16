import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createShelf, listShelves, resetCatalog, setClock } from "../../src/index";

describe("T3: createShelf", () => {
  beforeEach(() => {
    resetCatalog();
    setClock(() => new Date("2026-04-02T23:30:00.000Z"));
  });

  afterEach(() => {
    setClock(null);
  });

  it("returns { id, name, createdDay }", () => {
    const shelf = createShelf("Graphic Novels");
    expect(Object.keys(shelf).sort()).toEqual(["createdDay", "id", "name"]);
    expect(shelf.name).toBe("Graphic Novels");
    expect(shelf.id).toMatch(/^shf_[0-9a-z]+$/);
  });

  it("stamps today's day from the clock", () => {
    expect(createShelf("Maps").createdDay).toBe("2026-04-02");
  });

  it("shows up in listShelves", () => {
    const shelf = createShelf("Atlases");
    expect(listShelves().some((entry) => entry.id === shelf.id && entry.name === "Atlases")).toBe(true);
  });

  it("gives every shelf its own id", () => {
    expect(createShelf("One").id).not.toBe(createShelf("Two").id);
  });

  it("rejects blank names", () => {
    expect(() => createShelf("")).toThrow();
    expect(() => createShelf("   ")).toThrow();
  });
});
