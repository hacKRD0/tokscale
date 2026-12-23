"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ProfileContributionGraph, ProfileModels, ProfileUsageChart, TokenBreakdown } from "@/components/profile";
import { dimensions, type buildPrivateReport, type Choice, type Dimension, type Filters } from "@/lib/privateUsage/report";
import { formatCurrency } from "@/lib/utils";
import { useSettings } from "@/lib/useSettings";
import { Select } from "@/components/ui/Select";
import styles from "./usage.module.css";

const labels: Record<Dimension, string> = {
  repository: "Repository", worktree: "Worktree", session: "Session", device: "Device",
  client: "Client", provider: "Provider", model: "Model", variant: "Variant",
};

function Filter({ label, options, value, disabled, onChange }: {
  label: string; options: Choice[]; value: string; disabled: boolean; onChange: (value: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const allLabel = label === "Repository" ? "All repositories" : `All ${label.toLowerCase()}s`;
  const shown = options.filter(option => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className={styles.filter}>
    <div className={styles.filterHeading}>
      <label htmlFor={id}>{label}</label>
      {options.length > 10 && <button type="button" className={styles.searchToggle} aria-expanded={searching}
        aria-label={`Search ${label.toLowerCase()}`} onClick={() => {
          setSearching(!searching);
          setQuery("");
        }}>Search</button>}
    </div>
    {searching && <input type="search" aria-label={`Search ${label.toLowerCase()} choices`}
      value={query} onChange={event => setQuery(event.currentTarget.value)} />}
    <Select id={id} aria-label={label} value={value} disabled={disabled} className={styles.select}
      placeholder={options.find(option => option.value === value)?.label ?? "Selected"}
      options={[{ value: "", label: allLabel }, ...shown]}
      onChange={next => { setQuery(""); setSearching(false); onChange(next); }} />
  </div>;
}

export function UsageDashboard({ report, filters, from, to }: {
  report: ReturnType<typeof buildPrivateReport>; filters: Filters; from?: string; to?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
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
  function apply(next: Filters, start = from, end = to) {
    startTransition(() => router.push(href(next, start, end), { scroll: false }));
  }
  return <div className={styles.stack}>
    <section className={styles.panel} aria-busy={pending}>
      <h2>Usage filters</h2>
      <nav className={styles.actions} aria-label="Date range presets">
        <a href={rangeHref("today")}>Today</a><a href={rangeHref("week")}>Last 7 days</a>
        <a href={rangeHref("month")}>Last 30 days</a><a href={rangeHref("all")}>All time</a>
      </nav>
      <div className={styles.filters}>
        {dimensions.map(dimension => <Filter key={JSON.stringify([
          dimension, dimension === "session" || dimension === "worktree" ? filters.repository : null,
          dimension === "session" ? filters.worktree : null,
        ])}
          label={labels[dimension]} options={report.facets[dimension]} value={filters[dimension] ?? ""}
          disabled={pending} onChange={value => {
            const next = { ...filters, [dimension]: value };
            if (dimension === "repository") delete next.worktree;
            if (dimension === "repository" || dimension === "worktree") delete next.session;
            apply(next);
          }} />)}
      </div>
      <div className={styles.actions}>
        <label><input type="checkbox" checked={filters.descendants} disabled={pending}
          onChange={event => apply({ ...filters, descendants: event.currentTarget.checked })} /> Include subagents of selected session</label>
        <Link href="/" prefetch={false}>Reset filters</Link>
      </div>
      <form className={styles.actions} key={`${from}:${to}`} onSubmit={event => {
        event.preventDefault();
        const dates = new FormData(event.currentTarget);
        apply(filters, String(dates.get("from") ?? ""), String(dates.get("to") ?? ""));
      }}>
        <label>From (UTC) <input type="date" name="from" defaultValue={from} /></label>
        <label>Through (UTC) <input type="date" name="to" defaultValue={to} /></label>
        <button type="submit" disabled={pending}>Apply dates</button>
      </form>
      <span role="status">{pending ? "Updating usage…" : ""}</span>
    </section>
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
