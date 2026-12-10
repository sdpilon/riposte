# Implementation Plan: Self-Host Packaging

**Branch**: `003-self-host-packaging` | **Date**: 2026-12-10 | **Spec**:
[spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-self-host-packaging/spec.md`

## Summary

Package the existing app for a self-hoster: a `Dockerfile` building Next.js's
standalone server, a `compose.yaml` bringing it up next to Postgres with
migrations applied at boot, a run-advance scheduler that replaces Vercel Cron
when enabled, a PostgreSQL driver path that isn't Neon-only, a root `README.md`
documenting the path, and truth fixes to `.env.example` and the 001 quickstart,
which currently claim portability the code doesn't have.

No product behavior changes for the maintainer's own Vercel deployment: every
new switch is opt-in and defaulted to today's behavior.

## Technical Context

**Language/Version**: TypeScript 5.x on Node 22 (repo's pinned major; the image
uses `node:22-bookworm-slim`).

**Primary Dependencies**: Next.js 16 (App Router), Drizzle ORM,
`@neondatabase/serverless` (existing, default), `postgres` (new, self-host
driver), Vercel AI SDK (LLM, provider-agnostic).

**Storage**: PostgreSQL. Two drivers behind one client module — Neon HTTP
(serverless, unchanged default) and `postgres.js` over TCP (self-host).

**Testing**: Vitest, existing suite. New units: driver selection, raw-SQL row
normalization, scheduler gating.

**Deployment**: Vercel (unchanged) **and** a self-hosted container image +
compose stack (new).

**Constraints**: Image must run on arm64 and amd64; no credentials in any
committed file; single instance (Constitution I).

## Constitution Check

- **I. Self-Hosted, Single-User by Default** — this feature is the principle's
  packaging: one container, one database, one operator's credentials.
- **III. Read-Only Against GitHub** — unchanged; nothing here writes to GitHub.
- **IV. Minimal Setup Friction** — compose bundles the database and applies
  the schema, so the required decisions are the three credentials and nothing
  else. `DATABASE_URL` stays overridable for someone who already runs Postgres.
- **VI. Credential-Free Demo** — explicitly **not** satisfied by this feature;
  the demo/seed path is #10. This spec must not be read as closing it.
- **VIII. Credentials Belong to the Operator** — image/compose carry no
  secrets; `.env` is untracked.
- **Development Practices** — a real self-host path and its doc, landed
  together rather than documented ahead of the code (that was the #8 defect).

**Verdict**: no violations, no complexity exception needed.

## Decisions

### D1. Database driver: env-selected, default unchanged

**Chosen**: `DB_DRIVER=neon|postgres`, default `neon`. `postgres` builds
`drizzle-orm/postgres-js` over a TCP pool.

**Why**: research.md's choice of `neon-http` is specifically about Vercel's
per-invocation connection churn; a self-hosted container is a long-lived Node
process where a TCP pool is the correct client. Selecting by config keeps the
audited serverless behavior untouched (FR-007) while making FR-003 true.

**Rejected — switch everything to `postgres.js`**: one code path instead of
two, and Neon accepts TCP, but it changes the maintainer's live production
connection behavior with no way to validate that from CI or from a machine
that isn't the deployment. Not a change to make as a side effect of packaging.

**Rejected — status quo (self-hoster edits `lib/db/client.ts`)**: that is the
defect #8 reports. research.md called it "a one-line change"; it isn't even
that, because of D2.

### D2. Raw SQL results are normalized in one place

`db.execute()` returns `{ rows }` under neon-http and a row array under
postgres-js. Rather than let that shape leak into the dashboard page, the
client module exports `executeRows<T>(query): Promise<T[]>`, and the dashboard
calls that. Driver knowledge stays confined to `lib/db/client.ts`, which is
where this codebase already says driver-specific concerns belong.

### D3. Run advancement: in-app scheduler, opt-in

**Chosen**: `lib/runs/advance-loop.ts`, started from `instrumentation.ts` when
`ADVANCE_INTERVAL_SECONDS` is set (unset = disabled, i.e. Vercel). It polls for
an in-progress run, calls the existing `advanceRun()`, and waits again after it
returns. One tick at a time; a slow tick just delays the next.

**Why**: it makes User Story 1 work with no extra container, and it fixes the
already-broken local flow — `specs/001/quickstart.md` promises `reposProcessed`
climbs across polls, but nothing outside Vercel Cron ever calls `advanceRun`,
so a `pnpm dev` run sits `in_progress` forever (FR-010).

**Rejected — sidecar cron container**: a second process, a second failure
mode, and an HTTP hop to call a function it could call directly.

**Rejected — operator-supplied external cron**: pushes an unstated requirement
onto the self-hoster (Principle IV), and leaves the documented local path
broken. The `/api/runs/advance` route is kept either way, so this remains
possible.

### D4. Image: standalone output, migrations at boot

`next.config.ts` sets `output: "standalone"`; the runtime image copies
`.next/standalone`, `.next/static`, `public`, and `lib/db/migrations`, then
runs `node server.js`. `RUN_MIGRATIONS_ON_START=1` (set by compose) applies
pending Drizzle migrations through the same client before the server serves
requests, using the driver in use — no `drizzle-kit` in the production image.

Tool-notes already records the failure mode this avoids: a minimal final stage
that copies only the built server output and silently omits the migrations
folder the runtime needs.

A failed startup step exits the process instead of leaving a server that
answers 500 to everything: Next logs a failed instrumentation hook and keeps
running, which would look like a healthy container that serves nothing. With
`restart: unless-stopped`, a retry is what you want when the database simply
isn't up yet.

### D5. Compose bundles Postgres; the image doesn't

`compose.yaml`: `app` (built from this repo) + `postgres:17-alpine` with a
named volume and healthcheck; `app` waits for `service_healthy`. A self-hoster
with their own database deletes the `db` service and points `DATABASE_URL` at
it — same image, SC-003.

### D6. Documentation: one doc, at the root

A root `README.md` (the repo has none) holds the whole self-host path: Docker
quickstart, the non-Docker path, configuration table, first-run, upgrade,
troubleshooting. No second self-hosting doc under `docs/` — two copies of one
procedure drift.

## Project Structure

### Documentation (this feature)

```text
specs/003-self-host-packaging/
├── spec.md
├── plan.md          # this file
├── tasks.md
└── quickstart.md    # validation procedure for the two paths
```

### Source Code (repository root)

```text
Dockerfile                      # new: standalone build + runtime stage
.dockerignore                   # new
compose.yaml                    # new: app + postgres
README.md                       # new: self-host path
instrumentation.ts              # new: starts the scheduler when enabled
lib/config/env.ts               # add: driver + scheduler config readers
lib/db/client.ts                # driver switch, executeRows()
lib/runs/advance-loop.ts        # new: advance loop
next.config.ts                  # add: output: "standalone"
.env.example                    # correct the driver claim, document switches
app/(dashboard)/page.tsx        # use executeRows() instead of result.rows
specs/001-account-progress-sweep/quickstart.md  # correct stale claims
tests/unit/db-client.test.ts    # new: driver selection + row normalization
tests/unit/scheduler.test.ts    # new: opt-in gating
```

**Structure Decision**: no new application layers. The feature adds packaging
files at the root and keeps all runtime changes inside the two modules that
already own those concerns (`lib/db/client.ts`, `lib/config/env.ts`) plus one
new `lib/runs/scheduler.ts`.

## Complexity Tracking

No constitution violations. The only added concept is the driver switch (D1),
justified there and confined to one module.
