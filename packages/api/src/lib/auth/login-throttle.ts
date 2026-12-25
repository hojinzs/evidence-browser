import { createHash } from "node:crypto";
import { findUserByUsername } from "@/lib/db/users";
import { login } from "./index";

const FAILURE_LIMIT = 5;
const RESET_MS = 15 * 60_000;
const MAX_ENTRIES = 10_000;

type Attempts = {
  failures: number;
  pending: number;
  blockedUntil: number;
  lastFailure: number;
};

// Unknown names can only displace other unknowns, never an account's cooldown.
const accountAttempts = new Map<string, Attempts>();
const unknownAttempts = new Map<string, Attempts>();

// Prefer idle accounts. If all are blocked or in flight, make room for
// unrelated logins by dropping a cooldown before an active reservation.
function accountToEvict(now: number): string {
  let oldestBlocked: string | undefined;
  for (const [id, candidate] of accountAttempts) {
    if (candidate.pending) continue;
    if (candidate.blockedUntil <= now) return id;
    oldestBlocked ??= id;
  }
  return oldestBlocked ?? accountAttempts.keys().next().value!;
}

export async function throttledLogin(username: string, password: string) {
  const user = findUserByUsername(username);
  const attempts = user ? accountAttempts : unknownAttempts;
  const key = user?.id ?? createHash("sha256").update(username).digest("hex");
  const now = Date.now();
  const entry = attempts.get(key) ?? {
    failures: 0,
    pending: 0,
    blockedUntil: 0,
    lastFailure: 0,
  };
  if (now - entry.lastFailure >= RESET_MS) {
    entry.failures = 0;
  }
  if (entry.blockedUntil > now) {
    return { retryAfter: Math.ceil((entry.blockedUntil - now) / 1000) };
  }

  // Reserve before awaiting password verification. After a cooldown only
  // one probe may run until it succeeds or starts another cooldown.
  if (entry.pending >= Math.max(1, FAILURE_LIMIT - entry.failures)) {
    return { retryAfter: 1 };
  }
  attempts.delete(key);
  if (attempts.size >= MAX_ENTRIES) {
    // Unknown names never run password verification, so evict in insertion order.
    attempts.delete(user ? accountToEvict(now) : unknownAttempts.keys().next().value!);
  }
  attempts.set(key, entry);
  entry.pending++;
  try {
    const result = await login(user, password);
    if (result) {
      entry.failures = 0;
      entry.blockedUntil = 0;
    } else {
      entry.lastFailure = Date.now();
      entry.failures++;
      if (entry.failures >= FAILURE_LIMIT) {
        const seconds = Math.min(300, 30 * 2 ** (entry.failures - FAILURE_LIMIT));
        entry.blockedUntil = entry.lastFailure + seconds * 1000;
        console.warn("Repeated local login failures", {
          ...(user && { userId: user.id }),
          failures: entry.failures,
          cooldownSeconds: seconds,
        });
      }
    }
    return { result };
  } finally {
    entry.pending--;
    if (!entry.pending && !entry.failures && attempts.get(key) === entry) attempts.delete(key);
  }
}
