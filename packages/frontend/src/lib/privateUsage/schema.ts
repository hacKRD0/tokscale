import { z } from "zod";
import { LEDGER_TIME_ZONE } from "./calendar";

const id = z.string().regex(/^[a-f0-9]{64}$/);
const label = z.string().min(1).max(200).regex(/^[^\x00-\x1f\x7f]+$/u);
const units = z.number().int().nonnegative().safe();
const cost = z.number().finite().nonnegative();
export const usageDay = z.string().date();

const usageCell = z.object({
  repository: id.nullable(),
  repositoryLabel: label.nullable(),
  worktree: id.nullable(),
  worktreeLabel: label.nullable(),
  provider: label,
  model: label,
  variant: label.nullable(),
  input: units,
  output: units,
  cacheRead: units,
  cacheWrite: units,
  reasoning: units,
  messages: units,
  reportedCost: cost,
  estimatedCost: cost,
  unclassifiedCost: cost,
}).strict();

const sessionDay = z.object({
  day: usageDay,
  client: label,
  session: id,
  parent: id.nullable(),
  cells: z.array(usageCell).min(1).max(1000),
}).strict();

export const privateSubmission = z.object({
  version: z.literal(2),
  bucketTimezone: z.literal(LEDGER_TIME_ZONE),
  device: z.object({ id: z.string().regex(/^[A-Za-z0-9_.:-]{1,96}$/), name: label.nullable() }).strict(),
  observedAt: z.string().datetime({ offset: true }),
  sessions: z.array(sessionDay).min(1).max(300),
}).strict().superRefine(({ sessions, observedAt }, ctx) => {
  if (Date.parse(observedAt) > Date.now() + 5 * 60_000) {
    ctx.addIssue({ code: "custom", message: "Observation in the future" });
  }
  const keys = new Set<string>();
  for (const row of sessions) {
    const key = JSON.stringify([row.day, row.client, row.session]);
    if (keys.has(key) || row.parent === row.session) {
      ctx.addIssue({ code: "custom", message: "Duplicate session day or self-parent" });
    }
    keys.add(key);
    const dimensions = new Set<string>();
    for (const cell of row.cells) {
      const key = JSON.stringify([cell.repository, cell.worktree, cell.provider, cell.model, cell.variant]);
      if (dimensions.has(key)) ctx.addIssue({ code: "custom", message: "Duplicate usage cell" });
      dimensions.add(key);
    }
  }
});

export type PrivateSubmission = z.infer<typeof privateSubmission>;
export type UsageCell = z.infer<typeof usageCell>;
