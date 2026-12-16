import { beforeEach, describe, expect, it } from "vitest";
import { overdueLoans } from "../src/loans";
import { resetCatalog } from "../src/store";

describe("overdueLoans", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("lists unreturned loans due before the day of the date given, oldest first", () => {
    const result = overdueLoans(new Date("2026-03-01T10:00:00.000Z"));
    expect(result.map((loan) => loan.id)).toEqual(["lon_1000000002", "lon_1000000003"]);
    expect(result.map((loan) => loan.dueDay)).toEqual(["2026-02-16", "2026-02-24"]);
  });

  it("counts whole calendar days overdue", () => {
    const result = overdueLoans(new Date("2026-03-01T10:00:00.000Z"));
    expect(result.map((loan) => loan.daysOverdue)).toEqual([13, 5]);
  });

  it("does not count a loan due that same day", () => {
    const ids = overdueLoans(new Date("2026-03-12T23:00:00.000Z")).map((loan) => loan.id);
    expect(ids).not.toContain("lon_1000000005");
  });
});
