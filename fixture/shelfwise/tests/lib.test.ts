import { afterEach, describe, expect, it } from "vitest";
import { newId } from "../src/lib/id";
import { addDays, formatDay, now, setClock, today } from "../src/lib/time";

describe("time", () => {
  afterEach(() => {
    setClock(null);
  });

  it("formats a day in UTC", () => {
    expect(formatDay(new Date("2026-03-09T23:59:59.000Z"))).toBe("2026-03-09");
    expect(formatDay("2026-03-10T00:00:00.000Z")).toBe("2026-03-10");
  });

  it("rejects an invalid date", () => {
    expect(() => formatDay("not a date")).toThrow(RangeError);
  });

  it("uses the injected clock", () => {
    setClock(() => new Date("2026-05-05T05:05:05.000Z"));
    expect(now().toISOString()).toBe("2026-05-05T05:05:05.000Z");
    expect(today()).toBe("2026-05-05");
  });

  it("adds days", () => {
    expect(formatDay(addDays(new Date("2026-02-27T12:00:00.000Z"), 2))).toBe("2026-03-01");
  });
});

describe("ids", () => {
  it("builds prefixed ids", () => {
    expect(newId("bk")).toMatch(/^bk_[0-9a-f]{10}$/);
    expect(newId("bk")).not.toBe(newId("bk"));
  });

  it("rejects a bad prefix", () => {
    expect(() => newId("Book!")).toThrow();
  });
});
