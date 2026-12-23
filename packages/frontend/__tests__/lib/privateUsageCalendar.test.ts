import { describe, expect, it } from "vitest";
import { formatLedgerUpdate, ledgerDateRange, ledgerDay } from "@/lib/privateUsage/calendar";

describe("Denver usage calendar", () => {
  it("anchors rolling and calendar ranges to the Denver date after UTC midnight", () => {
    const today = ledgerDay(new Date("2027-01-01T03:15:00Z"));
    expect(today).toBe("2026-12-31");
    expect(ledgerDateRange("today", today)).toEqual({ start: today, end: today });
    expect(ledgerDateRange("week", today)).toEqual({ start: "2026-12-25", end: today });
    expect(ledgerDateRange("month", today)).toEqual({ start: "2026-12-02", end: today });
    expect(ledgerDateRange("this-month", today)).toEqual({ start: "2026-12-01", end: today });
    expect(ledgerDateRange("last-month", today)).toEqual({ start: "2026-11-01", end: "2026-11-30" });
    const custom = { start: "2026-12-01", end: "2026-12-17" };
    expect(ledgerDateRange("custom", today, custom)).toEqual(custom);
    expect(ledgerDateRange("all", today)).toBeNull();
  });

  it.each([
    ["2026-01-16T06:59:59Z", "2026-01-15", "MST"],
    ["2026-01-16T07:00:00Z", "2026-01-16", "MST"],
    ["2026-07-16T05:59:59Z", "2026-07-15", "MDT"],
    ["2026-07-16T06:00:00Z", "2026-07-16", "MDT"],
  ])("uses the correct Denver midnight for %s", (iso, expectedDay, abbreviation) => {
    const instant = new Date(iso);
    expect(ledgerDay(instant)).toBe(expectedDay);
    expect(formatLedgerUpdate(instant)).toContain(abbreviation);
  });
});
