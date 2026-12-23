"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ProfileContributionGraph, ProfileModels, ProfileUsageChart, TokenBreakdown } from "@/components/profile";
import { dimensions, type buildPrivateReport, type Choice, type Dimension, type Filters } from "@/lib/privateUsage/report";
import { formatCurrency } from "@/lib/utils";
import { useSettings } from "@/lib/useSettings";
import styles from "./usage.module.css";

const labels: Record<Dimension, string> = {
  repository: "Repository", worktree: "Worktree", session: "Session", device: "Device",
  client: "Client", provider: "Provider", model: "Model", variant: "Variant",
};

function Filter({ label, options, value, onChange }: {
  label: string; options: Choice[]; value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  const selected = options.find(option => option.value === value)?.label ?? (value ? `Selected · ${value.slice(0, 10)}` : "");
  const [text, setText] = useState(selected);
  return <label>{label}
    <input type="search" list={id} placeholder={`All ${label.toLowerCase()}s`} value={text}
      onChange={event => {
        const entry = event.currentTarget.value;
        setText(entry);
        const choice = options.find(option => option.label === entry);
        event.currentTarget.setCustomValidity(entry && !choice ? "Choose a matching option or clear the field." : "");
        if (!entry || choice) onChange(choice?.value ?? "");
      }} />
    <datalist id={id}>{options.map(option => <option key={option.value} value={option.label} />)}</datalist>
  </label>;
}

export function UsageDashboard({ report, filters, from, to }: {
  report: ReturnType<typeof buildPrivateReport>; filters: Filters; from?: string; to?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(filters);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const { paletteName, setPalette } = useSettings();
  const href = (next: Filters, start?: string, end?: string) => {
    const params = new URLSearchParams({ range: "custom", descendants: next.descendants ? "1" : "0" });
    if (start) params.set("from", start);
    if (end) params.set("to", end);
    for (const dimension of dimensions) if (next[dimension]) params.set(dimension, next[dimension]!);
    return `/?${params}`;
  };
  const stats = {
    totalTokens: report.totalTokens, totalCost: report.cost.reported + report.cost.estimated + report.cost.unclassified,
    inputTokens: report.tokens.input, outputTokens: report.tokens.output, reasoningTokens: report.tokens.reasoning,
    cacheReadTokens: report.tokens.cacheRead, cacheWriteTokens: report.tokens.cacheWrite,
    sessionCount: report.sessionCount, activeDays: report.contributions.length,
  };
  const rangeHref = (range: string) => {
    const url = new URL(href(filters), "http://localhost");
    url.searchParams.set("range", range);
    return `${url.pathname}${url.search}`;
  };
  return <div className={styles.stack}>
    <form className={styles.panel} onSubmit={event => {
      event.preventDefault();
      const dates = new FormData(event.currentTarget);
      router.push(href(draft, String(dates.get("from") ?? ""), String(dates.get("to") ?? "")));
    }}>
      <h2>Usage filters</h2>
      <nav className={styles.actions} aria-label="Date range presets">
        <a href={rangeHref("today")}>Today</a><a href={rangeHref("week")}>Last 7 days</a>
        <a href={rangeHref("month")}>Last 30 days</a><a href={rangeHref("all")}>All time</a>
      </nav>
      <div className={styles.filters}>
        {dimensions.map(dimension => <Filter key={JSON.stringify([
          dimension, dimension === "session" || dimension === "worktree" ? draft.repository : null,
          dimension === "session" ? draft.worktree : null,
        ])}
          label={labels[dimension]} options={report.facets[dimension]} value={draft[dimension] ?? ""}
          onChange={value => setDraft(current => {
            const next = { ...current, [dimension]: value };
            if (dimension === "repository") delete next.worktree;
            if (dimension === "repository" || dimension === "worktree") delete next.session;
            return next;
          })} />)}
        <label>From (UTC)<input type="date" name="from" defaultValue={from} /></label>
        <label>Through (UTC)<input type="date" name="to" defaultValue={to} /></label>
      </div>
      <div className={styles.actions}>
        <label><input type="checkbox" checked={draft.descendants} onChange={event => {
          const descendants = event.currentTarget.checked;
          setDraft(current => ({ ...current, descendants }));
        }} /> Include subagents of selected session</label>
        <button type="submit">Apply filters</button><Link href="/" prefetch={false}>Reset filters</Link>
      </div>
    </form>
    <section className={`${styles.panel} ${styles.totals}`} aria-label="Filtered totals">
      <div>Tokens<strong data-testid="total-tokens">{stats.totalTokens.toLocaleString("en-US")}</strong></div>
      <div>Sessions<strong>{stats.sessionCount}</strong></div>
      <div>Estimated API-equivalent<strong>{formatCurrency(report.cost.estimated)}</strong></div>
      <div>Source-reported cost<strong>{formatCurrency(report.cost.reported)}</strong></div>
      {report.cost.unclassified > 0 && <div>Unclassified cost<strong>{formatCurrency(report.cost.unclassified)}</strong></div>}
      <p>Reported and estimated amounts do not represent subscription bills.</p>
    </section>
    <TokenBreakdown stats={stats} />
    {report.contributions.length === 0 && <p>No usage matches your filters.</p>}
    <ProfileContributionGraph contributions={report.contributions} rangeStart={from} rangeEnd={to}
      view={view} onViewChange={setView} paletteName={paletteName} onPaletteChange={setPalette} showBreakdown />
    <ProfileUsageChart contributions={report.contributions} rangeStart={from} rangeEnd={to}
      description="Filtered usage and combined source-reported and estimated cost." />
    <section className={styles.panel}><h2>Models</h2>
      <ProfileModels models={report.modelUsage.map(model => model.model)} modelUsage={report.modelUsage} />
    </section>
    {filters.session && <section className={styles.panel}>
      <h2>Subagents</h2>
      {report.subagents.length ? <ul className={styles.subagents}>{report.subagents.map(row => <li key={row.session}>
        <a href={href({ ...filters, session: row.session }, from, to)}>{row.client} · {row.session.slice(0, 10)}</a>
        {" — "}{row.tokens.toLocaleString("en-US")} tokens · {formatCurrency(row.cost)}
      </li>)}</ul> : <p>No subagent usage in this selection.</p>}
    </section>}
  </div>;
}
