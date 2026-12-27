import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";

const workflow = load(readFileSync(".github/workflows/changeset.yml", "utf8"));
const steps = workflow.jobs.changeset.steps;
const version = steps.find(step => step.id === "version");

test("the live label bypass and verified release both keep the required job green", () => {
  assert.deepEqual(workflow.permissions, { contents: "read", "pull-requests": "read" });
  assert.equal(workflow.jobs.changeset.if, undefined);
  assert.match(steps.find(step => step.id === "labels").run, /skip-changeset/);
  assert.equal(version.if, "steps.labels.outputs.skip != 'true'");
  assert.deepEqual(version.env, {
    HEAD_REPO: "${{ github.event.pull_request.head.repo.full_name }}",
    HEAD_BRANCH: "${{ github.head_ref }}",
    PR_AUTHOR: "${{ github.event.pull_request.user.login }}",
    PR_HEAD: "${{ github.event.pull_request.head.sha }}",
    PR_BASE: "${{ github.event.pull_request.base.sha }}",
  });
  for (const step of steps.slice(-2)) {
    assert.equal(step.if, "steps.labels.outputs.skip != 'true' && steps.version.outputs.verified != 'true'");
  }
  assert.doesNotMatch(version.run, /\$\{\{/);
});

function verify(t, overrides = {}, extra = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "changeset-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const write = (path, data) => writeFileSync(join(cwd, path), data);
  const run = (cmd, args, env) => execFileSync(cmd, args, {
    cwd, env, encoding: "utf8", stdio: "pipe",
  }).trim();
  const git = (...args) => run("git", args);
  function snapshot() {
    git("add", "-A");
    git("-c", "user.name=Fixture", "-c", "user.email=test@example.org", "commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  }

  git("init", "-q");
  mkdirSync(join(cwd, ".changeset"));
  mkdirSync(join(cwd, "packages"));
  write(".changeset/bump.md", "patch");
  write("packages/package.json", '{"version":"1.0.0"}');
  // Stand in for npm so the workflow runs offline against real Git trees.
  write("npm", `#!/bin/bash
set -e
if [[ "$1" == ci ]]; then exit 0; fi
[[ "$*" == 'run changeset:version' ]]
rm .changeset/bump.md
printf '%s' '{"version":"1.0.1"}' > packages/package.json
echo release > packages/CHANGELOG.md
echo lock > package-lock.json
if [[ -n "$VERSION_EXIT" ]]; then exit "$VERSION_EXIT"; fi
`);
  chmodSync(join(cwd, "npm"), 0o755);
  const base = snapshot();
  run("bash", ["npm", "run", "changeset:version"]);
  for (const [path, data] of Object.entries(extra)) write(path, data);
  const head = snapshot();
  write("output", "");
  run("bash", ["-c", version.run], {
    ...process.env, PATH: cwd + ":" + process.env.PATH,
    PR_BASE: base, PR_HEAD: head, RUNNER_TEMP: cwd, GITHUB_OUTPUT: join(cwd, "output"),
    HEAD_BRANCH: "changeset-release/main", PR_AUTHOR: "github-actions[bot]",
    GITHUB_REPOSITORY: "owner/repo", HEAD_REPO: "owner/repo", ...overrides,
  });
  return readFileSync(join(cwd, "output"), "utf8").trim();
}

test("exact bot release passes without a label", t => {
  assert.equal(verify(t), "verified=true");
});

for (const [name, env] of Object.entries({
  fork: { HEAD_REPO: "fork/repo" },
  human: { PR_AUTHOR: "person" },
  ordinary: { HEAD_BRANCH: "feature" },
  "failed generation": { VERSION_EXIT: "1" },
})) {
  test(`${name} falls back to normal checks`, t => assert.equal(verify(t, env), ""));
}

for (const [name, extra] of Object.entries({
  source: { "packages/index.js": "extra" },
  dependency: { "packages/package.json": '{"version":"1.0.1","dependencies":{"foo":"1"}}' },
  script: { "packages/package.json": '{"version":"1.0.1","scripts":{"test":"true"}}' },
  lockfile: { "package-lock.json": "other" },
  changelog: { "packages/CHANGELOG.md": "other" },
})) {
  test(`extra ${name} falls back to normal checks`, t => assert.equal(verify(t, {}, extra), ""));
}
