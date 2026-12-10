# AGENTS.md

## Stack and entrypoints

- Next.js 16 App Router on Node 22, pnpm 12; alias `@/*` → repo root
  (`tsconfig.json`).
- Dashboard read path: `app/(dashboard)/page.tsx` server component queries
  `tracked_repos` + latest `assessments`.
- Run API: `app/api/runs/route.ts` (trigger), `app/api/runs/[runId]/route.ts`
  (status), `app/api/runs/advance/route.ts` (Vercel cron chunk).
- DB: Drizzle ORM, two drivers behind `lib/db/client.ts` selected by `DB_DRIVER`
  — Neon serverless HTTP (default) or `postgres.js` TCP for
  self-host/`pnpm dev`; schema in `lib/db/schema.ts`, migrations in
  `lib/db/migrations/`.

## Commands

```bash
pnpm install
# set DATABASE_URL, GITHUB_TOKEN, LLM_PROVIDER, LLM_MODEL, LLM_API_KEY
cp .env.example .env.local
pnpm db:migrate
pnpm dev                            # http://localhost:3000
```

Self-host path (see `README.md`): `cp .env.example .env`, fill in the
credentials, then `docker compose up -d`. The stack sets `DB_DRIVER=postgres`,
applies migrations at boot, and advances runs itself.

Quality gate (same as CI, run in this order):

```bash
pnpm check   # = pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
```

After editing any file, run `pnpm exec prettier --write <path>` (or
`pnpm format`) immediately so formatting is automatic, never a later cleanup.
Confirm `pnpm check` is green before opening any PR; the same checks run in
GitHub Actions on every PR. Husky formalizes this: pre-commit formats staged
files via lint-staged, pre-push runs `pnpm check`, and CI runs `pnpm verify`
(set to equal `pnpm check` now; will include Playwright e2e when it lands).
`--no-verify` bypasses locally, but CI remains the backstop.

Single test:

```bash
pnpm test tests/unit/change-detection.test.ts
pnpm test -- -t "FR-006"            # filter by test name
```

DB helpers: `pnpm db:generate` (schema changes → migration), `pnpm db:migrate`
(apply).

## Architecture notes

- GitHub access is read-only by design (`lib/github/client.ts`); no write
  methods exist.
- LLM provider selection happens only in `lib/assessment/provider.ts`; other
  code must not branch on vendor.
- `lib/db/client.ts` is lazy: importing it does not require `DATABASE_URL`; only
  running a query does.
- A run is chunked: `POST /api/runs` inserts a queued run; `advanceRun`
  processes ≤25 repos in ≤8s. Something must keep calling it: Vercel cron
  (`vercel.json`) on the hosted deployment, `lib/runs/advance-loop.ts` in-app
  when `ADVANCE_INTERVAL_SECONDS` is set (Docker, `pnpm dev`).
- Discovery/listing happens in one pass and is not resumable; assume rate limits
  can kill a first tick.
- Assessments are insert-only; “current” assessment is newest `created_at`.
- Evidence IDs must resolve to stored `activity_records` rows or the assessment
  is rejected (FR-005).
- Note: `classifyRepo` treats `hasAnyActivity` as “ever”, so
  quiet-but-once-active repos are included and can be “stalled”.
- Release tags are cut in CI, not by hand: `.github/workflows/release.yml` on
  any push to `main` (`feat`→minor, `fix`→patch, breaking→major, nothing else).
  The decision lives in `.github/scripts/next-version.mjs` (unit-tested in
  `tests/unit/next-version.test.ts`); `release.sh` pushes an annotated tag and a
  GitHub Release, never a commit.

## Common mistakes

- Spec 002 (sortable, freshness/staleness listing) is specified but not
  implemented; dashboard still orders by owner/name and has no sort/freshness
  UI.
- `prettier` ignores `.claude/`, `.specify/`, `.opencode/`, and `specs/`;
  Markdown in the tracked root and docs/ is format-checked. Run `pnpm format`
  after docs-heavy changes.
- `db.execute()` returns `{ rows }` under the Neon HTTP driver but a row array
  under `postgres.js`. Use `executeRows()` from `lib/db/client.ts` rather than
  calling `execute` directly.
- Real end-to-end runs need env vars and a live Postgres DB; unit tests mock the
  DB and need none.

## Where process docs live

- `CLAUDE.md` (agent-operational), `CONTRIBUTING.md` (human narrative), `/docs`
  (PRD, engineering practices, tool notes).
