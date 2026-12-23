import { getProfileDateRange, type ProfilePeriod, type ReportDateRange } from "@/lib/reportingPeriods";

export const LEDGER_TIME_ZONE = "America/Denver";

const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: LEDGER_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

const updateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: LEDGER_TIME_ZONE, year: "numeric", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

export function ledgerDay(instant: Date): string {
  const parts = dayFormat.formatToParts(instant);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

export function ledgerDateRange(period: ProfilePeriod | "today", today: string, custom?: ReportDateRange | null) {
  if (period === "today") return { start: today, end: today };
  // The shared helper does date-only arithmetic in UTC. Anchor that arithmetic
  // to the Denver calendar label, not to the current UTC date.
  return getProfileDateRange(period, new Date(`${today}T00:00:00Z`), custom);
}

export function formatLedgerUpdate(instant: Date): string {
  return updateFormat.format(instant);
}
