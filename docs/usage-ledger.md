# Usage Ledger

Usage Ledger is a private dashboard based on Tokscale. It uses Tokscale's Rust collectors, pricing, Next.js charts, CLI tokens and Drizzle migrations. One shared username and password grants read-only access to the configured owner's metrics. There is no signup or GitHub sign-in. The frontend is AGPL-3.0-only, the CLI and core remain MIT, and the original notices and content licenses are retained. See [frontend licensing](../packages/frontend/LICENSING.md) and [trademarks](../TRADEMARKS.md).

## Local setup

Use Node 24, Bun, the Rust version in `rust-toolchain.toml`, and a dedicated PostgreSQL database. From the checkout:

```sh
bun install --frozen-lockfile
cargo build --locked -p tokscale-cli --bin tokscale
cd packages/frontend
export APP_URL=http://127.0.0.1:3107
export LEDGER_OWNER_ID=<numeric-data-owner-key>
# Set DATABASE_URL, LEDGER_VIEWER_USERNAME and LEDGER_VIEWER_PASSWORD_HASH.
bun run db:migrate
bun scripts/ledger-auth.ts create-owner
bun run dev --hostname 127.0.0.1 --port 3107
```

Use your existing `OWNER_GITHUB_ID` value as `LEDGER_OWNER_ID` to keep previously submitted data and tokens. On a fresh database choose an unused positive integer; there is no associated GitHub account. Generate the password hash by piping your password to `bun scripts/ledger-auth.ts hash-password` from `packages/frontend`. Keep the hash server-side. Changing the username or replacing the hash invalidates existing viewer sessions. The shared username/password cannot issue CLI tokens. The operator can run `bun scripts/ledger-auth.ts issue-token 'My laptop'` from `packages/frontend`; keep that output private. From the checkout root use the built binary, not the npm release, to connect:

```sh
export TOKSCALE_API_URL=http://127.0.0.1:3107
# Set TOKSCALE_API_TOKEN securely, or save the token with `tokscale login --token`.
./target/debug/tokscale --no-spinner submit -c opencode --month
```

Omit `-c` to scan all default submission clients. Client and date switches do not filter repositories. Device names are optional via `TOKSCALE_DEVICE_NAME`. The fork has its own `usage-ledger` config directory and binding to the exact destination origin. Private submission reads cached sources and cached pricing by default; set `TOKSCALE_PRIVATE_SYNC_SOURCES=1` explicitly to use upstream online source and price refreshes. Cache the catalogs locally for offline price estimates. Estimates and source-reported usage are not subscription invoices.

After approval only, running `./target/debug/tokscale --no-spinner autosubmit enable --interval 15m` persists the selected origin and configures the native user scheduler. Do not use an ephemeral shell token for scheduled submissions; log in first. There is no server cron.

## Attribution and synchronization

- Usage is aggregated into `America/Denver` session days before upload, including daylight saving time. All devices must use the updated CLI. After upgrading from the UTC version, rerun the CLI against source history on each device: retained UTC aggregates cannot be split at Denver midnight and are excluded from the dashboard to avoid double-counting. Payloads contain five token counters, message counts, cost provenance, client/model dimensions, hashed identities, and optional display names. There are no prompts, replies, session titles, source files, Git remote URLs, or absolute paths in the payload. Repository/worktree basenames and manually set device names can still be identifying.
- A canonicalized Git origin identifies a repository across checkouts; a worktree has a separate ID. OpenCode project metadata and Tokscale's known worktree layout recognition cover many deleted worktrees. Without Git or historical project evidence, attribution falls back to the recorded directory or the unattributed bucket. A worktree moved to a different directory may receive a different ID. Remote changes are not automatically merged.
- Uploads update complete observed session-day snapshots for one device. Unmentioned rows stay in place and an earlier or smaller observation cannot replace a stored row. If the scanner detects unreadable sources, submission skips that client rather than replacing its stored snapshots from an incomplete scan. Downward corrections, deletions and conflicts between two disjoint partial copies of the same session day require explicit reconciliation; this version does not merge individual events or treat local deletions as instructions to delete remote history.
- The all-device view counts one copy of each client/session/day. It chooses the copy with the most messages, then deterministically breaks ties by device ID. Filtering by device shows that device's observation and is therefore not additive across copied histories. Account-level synthesized usage without genuine session IDs is device-scoped for Devin Cloud, Factory Cloud and Warp. Subagent links and model variants depend on what the client records; no session title or task inference is used.

## Scheduled uploads from WSL

A systemd user timer stops when WSL shuts down. To keep uploading with no WSL window open, add a Windows scheduled task after `autosubmit enable --interval 15m --week`, using the managed executable path from the `autosubmit` section of `settings.json`:

```sh
schtasks.exe /Create /F /SC MINUTE /MO 15 /TN "UsageLedger WSL upload" /TR "conhost.exe --headless wsl.exe -d <distro> -u <user> -e /usr/bin/env TOKSCALE_PRIVATE_SYNC_SOURCES=1 <managed-executable> autosubmit run"
```

Windows skips new tasks on battery power by default, so change that in the task's settings on a laptop. The task runs only while you are signed in to Windows and the machine is awake. Re-run `autosubmit enable` from a newly built binary after CLI changes; pushing to Git updates the dashboard but not installed CLIs.

## Vercel and Neon

The hosted project is connected to the fork, with `private-analytics` as its production branch. Pushes to that branch deploy the dashboard automatically. Migrations are not run by the deployment, so apply schema changes to the production database before pushing them.

Use the Next.js framework, monorepo root directory `packages/frontend` with access to files outside that directory, Node 24, `bun install --frozen-lockfile`, and `bun run next build`. The repository pins the function region to `iad1` for Neon AWS `us-east-1`. Keep the build environment separate from application data. The deployment does not run database migrations during builds.

Set `DATABASE_URL` to the **pooled** Neon URL for the target app environment. Set `DATABASE_URL_UNPOOLED` locally or in a migration job, then run `bun run db:migrate` from `packages/frontend` against that direct endpoint before promoting the app. Use distinct databases or Neon branches for dev/preview and production. Keep the viewer password hash and database credentials in encrypted environment variables. Set `APP_URL` to the exact HTTPS application origin, `LEDGER_OWNER_ID` to the numeric data owner key, and `LEDGER_VIEWER_USERNAME` and `LEDGER_VIEWER_PASSWORD_HASH` to the single shared login configuration.

With Vercel Authentication set to **All Deployments**, invited viewers must pass both the Vercel gate and the app's shared login. If viewers should use only the app login on a production origin, choose that change to platform protection explicitly before sharing it. When platform protection covers CLI routes, configure a machine access policy before enabling the scheduler.

The receiver caps each JSON request at 3 MB, below Vercel Functions' 4.5 MB body limit. The CLI sends bounded replayable batches. On the Vercel Hobby and Neon Free plans, verify usage remains within the current allowances; a 15-minute client schedule represents up to 2,880 runs per 30 days per continuously running device, with potentially multiple requests per run. Initial backfills should be verified separately from recurring scans. Neither subscription billing nor external telemetry is required by the private dashboard.
