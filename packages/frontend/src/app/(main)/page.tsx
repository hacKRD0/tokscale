import { getSession } from "@/lib/auth/session";
import { viewerCredentials } from "@/lib/auth/viewerPassword";
import { buildPrivateReport, dimensions, type Filters } from "@/lib/privateUsage/report";
import { readPrivateUsage, readSessionLinks } from "@/lib/privateUsage/store";
import { usageDay } from "@/lib/privateUsage/schema";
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
  const heading = <><h1>Usage Ledger</h1><p>Private development analytics based on Tokscale. <a href="https://github.com/hacKRD0/tokscale/tree/private-analytics" rel="noreferrer">Source code</a></p></>;
  if (!owner) {
    return <main className={styles.shell}>{heading}
      <form className={`${styles.panel} ${styles.login}`} method="post" action="/api/auth/login">
        <h2>Sign in</h2>
        {params.login === "invalid" && <p role="alert">Incorrect username or password.</p>}
        {params.login === "limited" && <p role="alert">Too many sign-in attempts. Try again in a minute.</p>}
        {!config && <p>Viewer login has not been configured yet.</p>}
        <label>Username<input name="username" autoComplete="username" maxLength={64} required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
        <button type="submit" disabled={!config}>Sign in</button>
      </form>
    </main>;
  }
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const offset = params.range === "today" ? 0 : params.range === "week" ? 6 : 29;
  now.setUTCDate(now.getUTCDate() - offset);
  const hasRange = params.range === "custom";
  const from = params.range === "all" ? undefined : hasRange ? day(params.from) : now.toISOString().slice(0, 10);
  const to = params.range === "all" ? undefined : hasRange ? day(params.to) : today;
  const filters: Filters = { descendants: params.descendants !== "0" };
  for (const dimension of dimensions) {
    const value = params[dimension];
    if (typeof value === "string" && value.length <= 200) filters[dimension] = value;
  }

  const [rows, links] = await Promise.all([
    readPrivateUsage(owner.id, from, to),
    filters.session && filters.descendants ? readSessionLinks(owner.id, filters.device) : undefined,
  ]);
  const report = buildPrivateReport(rows, filters, links);
  return <main className={styles.shell}>
    <header className={styles.header}>
      <div>{heading}</div>
      <form method="post" action="/api/auth/logout"><button type="submit">Sign out</button></form>
    </header>
    <UsageDashboard report={report} filters={filters} from={from} to={to} />
  </main>;
}
