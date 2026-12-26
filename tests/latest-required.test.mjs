import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

function latest(contexts) {
  return JSON.parse(execFileSync("jq", ["-f", ".github/latest-required.jq"], {
    input: JSON.stringify(contexts),
    encoding: "utf8",
    stdio: "pipe",
  }));
}

const check = {
  name: "changeset",
  checkSuite: { app: { id: "ci" } },
  isRequired: true,
  databaseId: 10,
  status: "COMPLETED",
  conclusion: "FAILURE",
};

test("a newer label event supersedes a failure regardless of response order", () => {
  const green = { ...check, databaseId: 11, conclusion: "SUCCESS" };
  assert.deepEqual(latest([green, check]), [green]);
  const pending = { ...check, databaseId: 12, status: "QUEUED", conclusion: null };
  assert.deepEqual(latest([green, pending]), [pending]);
  const removed = { ...check, databaseId: 13 };
  assert.deepEqual(latest([removed, green, pending]), [removed]);
});

test("retain independent required apps and latest commit statuses", () => {
  const other = { ...check, checkSuite: { app: { id: "other" } }, databaseId: 9 };
  const optional = { ...check, isRequired: false, databaseId: 11 };
  const status = { context: "changeset", isRequired: true, createdAt: "a", state: "ERROR" };
  const current = { ...status, createdAt: "b", state: "SUCCESS" };
  assert.deepEqual(latest([optional, other, check, current, status]), [check, other, current]);
});

test("a newer cancellation or timeout supersedes an older success", () => {
  const green = { ...check, conclusion: "SUCCESS" };
  for (const conclusion of ["CANCELLED", "TIMED_OUT"]) {
    const failed = { ...check, databaseId: 11, conclusion };
    assert.deepEqual(latest([failed, green]), [failed]);
  }
});

test("required runs without usable IDs cannot pass by response order", () => {
  const green = { ...check, conclusion: "SUCCESS" };
  for (const databaseId of [undefined, null, "11"]) {
    const invalid = { ...check, databaseId };
    assert.throws(() => latest([invalid]), /numeric databaseId/);
    assert.throws(() => latest([invalid, green]), /numeric databaseId/);
  }
  assert.throws(() => latest([{ ...check, checkSuite: null }]), /app ID/);
});
