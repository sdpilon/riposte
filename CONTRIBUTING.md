# Contributing to Riposte

Riposte is currently a single-maintainer project, but these procedures hold
regardless of whether that stays true. If you're an agent working in this repo,
see `CLAUDE.md` for the same rules in agent-operational form — this document is
the narrative version.

## Before you start: which kind of change is this?

- **Adds or changes product behavior** → work through Spec Kit end to end:
  `speckit-specify`, then `speckit-clarify`, `speckit-plan`, `speckit-tasks`,
  `speckit-implement`. Those skills and the `.specify/` scaffolding they call
  are installed per checkout rather than committed. Delta runs `.agents/prepare`
  automatically in each managed checkout; anywhere else, run
  `specify init --here --force --non-interactive --integration zed` first. `zed`
  writes `.agents/skills/`, the path Delta reads; use your agent/editor's
  integration otherwise. The command leaves the committed
  `.specify/memory/constitution.md` alone.
- **A trivial, unambiguous fix** (typo, obviously-correct one-line bug fix) →
  skip straight to a normal commit. When in doubt, treat it as the first case.

## Working with git

- One logical change per commit; write messages in Conventional Commits style
  (`type(scope): summary`), a single line unless a body is genuinely needed.
- A worktree is for isolating genuinely concurrent work — parallel tasks, or
  keeping a line of work on hold while you switch to something else. Ordinary
  sequential work can just use a plain branch in your main checkout; either way
  it gets its own branch and its own PR.
- When a PR merges, or when you abandon the work instead, delete its branch (and
  worktree, if you used one) in the same action. The expected end state after
  finishing or abandoning any piece of work is a clean `main`: up to date with
  `origin/main`, nothing to commit, nothing left behind.
- Use your own ambient git/GitHub credentials (SSH key, `gh auth login`).
  Nothing in this repo should ever need a personal credential-wrapping setup to
  function.
- This repo follows Trunk-Based Development: one long-lived branch (`main`),
  every other branch short-lived and merged back via PR. There's no `develop`
  branch, no release branch — just `main` and whatever branch you're currently
  working on (a worktree only if that work needs isolation).
- Release tags are cut automatically from qualifying merges to `main` — there's
  no manual release step to run, no release branch, no standing release PR.
  `.github/workflows/release.yml` runs `.github/scripts/release.sh`, which asks
  `.github/scripts/next-version.mjs` what to cut: `feat` bumps the minor, `fix`
  the patch, and a `!` / `BREAKING CHANGE:` marker the major (so on a pre-1.0
  tree `v1.0.0` only happens when you write that marker deliberately). Every
  other type releases nothing. The base is the highest `vX.Y.Z` tag, and the
  workflow pushes an annotated tag plus a GitHub Release — never a commit, so
  `package.json` stays `private` and is not version-bumped; the tag is the
  version of record. Because the scan starts at the last tag, a failed run is
  not a lost release: the next qualifying merge picks it up (before the first
  tag exists, only the pushed merge counts, not all of history). Tags exist so
  self-hosters have a known-good version to pin to; they don't gate or delay the
  maintainer's continuous deployment, which tracks `main` HEAD directly (the PR
  review your change just went through is already that gate).

```mermaid
flowchart LR
    A["Feature branch<br/>(short-lived; worktree if isolated)"]
    -->|"PR: quality gate required"| B(("main<br/>(single trunk)"))
    B -->|"every merge"| C["Vercel: continuous<br/>production deploy"]
    B -->|"qualifying merge<br/>(feat / fix / breaking)"| D["Semver tag +<br/>GitHub Release"]
    D -.->|"pin point,<br/>not a gate"| E["Self-hosters"]
```

## Opening a pull request

Every change goes through a pull request — `main`'s ruleset requires one, so
it's a mechanism rather than a habit to remember. It is not a review gate: with
a single maintainer and no second reviewer, the review happens in the work
session, on the diff, before anything is pushed. The PR's job is to run the
quality gate against the exact commit that will land, and to leave a readable
record of why the change exists.

1. Run the full local quality gate (`pnpm check`: type-check, lint, format,
   test) — the same commands CI runs — and confirm it's green before opening.
   Formatting is applied automatically after each file edit
   (`pnpm exec prettier --write <path>` or `pnpm format`), never deferred to a
   cleanup pass.
2. (Automation) Husky's pre-commit hook formats staged files via lint-staged and
   its pre-push hook runs `pnpm check`; CI runs the same set via `pnpm verify`.
   Use `--no-verify` only deliberately — CI remains the backstop.
3. Keep the body short: what changed, how it was verified, and anything a reader
   would otherwise have to reconstruct from the diff. The
   `.github/PULL_REQUEST_TEMPLATE.md` headings are enough; don't pad them.
4. Open the PR against `main`, wait for `Quality gate`, then squash-merge and
   delete the branch. Merging on green is routine — merging on red, or merging
   work the request didn't authorize landing, is not.

## Branch protection

`main` is protected by a GitHub ruleset: no force-pushes, no deletions, linear
history, a required pull request, and a required `Quality gate` status check. It
does **not** require an approval — there is no second reviewer — so what's
enforced is mechanical (CI passed on the commit being merged) rather than a
sign-off. Changing the ruleset needs the maintainer's own broader-scoped access;
reading it needs nothing beyond day-to-day credentials with read-only GitHub
Administration access.

## Visibility: what goes in this repo

If you're unsure whether something belongs in a committed file: would a stranger
picking up this repo cold find it useful or need it? If yes, commit it. If no,
it belongs in a gitignored local file or your own notes, not in the repo.
Secrets and credentials are the one exception that never goes in a file at all,
committed or not. Agent-collaboration feedback and ephemeral project state stay
in memory and never graduate into the repo, no matter how settled they become.
