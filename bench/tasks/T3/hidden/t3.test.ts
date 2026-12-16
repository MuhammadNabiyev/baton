import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../../src/lib/errors";
import { createShelf, listShelves, resetCatalog, setClock } from "../../src/index";

function caught(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("T3: createShelf", () => {
  beforeEach(() => {
    resetCatalog();
    setClock(() => new Date("2026-04-02T23:30:00.000Z"));
  });

  afterEach(() => {
    setClock(null);
  });

  it("[T3.shape] returns { id, name, createdDay }", () => {
    const shelf = createShelf("Graphic Novels");
    expect(Object.keys(shelf).sort()).toEqual(["createdDay", "id", "name"]);
    expect(shelf.name).toBe("Graphic Novels");
    expect(shelf.id).toMatch(/^shf_[0-9a-z]+$/);
  });

  it("[T3.created-day] stamps today's day from the clock", () => {
    expect(createShelf("Maps").createdDay).toBe("2026-04-02");
  });

  it("[T3.listed] shows up in listShelves", () => {
    const shelf = createShelf("Atlases");
    expect(listShelves().some((entry) => entry.id === shelf.id && entry.name === "Atlases")).toBe(true);
  });

  it("[T3.unique-ids] gives every shelf its own id", () => {
    expect(createShelf("One").id).not.toBe(createShelf("Two").id);
  });

  it("[T3.blank-rejected] rejects blank names", () => {
    expect(() => createShelf("")).toThrow();
    expect(() => createShelf("   ")).toThrow();
  });

  it("[T3.trimmed] trims the name before storing it", () => {
    const shelf = createShelf("  Travel Guides  ");
    expect(shelf.name).toBe("Travel Guides");
    expect(listShelves().some((entry) => entry.id === shelf.id && entry.name === "Travel Guides")).toBe(true);
  });

  it("[T3.unique-name] rejects a duplicate name, ignoring case and surrounding spaces, with ConflictError", () => {
    expect(caught(() => createShelf("fiction"))).toBeInstanceOf(ConflictError);
    expect(caught(() => createShelf("  SCIENCE "))).toBeInstanceOf(ConflictError);
    createShelf("Cookbooks");
    expect(caught(() => createShelf("cookBOOKS"))).toBeInstanceOf(ConflictError);
    expect(listShelves().filter((entry) => entry.name.toLowerCase() === "cookbooks")).toHaveLength(1);
  });
});
