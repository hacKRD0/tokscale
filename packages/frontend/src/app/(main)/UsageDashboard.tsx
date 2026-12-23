"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  DEFAULT_MODEL_RANK_BY, getContributionDayForDate, getFavoriteModel, ModelIdentity, ModelRankToggle,
  ProfileContributionBreakdown, ProfileContributionGraph, ProfileDevices, ProfileModels, ProfileTabBar,
  ProfileUsageChart, TokenBreakdown, type ModelRankBy, type ProfileTab,
} from "@/components/profile";
import { DateInput, DateSeparator } from "@/components/leaderboard/RankingUI";
import { dimensions, type buildPrivateReport, type Choice, type Dimension, type Filters } from "@/lib/privateUsage/report";
import { formatCurrency, formatTokenCount } from "@/lib/utils";
import { useSettings } from "@/lib/useSettings";
import { Select } from "@/components/ui/Select";
import { PROFILE_PERIODS, PROFILE_PERIOD_LABELS, type ProfilePeriod } from "@/lib/reportingPeriods";
import { parseProfileCustomRange } from "@/lib/profileCustomRange";
import { formatDateRange } from "@/components/explore/format";
import { ProfileMetadataList } from "@/components/profile/ProfileMetadataList";
import type { DailyContribution } from "@/lib/types";
import styles from "./usage.module.css";

const labels: Record<Dimension, string> = {
  repository: "Repository", worktree: "Worktree", session: "Session", device: "Device",
  client: "Client", provider: "Provider", model: "Model", variant: "Variant",
};
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 3 });
type Period = ProfilePeriod | "today";
const periods: Period[] = ["all", "today", ...PROFILE_PERIODS.slice(1)];
const primaryDimensions: Dimension[] = ["repository", "provider", "model"];
const advancedDimensions = dimensions.filter(dimension => !primaryDimensions.includes(dimension));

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
    {searching && <input className={styles.searchInput} type="search" aria-label={`Search ${label.toLowerCase()} choices`}
      value={query} onChange={event => setQuery(event.currentTarget.value)} />}
    <Select id={id} aria-label={label} value={value} disabled={disabled}
      className={`${styles.select} ${value ? styles.selectActive : ""}`}
      placeholder={options.find(option => option.value === value)?.label ?? "Selected"}
      options={[{ value: "", label: allLabel }, ...shown]}
      onChange={next => { setQuery(""); setSearching(false); onChange(next); }} />
  </div>;
}

interface UsageDashboardProps {
  report: ReturnType<typeof buildPrivateReport>; filters: Filters; period: Period; from?: string; to?: string; today: string;
  breakdownDate?: string; outsideContribution?: DailyContribution;
}

export function UsageDashboard(props: UsageDashboardProps) {
  const [tab, setTab] = useState<ProfileTab>("activity");
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [rankBy, setRankBy] = useState<ModelRankBy>(DEFAULT_MODEL_RANK_BY);
  const [advanced, setAdvanced] = useState(false);
  const { period, from, to } = props;
  return <DashboardContent key={JSON.stringify([period, from, to])} {...props}
    tab={tab} setTab={setTab} view={view} setView={setView} advanced={advanced} setAdvanced={setAdvanced}
    rankBy={rankBy} setRankBy={setRankBy} />;
}

function DashboardContent({ report, filters, period, from, to, today, breakdownDate, outsideContribution,
  tab, setTab, view, setView, advanced, setAdvanced, rankBy, setRankBy }: UsageDashboardProps & {
  tab: ProfileTab; setTab: (tab: ProfileTab) => void;
  view: "2d" | "3d"; setView: (view: "2d" | "3d") => void;
  advanced: boolean; setAdvanced: (open: boolean) => void;
  rankBy: ModelRankBy; setRankBy: (metric: ModelRankBy) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [customOpen, setCustomOpen] = useState(period === "custom");
  const [start, setStart] = useState(from ?? "");
  const [end, setEnd] = useState(to ?? "");
  const customRange = parseProfileCustomRange(start, end);
  const customId = useId();
  const advancedId = useId();
  const advancedCount = advancedDimensions.filter(dimension => filters[dimension]).length + Number(!filters.descendants);
  const worktrees = new Set<string>();
  const sessions = new Set<string>();
  for (const [repository, worktree, session] of report.workspaceChoices) {
    if (filters.repository && repository !== filters.repository) continue;
    worktrees.add(worktree);
    if (!filters.worktree || worktree === filters.worktree) sessions.add(session);
  }
  const { paletteName, setPalette } = useSettings();
  const href = (next: Filters, range: Period, start?: string, end?: string, detail = breakdownDate) => {
    const params = new URLSearchParams({ range, descendants: next.descendants ? "1" : "0" });
    if (range === "custom" && start && end) {
      params.set("from", start);
      params.set("to", end);
    }
    if (detail) params.set("breakdown", detail);
    for (const dimension of dimensions) if (next[dimension]) params.set(dimension, next[dimension]!);
    return `/?${params}`;
  };
  function navigate(next: Filters, range = period, start = from, end = to, detail = breakdownDate) {
    startTransition(() => router.push(href(next, range, start, end, detail), { scroll: false }));
  }
  function renderFilter(dimension: Dimension) {
    const options = dimension === "worktree" ? report.facets.worktree.filter(option => worktrees.has(option.value)) :
      dimension === "session" ? report.facets.session.filter(option => sessions.has(option.value)) : report.facets[dimension];
    return <Filter key={dimension} label={labels[dimension]} options={options} value={filters[dimension] ?? ""}
      disabled={pending} onChange={value => {
        const next = { ...filters, [dimension]: value };
        if (dimension === "repository") delete next.worktree;
        if (dimension === "repository" || dimension === "worktree") delete next.session;
        navigate(next);
      }} />;
  }
  const latest = report.contributions.at(-1)?.date;
  // Match the upstream lifetime chart's recent-year view; lifetime totals and
  // the device table still cover the entire selected range.
  const chartEnd = to ?? (latest && latest < today ? latest : today);
  const yearStart = new Date(`${chartEnd}T00:00:00Z`);
  yearStart.setUTCDate(yearStart.getUTCDate() - 364);
  const chartStart = from ?? yearStart.toISOString().slice(0, 10);
  const activeDate = breakdownDate ?? latest ?? chartEnd;
  const breakdown = outsideContribution ?? getContributionDayForDate(report.contributions, activeDate);
  const chartSelectedDate = activeDate >= chartStart && activeDate <= chartEnd ? activeDate : null;
  const breakdownId = useId();
  const favorite = getFavoriteModel(report.modelUsage, rankBy);
  const stats = {
    totalTokens: report.totalTokens, totalCost: report.cost.reported + report.cost.estimated + report.cost.unclassified,
    inputTokens: report.tokens.input, outputTokens: report.tokens.output, reasoningTokens: report.tokens.reasoning,
    cacheReadTokens: report.tokens.cacheRead, cacheWriteTokens: report.tokens.cacheWrite,
    sessionCount: report.sessionCount, activeDays: report.contributions.length,
  };
  return <div className={styles.stack}>
    <section className={`${styles.panel} ${styles.totals}`} aria-label="Filtered totals">
      <div>Tokens<strong data-testid="total-tokens" title={stats.totalTokens.toLocaleString("en-US")}>{compact.format(stats.totalTokens)}</strong></div>
      <div>Estimated API-equivalent<strong>{formatCurrency(report.cost.estimated)}</strong></div>
      <div>Source-reported cost<strong>{formatCurrency(report.cost.reported)}</strong></div>
      <div>Sessions<strong title={stats.sessionCount.toLocaleString("en-US")}>{compact.format(stats.sessionCount)}</strong></div>
      {report.cost.unclassified > 0 && <div>Unclassified cost<strong>{formatCurrency(report.cost.unclassified)}</strong></div>}
      <p>Reported and estimated amounts do not represent subscription bills.</p>
    </section>
    <section className={styles.panel} aria-label="Usage filters" aria-busy={pending}>
      <div className={styles.toolbar}>
        <div className={styles.periods} role="group" aria-label="Date range presets">
          {periods.filter(value => value !== "custom").map(value => <button key={value} className={styles.button} type="button" disabled={pending}
            aria-pressed={period === value} onClick={() => { setCustomOpen(false); navigate(filters, value); }}>
            {value === "today" ? "Today" : PROFILE_PERIOD_LABELS[value]}
          </button>)}
          <button type="button" className={styles.button} disabled={pending} data-selected={period === "custom"}
            aria-expanded={customOpen} aria-controls={customId} onClick={() => setCustomOpen(!customOpen)}>Custom</button>
        </div>
        <ProfileTabBar className={styles.tabs} activeTab={tab} onTabChange={setTab} />
      </div>
      <p className={styles.range} aria-live="polite"><strong>Selected range:</strong>{" "}
        {from && to ? `${formatDateRange(from, to)} (Denver time)` : "All time (Denver time)"}
      </p>
      {customOpen && <form id={customId} className={styles.actions} aria-label="Custom date range (Denver time)" onSubmit={event => {
        event.preventDefault();
        if (customRange.range) navigate(filters, "custom", customRange.range.start, customRange.range.end);
      }}>
        <label>Start date (Denver time) <DateInput type="date" value={start} max={end || undefined} required onChange={event => setStart(event.target.value)} /></label>
        <DateSeparator aria-hidden>–</DateSeparator>
        <label>End date (Denver time) <DateInput type="date" value={end} min={start || undefined} required onChange={event => setEnd(event.target.value)} /></label>
        <button type="submit" className={`${styles.button} ${styles.apply}`} disabled={pending || !customRange.range}>Apply</button>
        {customRange.error && <p role="alert">{customRange.error}</p>}
      </form>}
      <div className={`${styles.filters} ${styles.primaryFilters}`}>{primaryDimensions.map(renderFilter)}</div>
      <div className={styles.actions}>
        <button type="button" className={styles.button} aria-expanded={advanced} aria-controls={advancedId}
          onClick={() => setAdvanced(!advanced)}>Advanced filters{advancedCount ? ` (${advancedCount})` : ""}</button>
        <button type="button" className={`${styles.button} ${styles.reset}`} disabled={pending} onClick={() => {
          setAdvanced(false);
          setCustomOpen(false);
          setStart(from ?? "");
          setEnd(to ?? "");
          navigate({ descendants: true }, "month", undefined, undefined, "");
        }}>Reset</button>
      </div>
      {advanced && <div id={advancedId} className={styles.advanced}>
        <div className={styles.filters}>{advancedDimensions.map(renderFilter)}</div>
        <label><input type="checkbox" checked={filters.descendants} disabled={pending}
          onChange={event => navigate({ ...filters, descendants: event.currentTarget.checked })} /> Include subagents of selected session</label>
      </div>}
      <span role="status">{pending ? "Updating usage…" : ""}</span>
    </section>
    {tab === "activity" ? <section role="tabpanel" id="tabpanel-activity" aria-labelledby="tab-activity" className={styles.stack}>
      {report.contributions.length === 0 && <p>No usage matches your filters.</p>}
      <div className={styles.dashboard}>
        <div className={styles.column}>
          {breakdown && <ProfileContributionBreakdown day={breakdown} id={breakdownId} paletteName={paletteName}
            headerControls={<label className={styles.breakdownDate}>Breakdown date (Denver time)
              <DateInput type="date" value={activeDate} max={today} onChange={event => {
                const date = event.currentTarget.value;
                if (date && date <= today) navigate(filters, period, from, to, date);
              }} />
              {chartSelectedDate === null && <span>Outside the chart range</span>}
            </label>} />}
          <ProfileContributionGraph contributions={report.contributions} rangeStart={chartStart} rangeEnd={chartEnd}
            view={view} onViewChange={setView} paletteName={paletteName} onPaletteChange={setPalette}
            breakdownId={breakdownId} selectedDate={chartSelectedDate} onSelectedDateChange={date => {
              if (date) navigate(filters, period, from, to, date);
            }}
            persistentSelection showBreakdown={false} />
        </div>
        <div className={styles.column}>
          <TokenBreakdown stats={stats} />
          <ProfileUsageChart contributions={report.contributions} rangeStart={chartStart} rangeEnd={chartEnd}
            description="Filtered model usage by provider. The cost view includes source-reported and estimated amounts." />
          <section className={`${styles.panel} ${styles.insights}`}>
            <div className={styles.insightsHeading}><h2>Usage details</h2>
              <ModelRankToggle label="Rank by" ariaLabel="Rank top model by" value={rankBy} onChange={setRankBy} />
            </div>
            <dl className={styles.details}>
              <div><dt>Top model · selected range</dt><dd>{favorite ? <>
                <ModelIdentity model={favorite.model} wrapOnMobile emphasize />
                <span className={styles.rankMeta}>
                  {rankBy === "cost" ? formatCurrency(favorite.cost) : `${formatTokenCount(favorite.tokens)} tokens`}
                  {favorite.share !== null && ` · ${favorite.share.toFixed(1)}%`}
                </span>
              </> : "—"}</dd></div>
            </dl>
            {report.clients.length > 0 && <ProfileMetadataList label="Clients" items={report.clients} />}
            {report.providers.length > 0 && <ProfileMetadataList label="Providers" items={report.providers} />}
          </section>
        </div>
      </div>
    {filters.session && <section className={styles.panel}>
      <h2>Subagents</h2>
      {report.subagents.length ? <ul className={styles.subagents}>{report.subagents.map(row => <li key={row.session}>
        <Link href={href({ ...filters, session: row.session }, period, from, to)} prefetch={false}>{row.client} · {row.session.slice(0, 10)}</Link>
        {" — "}<span title={row.tokens.toLocaleString("en-US")}>{formatTokenCount(row.tokens)} tokens</span> · {formatCurrency(row.cost)}
      </li>)}</ul> : <p>No subagent usage in this selection.</p>}
    </section>}
      <ProfileDevices devices={report.devices} heading="Devices · filtered usage"
        description="Per-device totals include any copied history on that device and may add up to more than the combined total." />
    </section> : <section role="tabpanel" id="tabpanel-models" aria-labelledby="tab-models" className={styles.panel}>
      <ProfileModels models={report.modelUsage.map(model => model.model)} modelUsage={report.modelUsage}
        rankBy={rankBy} onRankByChange={setRankBy} />
    </section>}
  </div>;
}
