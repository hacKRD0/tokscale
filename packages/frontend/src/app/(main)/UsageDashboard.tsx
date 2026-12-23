"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  getContributionDayForDate, ModelIdentity, ProfileContributionBreakdown, ProfileContributionGraph,
  ProfileDevices, ProfileModels, ProfileTabBar, ProfileUsageChart, TokenBreakdown, type ProfileTab,
} from "@/components/profile";
import { DateInput, DateSeparator } from "@/components/leaderboard/RankingUI";
import { dimensions, type buildPrivateReport, type Choice, type Dimension, type Filters } from "@/lib/privateUsage/report";
import { formatCurrency, formatTokenCount } from "@/lib/utils";
import { useSettings } from "@/lib/useSettings";
import { Select } from "@/components/ui/Select";
import { PROFILE_PERIODS, PROFILE_PERIOD_LABELS, type ProfilePeriod } from "@/lib/reportingPeriods";
import { parseProfileCustomRange } from "@/lib/profileCustomRange";
import styles from "./usage.module.css";

const labels: Record<Dimension, string> = {
  repository: "Repository", worktree: "Worktree", session: "Session", device: "Device",
  client: "Client", provider: "Provider", model: "Model", variant: "Variant",
};
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 3 });
type Period = ProfilePeriod | "today";
const periods: Period[] = ["all", "today", ...PROFILE_PERIODS.slice(1)];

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
    <Select id={id} aria-label={label} value={value} disabled={disabled} className={styles.select}
      placeholder={options.find(option => option.value === value)?.label ?? "Selected"}
      options={[{ value: "", label: allLabel }, ...shown]}
      onChange={next => { setQuery(""); setSearching(false); onChange(next); }} />
  </div>;
}

interface UsageDashboardProps {
  report: ReturnType<typeof buildPrivateReport>; filters: Filters; period: Period; from?: string; to?: string; today: string;
}

export function UsageDashboard(props: UsageDashboardProps) {
  const [tab, setTab] = useState<ProfileTab>("activity");
  const [view, setView] = useState<"2d" | "3d">("2d");
  const { filters, period, from, to } = props;
  return <DashboardContent key={JSON.stringify([filters, period, from, to])} {...props}
    tab={tab} setTab={setTab} view={view} setView={setView} />;
}

function DashboardContent({ report, filters, period, from, to, today, tab, setTab, view, setView }: UsageDashboardProps & {
  tab: ProfileTab; setTab: (tab: ProfileTab) => void;
  view: "2d" | "3d"; setView: (view: "2d" | "3d") => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [draft, setDraft] = useState(filters);
  const [draftPeriod, setDraftPeriod] = useState(period);
  const [start, setStart] = useState(from ?? "");
  const [end, setEnd] = useState(to ?? "");
  const customRange = parseProfileCustomRange(start, end);
  const worktrees = new Set<string>();
  const sessions = new Set<string>();
  for (const [repository, worktree, session] of report.workspaceChoices) {
    if (draft.repository && repository !== draft.repository) continue;
    worktrees.add(worktree);
    if (!draft.worktree || worktree === draft.worktree) sessions.add(session);
  }
  const { paletteName, setPalette } = useSettings();
  const href = (next: Filters, range: Period, start?: string, end?: string) => {
    const params = new URLSearchParams({ range, descendants: next.descendants ? "1" : "0" });
    if (range === "custom" && start && end) {
      params.set("from", start);
      params.set("to", end);
    }
    for (const dimension of dimensions) if (next[dimension]) params.set(dimension, next[dimension]!);
    return `/?${params}`;
  };
  const latest = report.contributions.at(-1)?.date;
  // Match the upstream lifetime chart's recent-year view; lifetime totals and
  // the device table still cover the entire selected range.
  const chartEnd = to ?? (latest && latest < today ? latest : today);
  const yearStart = new Date(`${chartEnd}T00:00:00Z`);
  yearStart.setUTCDate(yearStart.getUTCDate() - 364);
  const chartStart = from ?? yearStart.toISOString().slice(0, 10);
  const activeDate = selectedDay ?? latest ?? chartEnd;
  const breakdown = getContributionDayForDate(report.contributions, activeDate);
  const breakdownId = useId();
  const favorite = report.modelUsage.reduce<(typeof report.modelUsage)[number] | undefined>(
    (best, model) => !best || model.tokens > best.tokens ? model : best, undefined,
  );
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
    <ProfileTabBar activeTab={tab} onTabChange={setTab} />
    <form className={styles.panel} aria-busy={pending} onSubmit={event => {
      event.preventDefault();
      if (draftPeriod === "custom" && !customRange.range) return;
      startTransition(() => router.push(href(draft, draftPeriod, start, end), { scroll: false }));
    }}>
      <h2>Usage filters</h2>
      <div className={styles.periods} role="group" aria-label="Date range presets">
        {periods.map(value => <button key={value} className={styles.button} type="button" disabled={pending}
          aria-pressed={draftPeriod === value} onClick={() => setDraftPeriod(value)}>
          {value === "today" ? "Today" : PROFILE_PERIOD_LABELS[value]}
        </button>)}
      </div>
      {draftPeriod === "custom" && <div className={styles.actions} role="group" aria-label="Custom date range (UTC)">
        <label>Start date (UTC) <DateInput type="date" value={start} max={end || undefined} required onChange={event => setStart(event.target.value)} /></label>
        <DateSeparator aria-hidden>–</DateSeparator>
        <label>End date (UTC) <DateInput type="date" value={end} min={start || undefined} required onChange={event => setEnd(event.target.value)} /></label>
        {customRange.error && <p role="alert">{customRange.error}</p>}
      </div>}
      <div className={styles.filters}>
        {dimensions.map(dimension => <Filter key={JSON.stringify([
          dimension, dimension === "session" || dimension === "worktree" ? draft.repository : null,
          dimension === "session" ? draft.worktree : null,
        ])}
          label={labels[dimension]} options={dimension === "worktree" ? report.facets.worktree.filter(option => worktrees.has(option.value)) :
            dimension === "session" ? report.facets.session.filter(option => sessions.has(option.value)) : report.facets[dimension]}
          value={draft[dimension] ?? ""}
          disabled={pending} onChange={value => {
            const next = { ...draft, [dimension]: value };
            if (dimension === "repository") delete next.worktree;
            if (dimension === "repository" || dimension === "worktree") delete next.session;
            setDraft(next);
          }} />)}
      </div>
      <div className={styles.actions}>
        <label><input type="checkbox" checked={draft.descendants} disabled={pending}
          onChange={event => setDraft({ ...draft, descendants: event.currentTarget.checked })} /> Include subagents of selected session</label>
        <Link href="/" prefetch={false} onClick={() => {
          setDraft({ descendants: true });
          setDraftPeriod("month");
          setStart("");
          setEnd("");
        }}>Reset filters</Link>
        <button type="submit" className={styles.button} disabled={pending || (draftPeriod === "custom" && !customRange.range)}>Apply filters</button>
      </div>
      <span role="status">{pending ? "Updating usage…" : ""}</span>
    </form>
    {tab === "activity" ? <section role="tabpanel" id="tabpanel-activity" aria-labelledby="tab-activity" className={styles.stack}>
      {report.contributions.length === 0 && <p>No usage matches your filters.</p>}
      <div className={styles.dashboard}>
        <div className={styles.column}>
          <ProfileContributionGraph contributions={report.contributions} rangeStart={chartStart} rangeEnd={chartEnd}
            view={view} onViewChange={setView} paletteName={paletteName} onPaletteChange={setPalette}
            breakdownId={breakdownId} selectedDate={activeDate} onSelectedDateChange={setSelectedDay}
            persistentSelection showBreakdown={false} />
          {breakdown && <ProfileContributionBreakdown day={breakdown} id={breakdownId} paletteName={paletteName} />}
        </div>
        <div className={styles.column}>
          <ProfileUsageChart contributions={report.contributions} rangeStart={chartStart} rangeEnd={chartEnd}
            description="Filtered model usage by provider. The cost view includes source-reported and estimated amounts." />
          <section className={styles.panel}><h2>Usage details</h2>
            <dl className={styles.details}>
              <div><dt>Favorite model</dt><dd>{favorite ? <ModelIdentity model={favorite.model} wrapOnMobile /> : "—"}</dd></div>
              <div><dt>Models</dt><dd>{report.modelUsage.length.toLocaleString("en-US")}</dd></div>
              <div><dt>Active days</dt><dd>{stats.activeDays.toLocaleString("en-US")}</dd></div>
              <div><dt>Devices</dt><dd>{report.devices.length.toLocaleString("en-US")}</dd></div>
            </dl>
            {report.clients.length > 0 && <dl className={styles.metadata}>
              <div><dt>Clients</dt><dd>{report.clients.map(client => <span key={client}>{client}</span>)}</dd></div>
              <div><dt>Providers</dt><dd>{report.providers.map(provider => <span key={provider}>{provider}</span>)}</dd></div>
            </dl>}
          </section>
          <TokenBreakdown stats={stats} />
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
      <ProfileModels models={report.modelUsage.map(model => model.model)} modelUsage={report.modelUsage} />
    </section>}
  </div>;
}
