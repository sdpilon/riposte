# Feature Specification: Self-Host Packaging

**Feature Branch**: `003-self-host-packaging`

**Created**: 2026-12-10

**Status**: Draft

**Input**: GitHub issue #8 ("Self-host packaging not yet designed in") — the
repo has no `Dockerfile`, no compose file, and no setup doc, so the only way to
run Riposte today is to clone it and stand up a Vercel-shaped deployment by
hand. This feature makes "self-host it yourself" a path someone can actually
walk, satisfying NFR-005 and SC-003 ("nothing running" → "seeing real
assessments" with minimal required configuration decisions).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Stand up a working instance from a clean machine (Priority: P1)

A self-hoster with Docker installed clones the repo, fills in four values
(GitHub token, LLM provider, LLM model, LLM key), runs `docker compose up`, opens
`localhost:3000`, clicks "Run", and watches real assessments appear for their
own GitHub account.

**Why this priority**: this is the whole obligation. Everything else in this
spec is either a prerequisite for this journey or a variation on it; without
it, the repo's self-host story is documentation describing something that
doesn't exist.

**Independent Test**: on a machine with only Docker and the repo checkout, run
the documented commands verbatim and confirm the dashboard renders real
assessments for the configured GitHub account — no npm/pnpm install, no source
edit, no separate database or scheduler setup.

**Acceptance Scenarios**:

1. **Given** a fresh clone and a filled-in `.env`, **When** `docker compose up`
   is run, **Then** the app becomes reachable on the documented port, the
   database schema exists, and the dashboard loads.
2. **Given** a running stack and a GitHub token with read access, **When** the
   user clicks "Run" on the dashboard, **Then** the run advances to completion
   on its own and per-repo assessments appear, with no CLI command, cron
   service, or manual API call involved.
3. **Given** a stack that is stopped and started again, **When** it comes back
   up, **Then** previously stored assessments are still there and no manual
   migration step is required.

---

### User Story 2 - Run it without Docker (Priority: P2)

A self-hoster who already runs Node and Postgres (or a managed Postgres they
prefer) runs the app directly with `pnpm`, against their own database, without
editing source files.

**Why this priority**: Docker is the zero-decision path, but forcing it on
someone who already has a database and a process supervisor would be a
different kind of friction. The same code must serve both, or the container
path is a fork of the product rather than a packaging of it.

**Independent Test**: from a clone, with Node 22/pnpm and an existing Postgres
connection string, follow the documented non-Docker steps and reach the same
"assessments appear" state as User Story 1 — with no source edits.

**Acceptance Scenarios**:

1. **Given** a standard PostgreSQL instance that is not Neon, **When** the app
   is started with only configuration supplied, **Then** reads, writes, and
   the dashboard's raw-SQL listing all work identically to the Neon deployment.
2. **Given** the app started outside Docker, **When** a run is triggered,
   **Then** it advances without an external cron service or manual calls to
   the advance endpoint.

---

### User Story 3 - Upgrade to a new release without losing data (Priority: P3)

A self-hoster who pinned to a release tag pulls the newer tag, rebuilds, and
restarts — schema changes are applied for them and existing assessments survive.

**Why this priority**: the release tags exist specifically so self-hosters can
pin to a known-good version (CONTRIBUTING.md); a pin point nobody can safely
move off of isn't a release process.

**Independent Test**: start the stack at one commit, create data, move to a
commit that adds a migration, restart, and confirm the migration applied and
the pre-existing rows are intact.

**Acceptance Scenarios**:

1. **Given** a stack already carrying data, **When** a newer image is started
   against the same database volume, **Then** pending migrations are applied
   automatically and existing data is preserved.
2. **Given** a database whose migrations are already current, **When** the
   stack starts, **Then** startup succeeds with no error and no destructive
   action.

---

### Edge Cases

- Postgres isn't ready yet when the app boots: app startup fails loudly rather
  than serving a half-working dashboard, and a restart succeeds once the
  database is up (compose's health dependency is the intended answer).
- The same migrations directory is applied twice (restart, or two starts in a
  row): second run is a no-op, not an error.
- A run was in progress when the container was stopped: after restart the run
  is picked up and finished, not stranded `in_progress` forever.
- The operator's database is Neon (the maintainer's own shape) rather than a
  local Postgres: the same image keeps working; the database choice is
  configuration, not a different artifact.
- Missing GitHub or LLM configuration: the failure is a clear error naming the
  missing variable, not an opaque crash at first request.
- Port 3000 already taken on the host: documented way to change the published
  port.
- Apple Silicon and amd64 hosts: the image builds and runs on both.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The repo MUST ship a container image definition that builds the
  app and serves it with no source modification by the self-hoster.
- **FR-002**: The repo MUST ship a compose definition whose single startup
  command brings up the app and a database, and per FR-004 applies the schema,
  with no other required step.
- **FR-003**: The application MUST work against any standard PostgreSQL
  instance reachable by a connection string. Neon's HTTP-only driver MUST NOT
  be the sole supported path.
- **FR-004**: Schema migrations MUST be applied automatically on startup in
  the packaged stack, idempotently.
- **FR-005**: An in-progress population run MUST advance to completion without
  Vercel Cron. The self-hosted mechanism MUST be opt-in via configuration, so
  the existing serverless deployment is unchanged (FR-007).
- **FR-006**: A root `README.md` MUST document the self-host path end to end:
  prerequisites, required configuration, startup, how to trigger the first
  run, and how to upgrade.
- **FR-007**: The existing Vercel deployment MUST keep working with no new
  required environment variables and no change to its cron-driven behavior.
- **FR-008**: No operator credential (GitHub token, LLM key) may be baked into
  the image, the compose file, or any committed file; those are supplied at
  runtime (Constitution VIII). The bundled database's credentials are local
  defaults, confined to the compose network and overridable.
- **FR-009**: `.env.example` MUST describe the configuration surface
  truthfully — including the database-driver choice — and MUST NOT claim
  provider portability the code doesn't have.
- **FR-010**: The documented non-Docker path (`pnpm`) MUST also advance runs
  on its own, so the local flow doesn't require a manual advance call.

### Key Entities

- **Deployment configuration**: the operator-supplied values that make an
  instance work (database connection, GitHub token, LLM provider/model/key,
  and the two packaging switches this feature adds: database driver and
  run-advance interval). No new persisted entities are introduced.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a machine with Docker and a clone, a self-hoster reaches
  "real assessments visible in the browser" by supplying four values
  (GitHub token, LLM provider, LLM model, LLM key) and running one documented
  command.
- **SC-002**: The Docker path requires zero edits to tracked source files and
  zero host-side Node/pnpm installation.
- **SC-003**: The same image runs unchanged against a managed PostgreSQL by
  changing only the connection string value.
- **SC-004**: The maintainer's existing Vercel deployment requires no
  configuration change: every new switch defaults to today's behavior, and the
  Neon HTTP driver remains the default.

## Assumptions

- The self-hoster has Docker Compose (v2) or Node 22 + pnpm + a Postgres they
  already operate.
- One instance serves one person (Constitution I) — a single container, no
  replicas, no multi-tenancy, no shared state between deployments.
- The instance is reachable either only from the operator's machine/network or
  behind a reverse proxy the operator owns. This feature does not add an auth
  layer, TLS termination, or a public-exposure story.
- GitHub and the configured LLM provider are reachable from the host.
- Publishing the image to a registry is out of scope: self-hosters build from
  the checked-out release tag.
- Out of scope, tracked separately: the credential-free demo/seed path (#10),
  README-content hardening (#9).
