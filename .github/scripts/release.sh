#!/usr/bin/env bash
# Cuts a release tag for a qualifying merge onto `main`.
#
# Tags only: nothing here writes a commit back to `main`, and nothing here is on
# the Vercel deploy path -- the deploy already tracks `main` HEAD. A squash
# merge replays the PR's tree verbatim, so the commit this tags holds exactly the
# content the required `Quality gate` status check passed on the PR, which is why
# this workflow can run after the merge instead of duplicating the gate.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

tag="$(node "$script_dir/next-version.mjs")"
if [[ -z "$tag" ]]; then
  echo "Nothing to release."
  exit 0
fi

# A re-run of the same push must not try to re-cut a tag that already exists.
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
  echo "Tag $tag already exists; nothing to do."
  exit 0
fi

git tag -a "$tag" -m "$tag"
git push origin "refs/tags/$tag"

gh release create "$tag" --verify-tag --title "$tag" --generate-notes
