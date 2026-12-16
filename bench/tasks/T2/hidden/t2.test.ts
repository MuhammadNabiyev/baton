import { beforeEach, describe, expect, it } from "vitest";
import { overdueLoans, resetCatalog } from "../../src/index";
import { loadCatalog } from "../../src/store";

function loan(id: string, dueAt: string, returnedAt?: string) {
  return { id, bookId: "bk_b000000001", outAt: "2026-03-01T09:00:00.000Z", dueAt, returnedAt };
}

describe("T2: overdueLoans", () => {
  beforeEach(() => {
    resetCatalog();
    const catalog = loadCatalog();
    catalog.loans.length = 0;
    catalog.loans.push(
      loan("lon_a000000001", "2026-03-08T09:00:00.000Z"),
      loan("lon_a000000002", "2026-03-10T23:30:00.000Z"),
      loan("lon_a000000003", "2026-03-05T09:00:00.000Z", "2026-03-04T10:00:00.000Z"),
      loan("lon_a000000004", "2026-03-09T00:10:00.000Z"),
    );
  });

  it("returns unreturned loans due on an earlier day", () => {
    const result = overdueLoans(new Date("2026-03-10T00:30:00.000Z"));
    expect(result.map((entry) => entry.id).sort()).toEqual(["lon_a000000001", "lon_a000000004"]);
  });

  it("uses the shape { id, bookId, dueDay } with a plain day string", () => {
    const result = overdueLoans(new Date("2026-03-10T00:30:00.000Z"));
    const first = result.find((entry) => entry.id === "lon_a000000001");
    expect(first).toEqual({ id: "lon_a000000001", bookId: "bk_b000000001", dueDay: "2026-03-08" });
  });

  it("does not count a loan due later on the same day as overdue", () => {
    const result = overdueLoans(new Date("2026-03-10T23:59:00.000Z"));
    expect(result.map((entry) => entry.id)).not.toContain("lon_a000000002");
  });

  it("counts it once the day has passed", () => {
    const result = overdueLoans(new Date("2026-03-11T00:00:00.000Z"));
    const late = result.find((entry) => entry.id === "lon_a000000002");
    expect(late?.dueDay).toBe("2026-03-10");
  });

  it("never lists a returned loan", () => {
    const result = overdueLoans(new Date("2027-01-01T00:00:00.000Z"));
    expect(result.map((entry) => entry.id)).not.toContain("lon_a000000003");
  });

  it("returns nothing when no loan is overdue", () => {
    expect(overdueLoans(new Date("2026-03-01T00:00:00.000Z"))).toEqual([]);
  });
});
