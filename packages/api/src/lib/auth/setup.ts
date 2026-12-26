import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type Database from "better-sqlite3";
import { getEnv } from "@/config/env";
import { getDb } from "@/lib/db";
import { countAdmins, isSetupTokenConsumed } from "@/lib/db/users";
import { AUTH_BYPASS_USERNAME, isAuthBypassEnabled } from "./bypass";

// A null entry marks a consumed token, including a configured SETUP_TOKEN.
const setupTokens = new WeakMap<Database.Database, string | null>();

export function hasRealAdmin(): boolean {
  return countAdmins({ excludeUsername: AUTH_BYPASS_USERNAME }) > 0;
}

export function initializeSetupToken(): void {
  if (isAuthBypassEnabled()) return;
  const db = getDb();
  if (setupTokens.has(db)) return;
  if (hasRealAdmin()) {
    setupTokens.set(db, null);
    return;
  }
  const configured = getEnv().SETUP_TOKEN;
  const token = configured || randomBytes(32).toString("base64url");
  setupTokens.set(db, token);
  if (!configured) console.log(`Setup token: ${token}`);
}

export function verifySetupToken(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const db = getDb();
  const token = setupTokens.has(db) ? setupTokens.get(db) : getEnv().SETUP_TOKEN;
  if (!token) return null;
  const expected = Buffer.from(token);
  const supplied = Buffer.from(value);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  const fingerprint = createHash("sha256").update(expected).digest("hex");
  return isSetupTokenConsumed(fingerprint) ? null : fingerprint;
}

export function consumeSetupToken(): void {
  setupTokens.set(getDb(), null);
}

export function validateNewCredentials(username: unknown, password: unknown): string | null {
  if (typeof username !== "string" || !username.trim() || username === AUTH_BYPASS_USERNAME) {
    return "A valid username is required";
  }
  if (typeof password !== "string" || Array.from(password).length < 12) {
    return "Password must be at least 12 characters";
  }
  return null;
}
