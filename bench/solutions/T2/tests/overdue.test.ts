import { beforeEach, describe, expect, it } from "vitest";
import { overdueLoans } from "../src/loans";
import { resetCatalog } from "../src/store";

describe("overdueLoans", () => {
  beforeEach(() => {
    resetCatalog();
  });

  it("lists unreturned loans due before the day of the date given", () => {
    const ids = overdueLoans(new Date("2026-03-01T10:00:00.000Z")).map((loan) => loan.id);
    expect(ids.sort()).toEqual(["lon_1000000002", "lon_1000000003"]);
  });

  it("does not count a loan due that same day", () => {
    const ids = overdueLoans(new Date("2026-03-12T23:00:00.000Z")).map((loan) => loan.id);
    expect(ids).not.toContain("lon_1000000005");
  });

  it("formats the due day", () => {
    const loan = overdueLoans(new Date("2026-03-01T10:00:00.000Z"))[0];
    expect(loan?.dueDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
