/**
 * Decides whether `main`'s head commit should become a release tag.
 *
 * Prints the next tag (e.g. `v0.2.0`) when there is something to release, and
 * nothing otherwise. `release.sh` does the tagging; keeping the decision here
 * means it is side-effect free and unit-tested (tests/unit/next-version.test.ts).
 *
 * Rules, kept in step with CONTRIBUTING.md:
 *   - Conventional Commit type `feat` -> minor, `fix` -> patch.
 *   - A breaking marker (`type!:` in the subject, or a `BREAKING CHANGE:`
 *     footer) -> major, whatever the type. On a pre-1.0 tree that means an
 *     explicit `v1.0.0`, so use the marker deliberately.
 *   - Every other type (`docs`, `chore`, `refactor`, ...) releases nothing.
 *   - The base is the highest `vX.Y.Z` tag reachable from HEAD. Tags that don't
 *     match that shape (e.g. the historical `pre-code`) are ignored.
 *   - With no `vX.Y.Z` tag yet, only the pushed commit counts, not all of
 *     history -- otherwise the first release would absorb every commit ever
 *     made and could jump straight to a major.
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;
const BUMPS = ["patch", "minor", "major"];

export function parseTag(tag) {
  const match = TAG_PATTERN.exec(tag);
  return match ? match.slice(1).map(Number) : null;
}

/** Highest `vX.Y.Z` tag in a list, comparing numerically (`v0.10.0 > v0.9.0`). */
export function highestTag(tags) {
  let highest = null;
  for (const tag of tags) {
    const version = parseTag(tag);
    if (!version) continue;
    if (!highest || compareVersions(version, highest.version) > 0) {
      highest = { tag, version };
    }
  }
  return highest?.tag ?? null;
}

function compareVersions(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

/** Semver bump a single commit message asks for, or null for none. */
export function commitBump(message) {
  const [subject = "", ...body] = message.trim().split("\n");
  if (isBreaking(subject, body.join("\n"))) return "major";

  const type = /^([a-z]+)(?:\([^)]*\))?:/.exec(subject)?.[1];
  if (type === "feat") return "minor";
  if (type === "fix") return "patch";
  return null;
}

function isBreaking(subject, body) {
  if (/^[a-z]+(?:\([^)]*\))?!:/.test(subject)) return true;
  return /^BREAKING[ -]CHANGE:/m.test(body);
}

/** Highest bump across a set of commit messages, or null if none qualify. */
export function releaseBump(messages) {
  let highest = null;
  for (const message of messages) {
    const bump = commitBump(message);
    if (bump && (!highest || BUMPS.indexOf(bump) > BUMPS.indexOf(highest))) {
      highest = bump;
    }
  }
  return highest;
}

/** Tag to cut, or null when nothing qualifies. */
export function nextTag(lastTag, bump) {
  const [major, minor, patch] = (lastTag && parseTag(lastTag)) || [0, 0, 0];
  if (bump === "major") return `v${major + 1}.0.0`;
  if (bump === "minor") return `v${major}.${minor + 1}.0`;
  if (bump === "patch") return `v${major}.${minor}.${patch + 1}`;
  return null;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

/** Commits that a tag cut now would be the first release of. */
function commitsToRelease() {
  const tags = git(["tag", "--merged", "HEAD", "--list", "v*"]).split("\n");
  const lastTag = highestTag(tags);

  const raw = lastTag
    ? git(["log", "--format=%B%x1e", `${lastTag}..HEAD`])
    : git(["log", "-1", "--format=%B", "HEAD"]);

  const messages = raw
    .split("\x1e")
    .map((message) => message.trim())
    .filter(Boolean);

  return { lastTag, messages };
}

function main() {
  const { lastTag, messages } = commitsToRelease();
  const bump = releaseBump(messages);
  const tag = nextTag(lastTag, bump);

  if (!tag) {
    const since = lastTag ?? "the first commit";
    process.stderr.write(
      `No feat/fix/breaking commit since ${since}; nothing to tag.\n`,
    );
    return;
  }

  process.stderr.write(
    `Cutting ${tag} (${bump}) for ${messages.length} commit(s) since ${lastTag ?? "the first commit"}.\n`,
  );
  console.log(tag);
}

/**
 * Whether this file was run as a script rather than imported by the tests.
 * Both sides are resolved first: comparing `import.meta.url` to the raw
 * `process.argv[1]` silently no-ops whenever the path reaches the file through
 * a symlink (macOS `/var` -> `/private/var` is enough to hit it).
 */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(process.argv[1])
    );
  } catch {
    return false;
  }
}

if (isMain()) {
  main();
}
