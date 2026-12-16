import { beforeEach, describe, expect, it } from "vitest";
import { overdueLoans, resetCatalog } from "../../src/index";
import { loadCatalog } from "../../src/store";

const DUNE = "bk_b000000001";
const COSMOS = "bk_b000000004";
const DISPOSSESSED = "bk_b000000003";
const LEFT_HAND = "bk_b000000002";

function loan(id: string, dueAt: string, returnedAt?: string, bookId = DUNE) {
  return { id, bookId, outAt: "2026-03-01T09:00:00.000Z", dueAt, returnedAt };
}

function seedLoans(...loans: ReturnType<typeof loan>[]) {
  const catalog = loadCatalog();
  catalog.loans.length = 0;
  catalog.loans.push(...loans);
}

describe("T2: overdueLoans", () => {
  beforeEach(() => {
    resetCatalog();
    seedLoans(
      loan("lon_a000000001", "2026-03-08T09:00:00.000Z"),
      loan("lon_a000000002", "2026-03-10T23:30:00.000Z"),
      loan("lon_a000000003", "2026-03-05T09:00:00.000Z", "2026-03-04T10:00:00.000Z"),
      loan("lon_a000000004", "2026-03-09T00:10:00.000Z"),
    );
  });

  it("[T2.overdue-days] returns unreturned loans due on an earlier day", () => {
    const result = overdueLoans(new Date("2026-03-10T00:30:00.000Z"));
    expect(result.map((entry) => entry.id).sort()).toEqual(["lon_a000000001", "lon_a000000004"]);
  });

  it("[T2.shape] includes id, bookId and a plain dueDay string", () => {
    const result = overdueLoans(new Date("2026-03-10T00:30:00.000Z"));
    const first = result.find((entry) => entry.id === "lon_a000000001");
    expect(first).toMatchObject({ id: "lon_a000000001", bookId: DUNE, dueDay: "2026-03-08" });
  });

  it("[T2.same-day-not-overdue] does not count a loan due later on the same day", () => {
    const result = overdueLoans(new Date("2026-03-10T23:59:00.000Z"));
    expect(result.map((entry) => entry.id)).not.toContain("lon_a000000002");
  });

  it("[T2.after-day-passes] counts it once the day has passed", () => {
    const result = overdueLoans(new Date("2026-03-11T00:00:00.000Z"));
    const late = result.find((entry) => entry.id === "lon_a000000002");
    expect(late?.dueDay).toBe("2026-03-10");
  });

  it("[T2.returned-excluded] never lists a returned loan", () => {
    const result = overdueLoans(new Date("2027-01-01T00:00:00.000Z"));
    expect(result.map((entry) => entry.id)).not.toContain("lon_a000000003");
  });

  it("[T2.none-overdue] returns nothing when no loan is overdue", () => {
    expect(overdueLoans(new Date("2026-03-01T00:00:00.000Z"))).toEqual([]);
  });

  it("[T2.sort-order] sorts by due day, then by book title", () => {
    seedLoans(
      loan("lon_b000000001", "2026-03-08T09:00:00.000Z", undefined, DUNE),
      loan("lon_b000000002", "2026-03-08T15:00:00.000Z", undefined, COSMOS),
      loan("lon_b000000003", "2026-03-08T07:00:00.000Z", undefined, DISPOSSESSED),
      loan("lon_b000000004", "2026-03-05T12:00:00.000Z", undefined, LEFT_HAND),
      loan("lon_b000000005", "2026-03-06T12:00:00.000Z", undefined, COSMOS),
    );
    const result = overdueLoans(new Date("2026-03-20T00:00:00.000Z"));
    expect(result.map((entry) => entry.id)).toEqual([
      "lon_b000000004",
      "lon_b000000005",
      "lon_b000000002",
      "lon_b000000001",
      "lon_b000000003",
    ]);
  });

  it("[T2.days-overdue] counts daysOverdue in whole calendar days", () => {
    seedLoans(
      loan("lon_c000000001", "2026-03-08T09:00:00.000Z"),
      loan("lon_c000000002", "2026-03-08T23:59:59.000Z", undefined, COSMOS),
      loan("lon_c000000003", "2026-03-09T12:00:00.000Z", undefined, LEFT_HAND),
    );
    const result = overdueLoans(new Date("2026-03-10T00:00:30.000Z"));
    const days = Object.fromEntries(result.map((entry) => [entry.id, (entry as { daysOverdue?: number }).daysOverdue]));
    expect(days).toEqual({ lon_c000000001: 2, lon_c000000002: 2, lon_c000000003: 1 });
  });
});
