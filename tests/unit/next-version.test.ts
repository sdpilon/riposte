import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import {
  commitBump,
  highestTag,
  nextTag,
  releaseBump,
} from "../../.github/scripts/next-version.mjs";

const scriptPath = fileURLToPath(
  new URL("../../.github/scripts/next-version.mjs", import.meta.url),
);

/**
 * Git exports `GIT_DIR` and friends to hooks, so without stripping them a run
 * from a pre-push hook (i.e. `pnpm check` inside `.husky/pre-push`) points every
 * throwaway-repo command at *this* repository instead — and `git init` rewrites
 * its config. Only the author/committer identity is supplied, and only env vars
 * the tests actually need survive.
 */
const throwawayRepoEnv = () => {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    "GIT_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
    "GIT_COMMON_DIR",
    "GIT_NAMESPACE",
    "GIT_PREFIX",
  ]) {
    delete env[key];
  }
  return {
    ...env,
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  };
};

describe("commitBump", () => {
  it.each([
    ["feat: add sorting", "minor"],
    ["feat(ui): add sorting", "minor"],
    ["fix: correct timezone", "patch"],
    ["fix(api): correct timezone", "patch"],
    ["feat!: drop the v1 env var", "major"],
    ["fix(core)!: change the fingerprint shape", "major"],
    ["chore: bump deps", null],
    ["docs: reword setup", null],
    ["refactor: split classifier", null],
    ["Merge pull request #12 from a/b", null],
    ["", null],
  ])("%s -> %s", (message, expected) => {
    expect(commitBump(message)).toBe(expected);
  });

  it("treats a BREAKING CHANGE footer as a major bump, whatever the type", () => {
    const message =
      "chore: rework storage\n\nBREAKING CHANGE: the schema moved";
    expect(commitBump(message)).toBe("major");
  });

  it("does not read a breaking marker out of prose in the body", () => {
    const message = "docs: explain that a BREAKING CHANGE: marker releases";
    expect(commitBump(message)).toBe(null);
  });
});

describe("releaseBump", () => {
  it("takes the highest bump in the range", () => {
    expect(releaseBump(["docs: x", "fix: y", "feat: z"])).toBe("minor");
    expect(releaseBump(["feat: z", "fix!: y"])).toBe("major");
  });

  it("returns null when nothing qualifies", () => {
    expect(releaseBump(["chore: x", "docs: y"])).toBe(null);
    expect(releaseBump([])).toBe(null);
  });
});

describe("highestTag", () => {
  it("compares numerically, not lexically", () => {
    expect(highestTag(["v0.9.0", "v0.10.0", "v0.2.1"])).toBe("v0.10.0");
  });

  it("ignores tags that are not vX.Y.Z", () => {
    expect(highestTag(["pre-code"])).toBe(null);
    expect(highestTag(["pre-code", "v1.2.3-rc.1", "v1.2.3"])).toBe("v1.2.3");
  });
});

describe("nextTag", () => {
  it("bumps from the last tag", () => {
    expect(nextTag("v1.2.3", "major")).toBe("v2.0.0");
    expect(nextTag("v1.2.3", "minor")).toBe("v1.3.0");
    expect(nextTag("v1.2.3", "patch")).toBe("v1.2.4");
  });

  it("starts from 0.0.0 when there is no tag yet", () => {
    expect(nextTag(null, "minor")).toBe("v0.1.0");
    expect(nextTag(null, "patch")).toBe("v0.0.1");
  });

  it("returns null when nothing qualifies", () => {
    expect(nextTag("v1.2.3", null)).toBe(null);
  });

  it("falls back to 0.0.0 for a tag it cannot parse", () => {
    expect(nextTag("pre-code", "minor")).toBe("v0.1.0");
  });
});

describe("next-version CLI against a real repository", () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
  });

  function repo(
    commits: string[],
    release?: { tag: string; after: number },
  ): string {
    const dir = mkdtempSync(join(tmpdir(), "riposte-release-"));
    dirs.push(dir);
    writeFileSync(join(dir, "file.txt"), "x");

    const git = (args: string[]) =>
      execFileSync("git", args, {
        cwd: dir,
        env: throwawayRepoEnv(),
        encoding: "utf8",
      });

    git(["init", "-q"]);
    commits.forEach((message, index) => {
      git(["commit", "-q", "--allow-empty", "-m", message]);
      if (release && release.after === index + 1) {
        git(["tag", "-a", release.tag, "-m", release.tag]);
      }
    });
    return dir;
  }

  function decide(dir: string): string {
    return execFileSync(process.execPath, [scriptPath], {
      cwd: dir,
      env: throwawayRepoEnv(),
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    }).trim();
  }

  it("tags a feat merged on top of the last release", () => {
    const dir = repo(["chore: scaffold", "feat: add sorting"], {
      tag: "v0.1.0",
      after: 1,
    });
    expect(decide(dir)).toBe("v0.2.0");
  });

  it("prints nothing when the head commit does not qualify", () => {
    const dir = repo(["feat: add sorting", "docs: reword"], {
      tag: "v0.1.0",
      after: 1,
    });
    expect(decide(dir)).toBe("");
  });

  it("prints nothing when the last release is HEAD", () => {
    const dir = repo(["feat: add sorting"], { tag: "v0.1.0", after: 1 });
    expect(decide(dir)).toBe("");
  });

  it("counts a qualifying commit that a later non-qualifying merge did not release", () => {
    const dir = repo(["chore: scaffold", "fix: timezone", "docs: reword"], {
      tag: "v0.1.0",
      after: 1,
    });
    expect(decide(dir)).toBe("v0.1.1");
  });

  it("does not absorb all of history into the first release", () => {
    const dir = repo(["feat!: early rewrite", "fix: later typo"]);
    expect(decide(dir)).toBe("v0.0.1");
  });

  it("ignores a non-semver tag when locating the last release", () => {
    const dir = repo(["feat: add sorting"], { tag: "pre-code", after: 1 });
    expect(decide(dir)).toBe("v0.1.0");
  });

  it("still runs when the script is reached through a symlink", () => {
    // Regression: comparing import.meta.url to a raw argv[1] silently no-ops
    // when the path is symlinked (macOS /var -> /private/var is enough).
    const dir = repo(["feat: add sorting"]);
    const linkedDir = join(dir, "linked-scripts");
    symlinkSync(dirname(scriptPath), linkedDir, "dir");

    const output = execFileSync(
      process.execPath,
      [join(linkedDir, "next-version.mjs")],
      {
        cwd: dir,
        env: throwawayRepoEnv(),
        stdio: ["ignore", "pipe", "pipe"],
        encoding: "utf8",
      },
    ).trim();

    expect(output).toBe("v0.1.0");
  });
});
