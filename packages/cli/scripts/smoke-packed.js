const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

// Keep the potentially networked install separate from the Vitest suite.
const project = mkdtempSync(join(tmpdir(), "eb-packed-"));
const bin = join(project, "node_modules", ".bin", "eb");

function eb(args, expectedStatus = 0) {
  const result = spawnSync(bin, args, { cwd: project, encoding: "utf8" });
  if (result.error) throw result.error;
  assert.equal(result.status, expectedStatus, `eb ${args.join(" ")}\n${result.stdout}${result.stderr}`);
  return result;
}

try {
  execFileSync("npm", ["pack", "--pack-destination", project], {
    cwd: join(__dirname, ".."),
    stdio: "inherit",
  });
  const tarballs = readdirSync(project).filter((name) => name.endsWith(".tgz"));
  assert.equal(tarballs.length, 1);
  writeFileSync(join(project, "package.json"), '{"private":true}\n');
  execFileSync("npm", [
    "install", "--prefer-offline", "--no-audit", "--no-fund",
    "--fetch-retries=1", "--fetch-retry-mintimeout=1000", "--fetch-timeout=15000",
    join(project, tarballs[0]),
  ], { cwd: project, stdio: "inherit", timeout: 120_000 });

  const packageDir = join(project, "node_modules", "evidence-browser-cli");
  assert.ok(statSync(join(packageDir, "skills", "evidence-browser", "SKILL.md")).isFile());
  const manifest = join(packageDir, "package.json");
  const installed = require(manifest);
  const shared = "@evidence-browser/shared";
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
    assert.equal(installed[field]?.[shared], undefined, `Unexpected ${shared} in ${field}`);
  }
  // A workspace fallback would mask a missing vendored validator.
  assert.throws(() => createRequire(manifest).resolve(shared), { code: "MODULE_NOT_FOUND" });

  mkdirSync(join(project, "docs"));
  writeFileSync(join(project, "docs", "index.md"), "# Packed CLI\n");
  eb(["bundle", "create", "docs", "--title", "Packed CLI", "--output", "docs.zip"]);
  assert.match(eb(["bundle", "validate", "docs.zip"]).stdout, /Bundle is valid: Packed CLI/);

  assert.match(eb(["upload", "docs.zip"], 1).stderr, /required option '--workspace <slug>'/);
  const nonZip = eb(["upload", "docs/index.md", "--workspace", "smoke", "--replace"], 1);
  assert.match(nonZip.stderr, /File must be a \.zip/);
  console.log("Packed CLI smoke test passed.");
} finally {
  rmSync(project, { recursive: true, force: true });
}
