import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../src/lib/errors";
import { setClock } from "../src/lib/time";
import { activeLoans, checkout, returnLoan } from "../src/loans";
import { resetCatalog } from "../src/store";

describe("loans", () => {
  beforeEach(() => {
    resetCatalog();
    setClock(() => new Date("2026-04-01T08:00:00.000Z"));
  });

  afterEach(() => {
    setClock(null);
  });

  it("sets the due date from the clock", () => {
    const loan = checkout("bk_b000000002", 10);
    expect(loan.outAt).toBe("2026-04-01T08:00:00.000Z");
    expect(loan.dueAt).toBe("2026-04-11T08:00:00.000Z");
    expect(loan.id).toMatch(/^lon_[0-9a-f]{10}$/);
  });

  it("refuses a second checkout of the same book", () => {
    checkout("bk_b000000002");
    expect(() => checkout("bk_b000000002")).toThrow(ConflictError);
  });

  it("marks a loan as returned", () => {
    const loan = checkout("bk_b000000003");
    expect(activeLoans().some((entry) => entry.id === loan.id)).toBe(true);
    const returned = returnLoan(loan.id);
    expect(returned.returnedAt).toBe("2026-04-01T08:00:00.000Z");
    expect(activeLoans().some((entry) => entry.id === loan.id)).toBe(false);
  });
});
