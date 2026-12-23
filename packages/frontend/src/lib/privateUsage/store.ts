import { and, eq, gte, lte, max, sql } from "drizzle-orm";
import { db, privateSessionDays } from "@/lib/db";
import type { PrivateSubmission } from "./schema";
import { LEDGER_TIME_ZONE } from "./calendar";

export async function savePrivateUsage(userId: string, input: PrivateSubmission) {
  const rows = input.sessions.map(({ cells, ...row }) => ({
    ...row, userId, bucketTimezone: input.bucketTimezone, device: input.device.id, deviceName: input.device.name,
    observedAt: new Date(input.observedAt), cells,
    messages: cells.reduce((sum, cell) => sum + cell.messages, 0),
  })).sort((a, b) => `${a.day}:${a.client}:${a.session}`.localeCompare(`${b.day}:${b.client}:${b.session}`));
  const table = privateSessionDays;
  const updated = await db.insert(table).values(rows).onConflictDoUpdate({
    target: [table.userId, table.bucketTimezone, table.day, table.client, table.session, table.device],
    set: {
      deviceName: sql`excluded.device_name`,
      parent: sql`coalesce(excluded.parent, ${table.parent})`,
      observedAt: sql`excluded.observed_at`,
      messages: sql`excluded.messages`,
      cells: sql`excluded.cells`,
    },
    // Older replays and visibly incomplete snapshots must not replace a
    // newer or fuller copy. Days omitted by a scan are never deleted.
    setWhere: sql`excluded.observed_at > ${table.observedAt}
      and excluded.messages >= ${table.messages}`,
  }).returning({ session: table.session });
  return updated.length;
}

function ledgerScope(userId: string) {
  return and(eq(privateSessionDays.userId, userId), eq(privateSessionDays.bucketTimezone, LEDGER_TIME_ZONE));
}

export function readPrivateUsage(userId: string, from: string | undefined, to: string | undefined) {
  const table = privateSessionDays;
  return db.select().from(table).where(and(
    ledgerScope(userId), from ? gte(table.day, from) : undefined, to ? lte(table.day, to) : undefined,
  ));
}

export async function readPrivateUsageUpdatedAt(userId: string) {
  const [row] = await db.select({ updatedAt: max(privateSessionDays.observedAt) })
    .from(privateSessionDays).where(ledgerScope(userId));
  return row?.updatedAt ?? null;
}

export function readSessionLinks(userId: string, device?: string) {
  const table = privateSessionDays;
  return db.selectDistinct({ session: table.session, parent: table.parent })
    .from(table).where(and(ledgerScope(userId), device ? eq(table.device, device) : undefined));
}
