---
description: "Task list for Self-Host Packaging"
---

# Tasks: Self-Host Packaging

**Input**: Design documents from `/specs/003-self-host-packaging/`

**Prerequisites**: plan.md, spec.md

**Tests**: Included — driver selection, raw-SQL row normalization, and
scheduler gating are pure-logic units that run without a database.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 (compose path), US2 (non-Docker path), US3 (upgrade)

## Phase 1: Configuration and database portability (blocks everything)

- [x] T001 [US2] Add `getDbDriver()`, `shouldRunMigrationsOnStart()`, and
      `getAdvanceIntervalSeconds()` to `lib/config/env.ts`
- [x] T002 [US2] Add the `postgres` dependency and the `DB_DRIVER` switch in
      `lib/db/client.ts`; export `executeRows<T>()` and `rowsOf()` (D1, D2)
- [x] T003 [US2] Use `executeRows()` in `app/(dashboard)/page.tsx` instead of
      reading `result.rows` (neon-only shape)
- [x] T004 [US2] Add `lib/db/migrate.ts` applying Drizzle migrations through
      the configured driver

## Phase 2: Run advancement without Vercel Cron (FR-005, FR-010)

- [x] T005 [US1] Add `lib/runs/advance-loop.ts` (one tick at a time, env-gated)
- [x] T006 [US1] Add `instrumentation.ts` starting migrations and the
      scheduler on server boot, guarded against `next build`
- [x] T007 [US1] Unit-test scheduler gating in `tests/unit/scheduler.test.ts`

## Phase 3: Container packaging (US1)

- [x] T008 [US1] Set `output: "standalone"` in `next.config.ts`
- [x] T009 [P] [US1] Write `Dockerfile` (multi-stage, non-root, migrations
      copied — D4)
- [x] T010 [P] [US1] Write `.dockerignore`
- [x] T011 [US1] Write `compose.yaml` (app + Postgres 17, healthcheck, named
      volume — D5)

## Phase 4: Documentation and truth fixes (US1, US2, US3)

- [x] T012 [US1] Write root `README.md`: Docker quickstart, non-Docker path,
      configuration table, first run, upgrade, troubleshooting
- [x] T013 [US2] Rewrite `.env.example` — correct the "any provider" claim,
      document `DB_DRIVER`, `RUN_MIGRATIONS_ON_START`,
      `ADVANCE_INTERVAL_SECONDS` (FR-009)
- [x] T014 [US2] Correct `specs/001-account-progress-sweep/quickstart.md`'s
      database claim and its "reposProcessed climbs" expectation
- [x] T015 [P] [US1] Add the self-host entry point and the cron/scheduler split
      to `AGENTS.md`
- [x] T016 [US1] Write `specs/003-self-host-packaging/quickstart.md` (the
      validation procedure for both paths)

## Phase 5: Validation

- [x] T017 Run `pnpm check` (typecheck, lint, format, test)
- [x] T018 Run `pnpm build` and confirm standalone output is produced without
      the build hanging on the scheduler
- [ ] T019 Build and run the image against the compose stack; confirm a run
      advances to completion (requires a Docker daemon)
- [ ] T020 Update issue #8 with what landed and what remains unverified

## Dependencies

- Phase 2 depends on T001 (interval config).
- Phase 3 depends on T002 and T004 (the container's runtime path uses both).
- Phase 5 depends on all of the above; T019 additionally needs a Docker daemon
  on the machine running the validation.
