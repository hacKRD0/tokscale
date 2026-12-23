import { describe, expect, it } from "vitest";
import { buildPrivateReport } from "@/lib/privateUsage/report";
import { privateSubmission, type UsageCell } from "@/lib/privateUsage/schema";

const day = "2026-01-12";
const observedAt = new Date(`${day}T12:00:00Z`);
const hash = (value: string) => value.repeat(64);

function cell(repository: string | null, worktree: string | null, messages: number): UsageCell {
  return { repository, repositoryLabel: repository ? "Demo" : null, worktree, worktreeLabel: worktree,
    provider: "example", model: "test", variant: "high", input: messages * 100,
    output: messages * 20, reasoning: messages * 5, cacheRead: messages * 8,
    cacheWrite: messages * 2, messages, reportedCost: messages, estimatedCost: 2 * messages,
    unclassifiedCost: 0 };
}

function row(session: string, device: string, cells: UsageCell[], parent: string | null = null) {
  return { day, observedAt, client: "opencode", userId: "owner", device, deviceName: null,
    session, parent, cells, messages: cells.reduce((n, cell) => n + cell.messages, 0) };
}

const main = cell(hash("a"), hash("b"), 3);
const branch = cell(hash("a"), hash("c"), 2);
const rows = [
  row(hash("1"), "desktop", [main]),
  row(hash("1"), "laptop", [cell(main.repository, main.worktree, 2)]),
  row(hash("2"), "desktop", [branch], hash("1")),
  row(hash("3"), "laptop", [cell(null, null, 1)]),
];

describe("private analytics", () => {
  it("deduplicates copied sessions while retaining independent device views", () => {
    const filters = { descendants: true };
    const aggregate = buildPrivateReport(rows, filters);
    expect(aggregate.totalTokens).toBe(810);
    expect(aggregate.tokens).toEqual({ input: 600, output: 120, reasoning: 30, cacheRead: 48, cacheWrite: 12 });
    expect(aggregate.cost).toEqual({ reported: 6, estimated: 12, unclassified: 0 });
    expect(aggregate.devices.map(({ deviceKey, totalTokens, activeDays }) => [deviceKey, totalTokens, activeDays]))
      .toEqual([["desktop", 675, 1], ["laptop", 405, 1]]);
    expect(buildPrivateReport(rows, { ...filters, device: "laptop" }).totalTokens).toBe(405);
  });

  it("composes attribution filters and includes descendants only when requested", () => {
    const selection = { repository: hash("a"), session: hash("1"), descendants: true };
    expect(buildPrivateReport(rows, selection).totalTokens).toBe(675);
    expect(buildPrivateReport(rows, selection).subagents.map(row => row.session)).toEqual([hash("2")]);
    expect(buildPrivateReport(rows, { ...selection, descendants: false }).totalTokens).toBe(405);
    expect(buildPrivateReport(rows, { ...selection, worktree: hash("c") }).totalTokens).toBe(270);
    expect(buildPrivateReport(rows, { ...selection, worktree: hash("c") }).devices.map(device => device.deviceKey)).toEqual(["desktop"]);
    expect(buildPrivateReport(rows, { descendants: false, repository: "unattributed" }).totalTokens).toBe(135);
  });

  it("validates the wire payload and rejects duplicate cells or undeclared metadata", () => {
    const data = { version: 2, bucketTimezone: "America/Denver", observedAt: observedAt.toISOString(), device: { id: "device:1", name: null },
      sessions: [{ day, session: hash("1"), client: "opencode", parent: null, cells: [main] }] };
    expect(privateSubmission.safeParse(data).success).toBe(true);
    expect(privateSubmission.safeParse({ ...data, version: 1, bucketTimezone: "UTC" }).success).toBe(false);
    expect(privateSubmission.safeParse({ ...data, sessions: [...data.sessions, ...data.sessions] }).success).toBe(false);
    expect(privateSubmission.safeParse({ ...data, sessions: [{ ...data.sessions[0], cells: [{ ...main, path: "local" }] }] }).success).toBe(false);
  });
});
