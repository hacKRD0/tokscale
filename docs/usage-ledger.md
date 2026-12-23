# Usage Ledger

Usage Ledger is a private dashboard based on Tokscale. It uses Tokscale's Rust collectors, pricing, Next.js charts, GitHub device flow and Drizzle migrations. The frontend is AGPL-3.0-only, the CLI and core remain MIT, and the original notices and content licenses are retained. See [frontend licensing](../packages/frontend/LICENSING.md) and [trademarks](../TRADEMARKS.md).

## Local setup

Use Node 24, Bun, the Rust version in `rust-toolchain.toml`, and a dedicated PostgreSQL database. From the checkout:

```sh
bun install --frozen-lockfile
cargo build --locked -p tokscale-cli --bin tokscale
cd packages/frontend
export APP_URL=http://127.0.0.1:3107
export OWNER_GITHUB_ID=<numeric-github-account-id>
# Set DATABASE_URL, GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET locally.
bun run db:migrate
bun run dev --hostname 127.0.0.1 --port 3107
```

Register the GitHub callback at `${APP_URL}/api/auth/github/callback`. From the checkout root use the built binary, not the npm release, to connect:

```sh
export TOKSCALE_API_URL=http://127.0.0.1:3107
./target/debug/tokscale --no-spinner login
./target/debug/tokscale --no-spinner submit -c opencode --month
```

Omit `-c` to scan all default submission clients. Client and date switches do not filter repositories. Device names are optional via `TOKSCALE_DEVICE_NAME`. The fork has its own `usage-ledger` config directory and binding to the exact destination origin. Private submission reads cached sources and cached pricing by default; set `TOKSCALE_PRIVATE_SYNC_SOURCES=1` explicitly to use upstream online source and price refreshes. Cache the catalogs locally for offline price estimates. Estimates and source-reported usage are not subscription invoices.

After approval only, running `./target/debug/tokscale --no-spinner autosubmit enable --interval 15m` persists the selected origin and configures the native user scheduler. Do not use an ephemeral shell token for scheduled submissions; log in first. There is no server cron.

## Attribution and synchronization

- Usage is aggregated into UTC session days before upload. Payloads contain five token counters, message counts, cost provenance, client/model dimensions, hashed identities, and optional display names. There are no prompts, replies, session titles, source files, Git remote URLs, or absolute paths in the payload. Repository/worktree basenames and manually set device names can still be identifying.
- A canonicalized Git origin identifies a repository across checkouts; a worktree has a separate ID. OpenCode project metadata and Tokscale's known worktree layout recognition cover many deleted worktrees. Without Git or historical project evidence, attribution falls back to the recorded directory or the unattributed bucket. A worktree moved to a different directory may receive a different ID. Remote changes are not automatically merged.
- Uploads update complete observed session-day snapshots for one device. Unmentioned rows stay in place and an earlier or smaller observation cannot replace a stored row. If the scanner detects unreadable sources, submission skips that client rather than replacing its stored snapshots from an incomplete scan. Downward corrections, deletions and conflicts between two disjoint partial copies of the same session day require explicit reconciliation; this version does not merge individual events or treat local deletions as instructions to delete remote history.
- The all-device view counts one copy of each client/session/day. It chooses the copy with the most messages, then deterministically breaks ties by device ID. Filtering by device shows that device's observation and is therefore not additive across copied histories. Account-level synthesized usage without genuine session IDs is device-scoped for Devin Cloud, Factory Cloud and Warp. Subagent links and model variants depend on what the client records; no session title or task inference is used.

## Vercel and Neon

Use the Next.js framework, monorepo root directory `packages/frontend` with access to files outside that directory, Node 24, `bun install --frozen-lockfile`, and `bun run next build`. The repository pins the function region to `iad1` for Neon AWS `us-east-1`. Keep the build environment separate from application data. The deployment does not run database migrations during builds.

Set `DATABASE_URL` to the **pooled** Neon URL for the target app environment. Set `DATABASE_URL_UNPOOLED` locally or in a migration job, then run `bun run db:migrate` from `packages/frontend` against that direct endpoint before promoting the app. Use distinct databases or Neon branches for dev/preview and production. Keep `GITHUB_CLIENT_SECRET` and database credentials in encrypted environment variables. Set `APP_URL` to the exact HTTPS application origin and `OWNER_GITHUB_ID` to the verified numeric owner ID. Use a separate GitHub OAuth app for the local callback.

Keep previews under Vercel Authentication and verify protection before deployment. Standard protection on Hobby guards preview and generated deployment URLs; confirm the production alias policy before enabling it. The application itself separately requires the owner's GitHub session or owner-issued CLI token. If platform protection covers CLI routes, arrange an approved machine credential or access policy before enabling the scheduler. Do not disable protection for convenience.

The receiver caps each JSON request at 3 MB, below Vercel Functions' 4.5 MB body limit. The CLI sends bounded replayable batches. On the Vercel Hobby and Neon Free plans, verify usage remains within the current allowances; a 15-minute client schedule represents up to 2,880 runs per 30 days per continuously running device, with potentially multiple requests per run. Initial backfills should be verified separately from recurring scans. Neither subscription billing nor external telemetry is required by the private dashboard.
