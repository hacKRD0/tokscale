import { getSession } from "@/lib/auth/session";
import { viewerCredentials } from "@/lib/auth/viewerPassword";
import { buildPrivateReport, dimensions, type Filters } from "@/lib/privateUsage/report";
import { readPrivateUsage, readPrivateUsageUpdatedAt, readSessionLinks } from "@/lib/privateUsage/store";
import { usageDay } from "@/lib/privateUsage/schema";
import { getProfileDateRange, PROFILE_PERIODS, type ProfilePeriod } from "@/lib/reportingPeriods";
import { parseProfileCustomRange } from "@/lib/profileCustomRange";
import { formatUpdatedAt } from "@/components/explore/format";
import { UsageDashboard } from "./UsageDashboard";
import styles from "./usage.module.css";

export const dynamic = "force-dynamic";

function day(value: string | string[] | undefined) {
  const parsed = usageDay.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const config = viewerCredentials();
  const owner = config ? await getSession(config.namespace) : null;
  const heading = <><h1>KRD&apos;s token ledger</h1><p>Private development analytics based on Tokscale. <a href="https://github.com/hacKRD0/tokscale/tree/private-analytics" rel="noreferrer">Source code</a></p></>;
  if (!owner) {
    return <main className={styles.shell}>{heading}
      <form className={`${styles.panel} ${styles.login}`} method="post" action="/api/auth/login">
        <h2>Sign in</h2>
        {params.login === "invalid" && <p role="alert">Incorrect username or password.</p>}
        {params.login === "limited" && <p role="alert">Too many sign-in attempts. Try again in a minute.</p>}
        {!config && <p>Viewer login has not been configured yet.</p>}
        <label>Username<input name="username" autoComplete="username" maxLength={64} required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
        <button type="submit" disabled={!config} className={styles.button}>Sign in</button>
      </form>
    </main>;
  }
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const custom = parseProfileCustomRange(day(params.from), day(params.to)).range;
  const validPeriod = PROFILE_PERIODS.find(period => period === params.range);
  const period: ProfilePeriod | "today" = params.range === "today" ? "today" :
    validPeriod === "custom" && !custom ? "month" : validPeriod ?? "month";
  const range = period === "today" ? { start: today, end: today } : getProfileDateRange(period, now, custom);
  const from = range?.start;
  const to = range?.end;
  const requestedDay = day(params.breakdown);
  const breakdownDate = requestedDay && requestedDay <= today ? requestedDay : undefined;
  const outsideRange = breakdownDate && ((from && breakdownDate < from) || (to && breakdownDate > to));
  const filters: Filters = { descendants: params.descendants !== "0" };
  for (const dimension of dimensions) {
    const value = params[dimension];
    if (typeof value === "string" && value.length <= 200) filters[dimension] = value;
  }

  const [rows, links, updatedAt, breakdownRows] = await Promise.all([
    readPrivateUsage(owner.id, from, to),
    filters.session && filters.descendants ? readSessionLinks(owner.id, filters.device) : undefined,
    readPrivateUsageUpdatedAt(owner.id),
    outsideRange ? readPrivateUsage(owner.id, breakdownDate, breakdownDate) : undefined,
  ]);
  const updatedIso = updatedAt?.toISOString() ?? null;
  const report = buildPrivateReport(rows, filters, links);
  const outsideContribution = breakdownRows ? buildPrivateReport(breakdownRows, filters, links).contributions[0] : undefined;
  return <main className={styles.shell}>
    <header className={styles.header}>
      <div>{heading}<p className={styles.updated}>Updated at {updatedIso ? <time dateTime={updatedIso}>
        {formatUpdatedAt(updatedIso)}
      </time> : "— No submissions yet"}</p></div>
      <form method="post" action="/api/auth/logout"><button type="submit" className={styles.button}>Sign out</button></form>
    </header>
    <UsageDashboard report={report} filters={filters} period={period} from={from} to={to} today={today}
      breakdownDate={breakdownDate} outsideContribution={outsideContribution} />
  </main>;
}
