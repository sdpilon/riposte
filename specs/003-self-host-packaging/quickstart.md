# Quickstart: Self-Host Packaging

Validates this feature end-to-end. Both paths should end at the same place:
per-repo verdicts on the dashboard, arrived at without editing source.

## Prerequisites

- Docker with Compose v2 (path A), or Node 22 + pnpm + a Postgres (path B)
- A GitHub token with read access to the account being assessed
- An LLM provider key

## Path A — packaged stack

```bash
cp .env.example .env
# fill in GITHUB_TOKEN, LLM_PROVIDER, LLM_MODEL, LLM_API_KEY
docker compose up -d
```

Expect, in order:

1. `db` reports healthy; `app` starts once it is.
2. `docker compose logs app` shows the server ready with no migration errors.
3. `http://localhost:3000` renders the dashboard (empty listing on a first run).
4. Clicking **Run** returns immediately, and the run then advances on its own —
   `GET /api/runs/<id>` against the returned id shows `reposProcessed`
   climbing, with no manual `advance` call and no container restart.
5. Repos appear with a status tier, completion estimate, and an
   evidence-naming verdict.

That sequence is SC-001 and SC-002: four values, one command, no host-side
Node, no source edit, no cron service.

## Path B — no Docker

```bash
pnpm install
cp .env.example .env.local
# set DATABASE_URL and DB_DRIVER=postgres (unless the URL is Neon's)
# plus GITHUB_TOKEN, LLM_PROVIDER, LLM_MODEL, LLM_API_KEY
pnpm db:migrate
pnpm dev
```

Expect the same end state: click **Run**, and the run advances by itself
(`ADVANCE_INTERVAL_SECONDS` in `.env.local`), with no manual
`GET /api/runs/advance` calls.

## Path C — your own Postgres, same image

```bash
# set DATABASE_URL in .env to an existing Postgres, then remove the db service
# (and app's depends_on entry) from compose.yaml
docker compose up -d --build
```

Expect the same result minus the bundled `db` container — this is SC-003.

## Upgrade check (path A)

```bash
docker compose down          # keep the volume
git checkout <next tag>
docker compose up -d --build
```

Expect: migrations applied at startup, and previously stored assessments still
listed. This is User Story 3.

## What this quickstart cannot cover

The image build and both container paths need a Docker daemon. Everything above
path B is unverified until that runs; `pnpm check` and `pnpm build` cover the
code-level half.
