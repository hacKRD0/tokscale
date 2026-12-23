import type { privateSessionDays } from "@/lib/db";
import type { ClientType, DailyContribution, TokenBreakdown } from "@/lib/types";
import type { ModelUsage } from "@/components/profile/types";
import type { UsageCell } from "./schema";

type SessionDay = typeof privateSessionDays.$inferSelect;
export type Dimension = "repository" | "worktree" | "session" | "device" | "client" | "provider" | "model" | "variant";
export const dimensions: Dimension[] = ["repository", "worktree", "session", "device", "client", "provider", "model", "variant"];
export type Filters = Partial<Record<Dimension, string>> & { descendants: boolean };
type FlatCell = UsageCell & Pick<SessionDay, "day" | "client" | "session" | "device" | "deviceName">;
export type Choice = { value: string; label: string };

const none = "unattributed";
const zero = (): TokenBreakdown => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 });
const add = (totals: TokenBreakdown, row: TokenBreakdown) => {
  totals.input += row.input;
  totals.output += row.output;
  totals.cacheRead += row.cacheRead;
  totals.cacheWrite += row.cacheWrite;
  totals.reasoning += row.reasoning;
};
const total = (row: TokenBreakdown) => row.input + row.output + row.cacheRead + row.cacheWrite + row.reasoning;
const amount = (row: UsageCell) => row.reportedCost + row.estimatedCost + row.unclassifiedCost;

/** Copies retain device visibility; the combined view uses one snapshot per client/session/day. */
export function selectCopies(rows: SessionDay[], device?: string): SessionDay[] {
  if (device) return rows.filter(row => row.device === device);
  const chosen = new Map<string, SessionDay>();
  for (const row of rows) {
    const key = JSON.stringify([row.day, row.client, row.session]);
    const current = chosen.get(key);
    if (!current || row.messages > current.messages ||
        (row.messages === current.messages && row.device < current.device)) {
      chosen.set(key, row);
    }
  }
  return [...chosen.values()];
}

function flatten(rows: SessionDay[]): FlatCell[] {
  return rows.flatMap(({ cells, day, client, session, device, deviceName }) =>
    cells.map(cell => ({ ...cell, day, client, session, device, deviceName })));
}

function choices(rows: FlatCell[], dimension: Dimension): Choice[] {
  const options = new Map<string, string>();
  for (const row of rows) {
    const value = row[dimension] ?? none;
    const label = {
      repository: row.repositoryLabel, worktree: row.worktreeLabel,
      session: `${row.client} · ${row.session.slice(0, 10)}`,
      device: row.deviceName, client: row.client, provider: row.provider,
      model: row.model, variant: row.variant,
    }[dimension];
    options.set(value, label || (value === none ? "Unattributed" : `${dimension} · ${value.slice(0, 10)}`));
  }
  const counts = new Map<string, number>();
  for (const label of options.values()) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...options].map(([value, label]) => ({
    value, label: counts.get(label) === 1 ? label : `${label} · ${value.slice(-8)}`,
  })).sort((a, b) => a.label.localeCompare(b.label));
}

export function buildPrivateReport(
  rows: SessionDay[], filters: Filters, knownLinks: Pick<SessionDay, "session" | "parent">[] = rows,
) {
  const selected = selectCopies(rows, filters.device);
  const flat = flatten(selected);
  const childLinks = new Map<string, Set<string>>();
  for (const row of knownLinks) {
    if (!row.parent) continue;
    const children = childLinks.get(row.parent) ?? new Set<string>();
    children.add(row.session);
    childLinks.set(row.parent, children);
  }
  const family = new Set<string>();
  if (filters.session) {
    const pending = [filters.session];
    while (pending.length) {
      const session = pending.pop()!;
      if (family.has(session)) continue;
      family.add(session);
      if (filters.descendants) pending.push(...(childLinks.get(session) ?? []));
    }
  }

  const matches = (row: FlatCell, except?: Dimension) => dimensions.every(dimension => {
    const value = filters[dimension];
    if (!value || dimension === except) return true;
    if (dimension === "session") return family.has(row.session);
    return (row[dimension] ?? none) === value;
  });
  const facets = Object.fromEntries(dimensions.map(dimension => {
    const population = dimension === "device" ? flatten(rows) : flat;
    // Keep the repository and worktree pickers independent of narrower selections.
    const available = dimension === "repository" ? population : dimension === "worktree"
      ? population.filter(row => !filters.repository || (row.repository ?? none) === filters.repository)
      : dimension === "session" ? population.filter(row =>
        (!filters.repository || (row.repository ?? none) === filters.repository) &&
        (!filters.worktree || (row.worktree ?? none) === filters.worktree))
      : population.filter(row => matches(row, dimension));
    return [dimension, choices(available, dimension)];
  })) as Record<Dimension, Choice[]>;

  const filtered = flat.filter(row => matches(row));
  const days = new Map<string, DailyContribution>();
  const models = new Map<string, ModelUsage>();
  const sessions = new Map<string, { session: string; client: string; tokens: number; cost: number }>();
  const tokens = zero();
  const cost = { reported: 0, estimated: 0, unclassified: 0 };
  for (const row of filtered) {
    add(tokens, row);
    cost.reported += row.reportedCost;
    cost.estimated += row.estimatedCost;
    cost.unclassified += row.unclassifiedCost;
    const day = days.get(row.day) ?? {
      date: row.day, totals: { tokens: 0, cost: 0, messages: 0 }, intensity: 0,
      tokenBreakdown: zero(), clients: [],
    };
    const count = total(row);
    const dollars = amount(row);
    day.totals.tokens += count;
    day.totals.cost += dollars;
    day.totals.messages += row.messages;
    add(day.tokenBreakdown, row);
    day.clients.push({
      client: row.client as ClientType, modelId: row.model, providerId: row.provider,
      tokens: { input: row.input, output: row.output, cacheRead: row.cacheRead, cacheWrite: row.cacheWrite, reasoning: row.reasoning },
      cost: dollars, messages: row.messages,
    });
    days.set(row.day, day);
    const name = `${row.provider}/${row.model}${row.variant ? ` (${row.variant})` : ""}`;
    const model = models.get(name) ?? { model: name, tokens: 0, cost: 0, percentage: 0 };
    model.tokens += count;
    model.cost += dollars;
    models.set(name, model);
    const session = sessions.get(row.session) ?? { session: row.session, client: row.client, tokens: 0, cost: 0 };
    session.tokens += count;
    session.cost += dollars;
    sessions.set(row.session, session);
  }
  const totalTokens = total(tokens);
  const max = Math.max(1, ...Array.from(days.values(), day => day.totals.tokens));
  const contributions = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  for (const day of contributions) {
    day.intensity = Math.ceil(4 * day.totals.tokens / max) as DailyContribution["intensity"];
  }
  const modelUsage = [...models.values()].map(model => ({ ...model, percentage: totalTokens ? 100 * model.tokens / totalTokens : 0 }));
  return {
    facets, contributions, modelUsage, cost, totalTokens, tokens,
    sessionCount: sessions.size,
    subagents: filters.session ? [...sessions.values()].filter(row => row.session !== filters.session) : [],
  };
}
