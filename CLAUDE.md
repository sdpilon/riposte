# CLAUDE.md

Agent-operational form of this repo's process rules. `CONTRIBUTING.md` is the
human-readable narrative of the same rules. This file exists specifically so
these rules persist across sessions without depending on this conversation or on
Claude's own memory system staying intact.

## Which change needs Spec Kit

- Adds/changes product behavior → full flow: `speckit-specify` →
  `speckit-clarify` → `speckit-plan` → `speckit-tasks` → `speckit-implement`.
  Check against `constitution.md` before implementation.
- Trivial, unambiguous fix (typo, one-line fix with an obviously correct
  resolution) → skip straight to a normal commit.
- When genuinely unsure which category applies, treat it as the first.

## Git

- One logical change per commit. Conventional Commits style, single line unless
  a body is genuinely necessary.
- Tooling: run Prettier on any file immediately after editing it
  (`pnpm exec prettier --write <path>`, or `pnpm format` after a batch) —
  formatting is automatic and happens before the next step, never as a later
  cleanup. Before opening a PR, run `pnpm check` (type-check + lint + format +
  test) and confirm it's green; those same commands run in GitHub Actions on
  every PR.
- Automation: Husky pre-commit formats staged files via lint-staged; pre-push
  runs `pnpm check`; CI runs the same set via `pnpm verify`, which will grow to
  include Playwright e2e when it lands. `--no-verify` bypasses locally, but CI
  remains the backstop.
- A worktree is only for isolating concurrent work (parallel tasks, or holding a
  line of work while switching away). Ordinary sequential work: a plain branch
  in the main checkout is fine — either way it gets its own branch and its own
  PR.
- On merge, or on abandoning the work instead: delete the branch (and worktree,
  if one was used) in the same action, not a separate later step. End state
  after finishing or abandoning any work: `git status` reports a clean `main`,
  up to date with `origin/main`, no stray branches or worktrees.
- Ask before creating a new top-level file or directory convention. Don't ask
  for a file that's obviously part of already-approved work.
- This repo's own setup, scripts, and CI must never depend on a credential
  embedded in it or on a personal credential-wrapping setup to function — only
  on the operator's own directly-configured ambient credentials. That's a
  constraint on the repo, not on me: using the operator's own personal
  credential-management tooling (e.g. `gh-env`/`op-env`, living outside the
  repo) to fix my own session's git/GitHub auth is fine.
- Trunk-Based Development: `main` is the only long-lived branch. Never create or
  propose a second long-lived branch (`develop`, a release branch, etc.) — route
  everything through a short-lived branch and a PR instead (a worktree only when
  that work needs isolation).
- Release tags are cut automatically from qualifying merges to `main` — no
  manual release step, no separate release branch/PR.
  `.github/workflows/release.yml` runs `.github/scripts/release.sh`, which
  decides via `.github/scripts/next-version.mjs`: `feat` -> minor, `fix` ->
  patch, `!`/`BREAKING CHANGE:` -> major, everything else -> no tag. It pushes
  only an annotated tag and a GitHub Release — never a commit back to `main`,
  which is why `package.json`'s `private` version is not bumped. They're for
  self-hosters to pin to, not a gate on the maintainer's own deployment: don't
  wire anything that makes the maintainer's own Vercel production deploy wait on
  a release tag being cut — it already deploys continuously from `main` HEAD,
  gated by the PR review each merge went through.

## GitHub

- Every commit goes through a PR — `main`'s ruleset enforces it. That's
  mechanical, not a judgement call, and it says nothing about cardinality: batch
  commits into one PR when useful, or send a single-commit PR.
- Before opening: run the full local quality gate (`pnpm check`: type-check,
  lint, format, test) — same commands as CI — and confirm green.
- Keep the PR body short: what changed and how it was verified. Use
  `.github/PULL_REQUEST_TEMPLATE.md`'s headings and write it to a temp file,
  passed via `--body-file`; don't pad them.
- Opening the PR is part of delivering work you were asked to do. Don't open one
  for a branch pushed for some other reason.
- Merge on green is routine: once `Quality gate` passes, squash-merge and delete
  the branch. Don't wait for a review pass — there is no second reviewer, and
  the review happened in the thread before the push.
- Don't merge on red, and don't merge work the request didn't authorize landing
  ("implement this" is not "land this"). When it did authorize landing ("merge
  it when green"), don't come back to ask again.
- After opening a PR, ask whether to monitor it (e.g. CI status) — don't start
  unprompted.

## Process compliance

- Don't hand-maintain status of process obligations anywhere (memory, docs,
  comments) — `process-hygiene`-labeled GitHub issues are the only source of
  truth for what's currently unmet.
- `main`'s branch protection is a GitHub ruleset: required `Quality gate`, no
  force-pushes, no deletions, linear history. It does not require an approval.
  Changing the ruleset is always the maintainer's own broader-scoped session —
  never attempt that with this repo's day-to-day credentials. Reading/verifying
  its current state is fine with day-to-day credentials, provided the PAT in use
  actually carries `administration:read`.

## Visibility

Before creating or committing any file: would a stranger picking up this repo
cold find it useful, or need it? If no, it doesn't belong in a committed file.
Durable-but-personal content goes in `CLAUDE.local.md` (gitignored); anything
not yet settled stays in session/project memory until it's an actual decided
policy, not this file. Secrets and credentials must never touch any file, public
or private — not even `CLAUDE.local.md`. When a memory entry graduates into
`CONTRIBUTING.md`, `AGENTS.md`, or this file, delete it from memory (or collapse
it to a one-line pointer) in the same change, so the two don't quietly drift
apart. Purely agent-collaboration-style feedback or genuinely ephemeral state
never graduates out of memory, no matter how settled — neither is something a
human reader of this repo needs.
