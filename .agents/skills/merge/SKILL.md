---
name: merge
description: >-
  Merge a requested change in the sdpilon/riposte repository through its
  short-lived branch, pull request, and required Quality gate workflow. Use only
  when the user has explicitly requested merging or landing the change; never
  for review, preparation, checking status, or skill installation.
disable-model-invocation: true
metadata:
  delta-action: land
---

# Merge a change into riposte

## When this applies

Invoke this skill only when the user has explicitly requested merging or landing
the change. A review request, a request to prepare a PR, passing checks, or a
request to install a skill is not merge authorization.

Once invoked, the merge request is the authorization: do not ask again whether
the user wants to merge, and do not stop merely to reconfirm. Proceed through
the workflow and stop only for a genuine blocker or unresolved scope.

This skill is scoped to `sdpilon/riposte`, the `origin` remote, and the `main`
trunk branch. If the repository or destination differs, stop and report.

The snippets use `$repo`, `$branch`, `$pr`, and `$head_sha`. Set them in the
same shell invocation as the commands that use them, or substitute the concrete
values; a new terminal invocation does not keep them.

## 1. Preflight

Run from the repository root. Fetch and inspect the current state before
changing anything:

```bash
git fetch origin --prune
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
branch=$(git branch --show-current)
printf '%s\n' "$repo" "$branch"
gh auth status
git status --porcelain=v1
git log --oneline origin/main..HEAD
git diff --stat origin/main...HEAD
git diff --name-only origin/main...HEAD
```

Require a non-empty `$branch`; stop on a detached HEAD.

Require `repo` to equal `sdpilon/riposte`. If `gh` is not authenticated or the
remote is not the expected repository, stop and report the exact error; do not
change credentials or invent a destination.

Identify the paths and commits that belong to the requested change. Unrelated
tracked changes, staged files, or commits block the merge. Untracked files are
included only when they are part of the requested change; leave other untracked
files untouched and do not delete them.

If the working tree is clean and there are no commits ahead of `origin/main`,
nothing is ready to merge. Check whether a PR for the branch was already merged:
`gh pr list --head "$branch" --state merged --json number,state,mergedAt`. If
one was merged and the branch has no newer commits, set `pr` to its number,
verify the result (section 9), and report that it was already merged. If the
branch has newer commits after that PR, do not reuse the merged branch; stop and
report. Otherwise stop and report that there is nothing to merge.

## 2. Create the short-lived branch

If `HEAD` is `main` and the requested change exists as uncommitted work, create
a short-lived branch before committing:

```bash
git switch -c <type>/<short-slug>
```

Use a Conventional Commits type in the branch name (`feat/`, `fix/`, `docs/`,
`chore/`, and so on), matching the repository's recent branch history. If `HEAD`
is already on a feature branch, use that branch.

If `main` already contains local commits for the requested change, create the
branch at that commit and move local `main` back to `origin/main`:

```bash
git switch -c <type>/<short-slug>
git branch -f main origin/main
```

Only do that when every commit ahead of `origin/main` belongs to the requested
change. If `git branch -f` fails because `main` is checked out in another
worktree, leave `main` untouched, report it, and continue on the feature branch;
do not force anything.

## 3. Commit only the requested change

Stage explicit paths, not everything:

```bash
git add -- <in-scope paths>
git commit -m "type(scope): summary"
```

Use one logical change per commit and Conventional Commits style, a single-line
subject unless a body is genuinely necessary (`CONTRIBUTING.md`, "Working with
git"). The Husky pre-commit hook formats staged files; never bypass it with
`--no-verify`.

If the requested change is already committed on the branch, skip the commit
step; do not create an empty commit. After committing (or if already committed),
confirm the tree is clean for tracked files and the commit contains only the
requested change:

```bash
git status --porcelain=v1 --untracked-files=no
git show --stat --oneline HEAD
```

Before pushing, sanity-check the commit identity against the identity used by
attributed commits already on `origin/main`. The `main` ruleset requires extra
approval for unattributed changes, and this repository has no second reviewer:

```bash
configured_email=$(git config --get user.email)
main_email=$(git log -1 --format=%ae origin/main)
printf 'configured=%s origin/main=%s\n' "$configured_email" "$main_email"
```

If the configured email does not match the email used by attributed commits on
`origin/main`, stop and report it; do not invent an identity or change the
user's Git configuration. A local match is only a sanity check. After the branch
is pushed, verify the pushed commit through the GitHub API before merging
(section 6); GitHub attribution is what the ruleset enforces.

## 4. Use the pre-push hook as the local gate

If dependencies are missing or `pnpm-lock.yaml` changed, install exactly as CI
does:

```bash
pnpm install --frozen-lockfile
```

The repository's `.husky/pre-push` hook runs `pnpm check` on every real push, so
do not run the same gate manually first. Verify the hook is active:

```bash
test -x .husky/pre-push
test "$(git config --get core.hooksPath)" = ".husky/_"
```

If either check fails, run `pnpm check` manually before pushing and treat that
run as the local gate. Push with `env -u HUSKY` so an inherited `HUSKY=0` cannot
disable the hook. Do not use `--no-verify`.

If a push reports that everything is up to date, the hook did not run; run
`pnpm check` manually on the current head before continuing. The same fallback
applies after a rebase if the push is somehow a no-op.

`pnpm check` is `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test`
(`package.json`), the same steps as the `Quality gate` job in
`.github/workflows/ci.yml`. If the hook or the manual fallback fails, fix the
cause within the requested scope, format edited files with
`pnpm exec prettier --write <path>` when appropriate, and push again. Do not
push with a failing gate.

CI runs Node 22 (`.github/workflows/ci.yml`); local Node may be newer, so CI
remains authoritative if the results differ.

## 5. Push and open the pull request

Push the branch. A real push runs `.husky/pre-push`, which runs `pnpm check`:

```bash
env -u HUSKY git push -u origin "$branch"
```

Never use `--no-verify`. If the hook fails, fix the failure and push again. If
the push is a no-op, run `pnpm check` manually before continuing (section 4).

Check for an existing open PR for this branch before creating one:

```bash
gh pr list --head "$branch" --state open --json number,url,baseRefName
```

If an open PR exists, use it only when its base is `main` and its scope matches
the requested change. Set `pr` to that PR's number. If its scope is different,
stop and report. If a PR for the branch was closed without merging, stop and
report it rather than reusing a stale branch.

Otherwise create the PR with the repository's template headings, a short body,
and a Conventional Commits title:

```bash
body=$(mktemp "${TMPDIR:-/tmp}/riposte-pr-body.XXXXXX")
cat > "$body" <<'EOF'
## Summary

<what changed and why, in a sentence or two>

## Test plan

- `pnpm check` — passed locally
- <any additional targeted verification>

## Checklist

- [x] Local quality gate passes (type-check, lint, format, test)
- [x] Constitution compliance checked (if this changes product behavior)
- [x] Docs updated if behavior described elsewhere changed
EOF
pr_url=$(gh pr create --base main --head "$branch" --title "type(scope): summary" --body-file "$body")
pr=$(gh pr view "$pr_url" --json number --jq .number)
rm -f "$body"
printf '%s\n' "$pr"
```

Use the `.github/PULL_REQUEST_TEMPLATE.md` headings and keep the body to what
changed and how it was verified (`CLAUDE.md`, "GitHub"). Do not mark checklist
items that are not true.

For a change that adds or changes product behavior, confirm the matching Spec
Kit work exists under `specs/` (`spec.md`, `plan.md`, `tasks.md`) and that its
Constitution Check was performed against `.specify/memory/constitution.md`
before implementation. A trivial, unambiguous fix is exempt. If the required
Spec Kit work is missing or inconsistent with the change, stop and report it; do
not fabricate compliance. If the change alters behavior described in `docs/` or
other tracked documentation, update that documentation in the same PR.

## 6. Verify the destination requirements

Do not assume the repository's settings or ruleset. Read them at merge time.

Squash merging must be enabled at the repository level:

```bash
gh repo view --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed
```

Require `squashMergeAllowed: true`. If it is false, stop before merging and
report that squash merging is disabled; do not switch to merge commits or
rebase, and do not use `--admin`. Squash is the repository's only allowed merge
method (`CONTRIBUTING.md`, "Opening a pull request"); the settings and ruleset
above are authoritative.

Read the active `main` ruleset and require all of the following:

```bash
ruleset_id=$(gh api "repos/$repo/rulesets" --jq '.[] | select(.target == "branch" and .enforcement == "active") | .id' | head -n1)
gh api "repos/$repo/rulesets/$ruleset_id" --jq '{
  rule_types: [.rules[].type],
  pull_request: (.rules[] | select(.type == "pull_request") | .parameters),
  status_checks: (.rules[] | select(.type == "required_status_checks") | .parameters)
}'
```

- `required_linear_history` is present.
- The `pull_request` rule requires a pull request, has
  `required_approving_review_count: 0`, and lists `squash` in
  `allowed_merge_methods`.
- If `require_extra_approval_for_unattributed_changes` is true, verify every
  pushed commit's attribution below; otherwise an extra approval would be
  required.
- The `required_status_checks` rule lists `Quality gate` and has
  `strict_required_status_checks_policy: true`.
- There is no unresolved settings conflict that would prevent a squash merge.

After the branch is pushed, verify the pushed commits are attributed:

```bash
for sha in $(git rev-list origin/main..HEAD); do
  login=$(gh api "repos/$repo/commits/$sha" --jq '.author.login // empty')
  [ -n "$login" ] || { printf 'Unattributed commit: %s\n' "$sha"; exit 1; }
done
```

If the API cannot confirm attribution, stop; do not treat it as verified. If the
ruleset cannot be read or these requirements do not match, stop and report the
mismatch. Do not weaken or change the ruleset or repository settings; those
changes belong to the maintainer, not this workflow. A non-admin token may still
read rulesets (`docs/tool-notes.md`), so retry once after checking
`gh auth status` before reporting an access failure.

## 7. Wait for the required checks

Confirm the PR head is the commit you just tested:

```bash
head_sha=$(git rev-parse HEAD)
pr_head=$(gh pr view "$pr" --json headRefOid --jq .headRefOid)
[ "$head_sha" = "$pr_head" ] || { echo 'PR head does not match local HEAD'; exit 1; }
```

Watch the required checks:

```bash
gh pr checks "$pr" --required --watch --interval 10
```

If the watch command is interrupted, re-run it; do not assume success. Then read
the required checks and require at least one result, with every result passing
and `Quality gate` present:

```bash
gh pr checks "$pr" --required --json name,bucket
gh pr checks "$pr" --required --json name,bucket --jq 'length > 0 and all(.[]; .bucket == "pass")'
gh pr checks "$pr" --required --json name --jq 'any(.[]; .name == "Quality gate")'
```

Pending, failing, skipping, missing, or unverifiable required checks are not
success. If `Quality gate` fails, fix the cause in scope, commit, and push; the
pre-push hook runs `pnpm check`, then wait for the required checks again. Do not
re-run failed jobs merely to turn them green, and do not merge while any
required check is not passing on the current head commit.

Then confirm the PR is mergeable and clean:

```bash
gh pr view "$pr" --json state,mergeable,mergeStateStatus,headRefOid
```

Require `state: OPEN`, `mergeable: MERGEABLE`, and a `mergeStateStatus` of
`CLEAN` or `UNSTABLE`. `UNSTABLE` is acceptable only because the required checks
were verified separately above; report any failing non-required checks. If the
status is `UNKNOWN`, re-read it a few times with a short pause; if it stays
unknown, stop. If it is `BEHIND`, update the branch (section 7.1). If it is
`DIRTY`, resolve conflicts. If it is `DRAFT`, stop and report; do not merge a
draft. If it is `BLOCKED` for a reason you cannot resolve, stop and report it;
do not use `--admin` or bypass the ruleset.

### 7.1 Update a behind or conflicting branch

Rebase onto the current trunk, never merge `main` into the feature branch:

```bash
git fetch origin
git rebase origin/main
```

If `main` moved but there are no conflicts, the rebase is still required because
the ruleset enforces strict, up-to-date required checks. After a successful
rebase, push with a lease; the pre-push hook runs `pnpm check`. If the hook is
unavailable, run `pnpm check` first. Then wait for checks again:

```bash
env -u HUSKY git push --force-with-lease origin "$branch"
```

If there are conflicts, resolve them only when the intended result is clear and
the resolution preserves unrelated work. Stage each resolved file explicitly and
continue without an editor:

```bash
git add -- <resolved paths>
GIT_EDITOR=true git rebase --continue
```

After resolving, force-push with `--force-with-lease`; the pre-push hook runs
`pnpm check` (run it manually first if the hook is unavailable), then wait for
the required checks on the new head. If the correct resolution is ambiguous,
abort and report the conflict without merging:

```bash
git rebase --abort
```

Do not use an interactive rebase. Do not force-push without
`--force-with-lease`.

## 8. Merge

Re-read the head and merge only that exact commit:

```bash
head_sha=$(git rev-parse HEAD)
pr_head=$(gh pr view "$pr" --json headRefOid --jq .headRefOid)
[ "$head_sha" = "$pr_head" ] || { echo 'PR head moved; re-verify the checks'; exit 1; }
gh pr merge "$pr" --squash --match-head-commit "$head_sha"
```

Use `--squash` only. Do not use `--merge`, `--rebase`, `--admin`, or `--auto`.
If the PR is already `MERGED`, skip the merge command and go to verification. If
the merge fails, report the exact error and state that the change did not merge;
do not retry with a different merge method or an administrative bypass. If the
failure is a stale head because `main` moved, return to section 7.1 and retry
only after the new head passes the required checks.

## 9. Clean up and verify the result

Verify the PR actually merged:

```bash
gh pr view "$pr" --json state,mergedAt,mergeCommit,url,headRefOid
```

Require `state: MERGED`, a non-null `mergedAt`, and a non-null
`mergeCommit.oid`. A green PR or a started merge is not success.

Fetch, return to `main`, and fast-forward:

```bash
git fetch origin --prune
git switch main
git pull --ff-only origin main
```

If `main` is checked out in another worktree and the switch fails, report it and
do not force the checkout. Then confirm the merge commit is on `origin/main`,
the local trunk matches it, and there are no tracked modifications:

```bash
merge_sha=$(gh pr view "$pr" --json mergeCommit --jq .mergeCommit.oid)
git merge-base --is-ancestor "$merge_sha" origin/main
git rev-list --count origin/main..HEAD
git status --porcelain=v1 --untracked-files=no
```

Require the ancestry check to succeed, the rev-list count to be `0`, and the
tracked status to be empty. If local `main` has diverged, stop and report it; do
not reset or force it.

Delete the merged branch. Delete the remote branch only if it still exists, and
delete the local branch only after switching away from it:

```bash
if [ "$branch" != "main" ]; then
  git branch -D "$branch"
  if git ls-remote --exit-code --heads origin "$branch" >/dev/null 2>&1; then
    gh api -X DELETE "repos/$repo/git/refs/heads/$branch"
  fi
fi
```

Delete the remote ref through the API rather than `git push --delete`, so
cleanup does not trigger the pre-push quality gate again. If the API reports
that the ref does not exist, treat it as already deleted. If a branch is checked
out in another worktree, leave it and report that cleanup step as incomplete. Do
not delete the checkout you are working in or a worktree you did not create for
this change.

Do not wait for or verify the Vercel production deployment, and do not wait for
or create a release tag. `CONTRIBUTING.md` describes continuous deployment from
`main` and automatic release tags; `.github/workflows/release.yml` also runs on
every push to `main`, but neither the deploy nor the tag is part of the merge
gate.

Report the PR URL, the merge commit SHA, confirmation that the required
`Quality gate` passed on the merged head, that `main` is up to date, and any
cleanup step that could not be completed. If any blocker prevented the merge,
say explicitly that the change did not merge and name the blocker.

## Stop conditions

Stop and report without merging when any of these is true:

- The repository is not `sdpilon/riposte`, the remote is wrong, or `gh` cannot
  authenticate.
- The working tree contains unrelated changes, or the branch contains unrelated
  commits.
- The local quality gate or a hook fails and cannot be fixed within the
  requested scope.
- A commit is unattributed and the ruleset's extra-approval requirement would
  block the merge.
- Squash merging is disabled, or the ruleset is missing, unreadable, or does not
  match the required `Quality gate`, linear-history, and zero-approval settings.
- A required check is pending, failing, skipping, missing, or unverifiable on
  the exact head being merged.
- The merge state is `DIRTY`, `BLOCKED`, `DRAFT`, or persistently `UNKNOWN`, or
  `UNSTABLE` while a required check is not passing.
- Spec Kit work, the Constitution check, or required documentation updates are
  missing for a product-behavior change.
- Conflict resolution would require guessing about the intended result.

Never use `--no-verify`, `--admin`, a force-push to `main`, a ruleset or
settings change, or a self-approval to get past one of these conditions.

## Sources

- `package.json` — `scripts.check`, `scripts.verify`, `scripts.test`.
- `.github/workflows/ci.yml` — `Quality gate` job, Node 22,
  `pnpm install --frozen-lockfile`, type-check, lint, format check, test.
- `.github/workflows/release.yml` — release tagging on pushes to `main`; outside
  the merge gate.
- `.husky/pre-push` — runs `pnpm check`; `.husky/pre-commit` — lint-staged;
  `.husky/_` is Husky's `core.hooksPath` target that dispatches to those hooks.
- `.github/PULL_REQUEST_TEMPLATE.md` — Summary, Test plan, Checklist headings.
- `CONTRIBUTING.md` — "Working with git", "Opening a pull request", "Branch
  protection".
- `CLAUDE.md` — "Git", "GitHub", "Process compliance".
- `AGENTS.md` — quality gate and Prettier workflow.
- `.specify/memory/constitution.md` — "Governance" compliance review.
- `docs/tool-notes.md` — ruleset read permissions for non-admin tokens.
- `gh pr merge --help` and `gh pr checks --help` — verified flag behavior for
  `--squash`, `--match-head-commit`, `--required`, and `--watch`.
