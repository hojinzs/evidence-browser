import { createHash } from "node:crypto";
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

// Process-local. Fixed-size keys keep even long, unknown usernames bounded.
const attempts = new Map<string, Attempts>();

export async function throttledLogin(username: string, password: string) {
  const key = createHash("sha256").update(username).digest("hex");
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
    for (const [oldest, candidate] of attempts) {
      if (!candidate.pending && candidate.blockedUntil <= now) {
        attempts.delete(oldest);
        break;
      }
    }
    if (attempts.size >= MAX_ENTRIES) return { retryAfter: 1 };
  }
  attempts.set(key, entry);
  entry.pending++;
  try {
    const result = await login(username, password);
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
          failures: entry.failures,
          cooldownSeconds: seconds,
        });
      }
    }
    return { result };
  } finally {
    entry.pending--;
    if (!entry.pending && !entry.failures) attempts.delete(key);
  }
}
