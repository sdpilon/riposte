# Riposte

Riposte measures whether each project in a GitHub account is actually converging
on what it set out to build, rather than being another activity dashboard. It
reads a repo's own stated goals (its README) against its real, ongoing evidence
(commits, issues, pull requests) and renders an evidence-backed verdict.

It is self-hosted and single-user by design: you run it, you hold the GitHub
token and the LLM key, and your data stays in your own database. See
`.specify/memory/constitution.md` for the principles behind that.

## Self-hosting with Docker

You need Docker with Compose v2 and a GitHub account to assess.

1. Copy the environment template:

   ```bash
   cp .env.example .env
   ```

2. Fill in the credentials in `.env`:

   | Variable       | What it is                                                          |
   | -------------- | ------------------------------------------------------------------- |
   | `GITHUB_TOKEN` | A personal access token with read access to the repos you'll assess |
   | `LLM_PROVIDER` | `openai`, `anthropic`, or `openai-compatible`                       |
   | `LLM_MODEL`    | The model those assessments run on                                  |
   | `LLM_API_KEY`  | That provider's key                                                 |

   `DATABASE_URL` can stay empty: the stack runs its own Postgres.

3. Start it:

   ```bash
   docker compose up -d
   ```

4. Open <http://localhost:3000> and click **Run population sweep**.

The first start creates the schema and then advances the run in the background:
verdicts show up on the page as it works through the account (refresh to see
progress — the dashboard doesn't live-update). Everything the app needs is in
this one command — there is no separate cron job, migration step, or scheduler
to set up.

### Using a Postgres you already run

Set `DATABASE_URL` in `.env`, then remove the `db` service (and the `depends_on`
entry for it) from `compose.yaml`. The image is unchanged; only the connection
string differs. A pooled Neon URL works here as well.

### Changing the port

Set `PORT` in `.env` (default `3000`).

## Self-hosting without Docker

You need Node 22+, pnpm 12, and a PostgreSQL you can reach.

```bash
pnpm install
cp .env.example .env.local
# set DATABASE_URL, GITHUB_TOKEN, LLM_PROVIDER, LLM_MODEL, LLM_API_KEY
# set DB_DRIVER=postgres unless DATABASE_URL points at Neon
pnpm db:migrate
pnpm dev
```

Then open <http://localhost:3000> and click **Run population sweep**.
`.env.example`'s `ADVANCE_INTERVAL_SECONDS` makes the dev server advance the run
itself; without it, a run would sit in progress until something called
`/api/runs/advance`.

## Configuration

Every variable is read from the process environment; nothing is stored anywhere
else. `.env.example` is the authoritative list with comments.

| Variable                   | Required           | Purpose                                                    |
| -------------------------- | ------------------ | ---------------------------------------------------------- |
| `DATABASE_URL`             | yes                | Postgres connection string                                 |
| `DB_DRIVER`                | no                 | `neon` (default) or `postgres` — see below                 |
| `GITHUB_TOKEN`             | yes                | Read-only token for the account being assessed             |
| `LLM_PROVIDER`             | yes                | `openai`, `anthropic`, or `openai-compatible`              |
| `LLM_MODEL`                | yes                | Model name for that provider                               |
| `LLM_API_KEY`              | yes                | Provider credential                                        |
| `LLM_BASE_URL`             | if self-hosted LLM | Base URL for `openai-compatible` endpoints                 |
| `ADVANCE_INTERVAL_SECONDS` | without cron       | How often the app advances an in-progress run (seconds)    |
| `RUN_MIGRATIONS_ON_START`  | no                 | `1` applies pending migrations at boot (compose sets this) |

`DB_DRIVER` picks the Postgres client. `neon` is Neon's HTTP driver, needed on
Vercel, where each request is a short-lived function that can't hold a
connection pool. `postgres` is a plain TCP pool, which is what any long-lived
process — the Docker stack, `pnpm dev`, a VPS — should use. Both work against
any standard PostgreSQL; the choice is about how the process reaches it.

On Vercel, `ADVANCE_INTERVAL_SECONDS` stays unset and `vercel.json`'s cron
drives `/api/runs/advance` instead.

## Exposure and authentication

There is no login. Riposte assumes the person reaching it is the person running
it (single-user by default), so run it on localhost, on a trusted network, or
behind a reverse proxy that does authentication for it. Do not publish it
directly to the internet.

## Upgrading

```bash
git fetch --tags
git checkout <tag>
docker compose up -d --build
```

Pending migrations are applied at startup and your data lives in the `pgdata`
volume, so assessments survive the upgrade. Release tags are cut automatically
from qualifying merges to `main`, so any tag is a consistent point to pin to.

## Troubleshooting

- **`bind: address already in use`** — something else owns port 3000; set a
  different `PORT` in `.env`.
- **`Missing required environment variable: X`** — that variable is unset in
  `.env`; the error names it.
- **The dashboard loads but a run never finishes** — nothing is advancing it.
  Set `ADVANCE_INTERVAL_SECONDS` (Docker and `.env.example` already do), or wire
  an external scheduler to `GET /api/runs/advance`.
- **Postgres authentication errors after editing the `db` service** — the volume
  keeps the credentials it was initialized with. Either restore them or recreate
  the volume with `docker compose down -v`, which deletes the data.

## Development

`CONTRIBUTING.md` covers the workflow; `AGENTS.md` covers the same ground for
agents. The short version:

```bash
pnpm check   # typecheck + lint + format check + tests
```

CI runs the same commands on every pull request. Feature specs live in `specs/`
and `docs/` holds the PRD, engineering practices, and tool notes.
