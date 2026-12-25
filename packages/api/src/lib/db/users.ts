import { hash, verify } from "@node-rs/argon2";
import type Database from "better-sqlite3";
import type { UserPublic } from "@evidence-browser/shared/api/types";
import { getDb } from "./index";

export interface User extends UserPublic {
  email: string | null;
  password: string | null;
}

function db(): Database.Database {
  return getDb();
}

export async function createUser(
  username: string,
  plainPassword: string,
  role: "admin" | "user"
): Promise<UserPublic> {
  const hashed = await hash(plainPassword);
  const stmt = db().prepare(
    `INSERT INTO users (username, password, role) VALUES (?, ?, ?) RETURNING id, username, role, created_at, updated_at`
  );
  return stmt.get(username, hashed, role) as UserPublic;
}

export function isSetupTokenConsumed(fingerprint: string): boolean {
  return !!db().prepare("SELECT 1 FROM consumed_setup_tokens WHERE fingerprint = ?").get(fingerprint);
}

export async function createFirstAdmin(
  username: string,
  plainPassword: string,
  bypassUsername: string,
  fingerprint: string
): Promise<UserPublic | undefined> {
  const hashed = await hash(plainPassword);
  // Serialize the checks and both writes after the asynchronous password hash.
  const database = db();
  return database.transaction(() => {
    if (countAdmins({ excludeUsername: bypassUsername }) || isSetupTokenConsumed(fingerprint)) {
      return undefined;
    }
    const user = database.prepare(
      `INSERT INTO users (username, password, role) VALUES (?, ?, 'admin')
       RETURNING id, username, role, created_at, updated_at`
    ).get(username, hashed) as UserPublic;
    database.prepare("INSERT INTO consumed_setup_tokens (fingerprint) VALUES (?)").run(fingerprint);
    return user;
  }).immediate();
}

export async function verifyPassword(
  plainPassword: string,
  hashedPassword: string
): Promise<boolean> {
  return verify(hashedPassword, plainPassword);
}

export function findUserByUsername(username: string): User | undefined {
  const stmt = db().prepare(`SELECT * FROM users WHERE username = ?`);
  return stmt.get(username) as User | undefined;
}

export function findUserByEmail(email: string): User | undefined {
  const stmt = db().prepare(`SELECT * FROM users WHERE email = ?`);
  return stmt.get(email) as User | undefined;
}

export function findUserById(id: string): User | undefined {
  const stmt = db().prepare(`SELECT * FROM users WHERE id = ?`);
  return stmt.get(id) as User | undefined;
}

export function findUserPublicById(id: string): UserPublic | undefined {
  const stmt = db().prepare(
    `SELECT id, username, role, created_at, updated_at FROM users WHERE id = ?`
  );
  return stmt.get(id) as UserPublic | undefined;
}

export function listUsers(): UserPublic[] {
  const stmt = db().prepare(
    `SELECT id, username, role, created_at, updated_at FROM users ORDER BY created_at`
  );
  return stmt.all() as UserPublic[];
}

export function countAdmins(options?: { excludeUsername?: string }): number {
  const excludeUsername = options?.excludeUsername;
  const stmt = excludeUsername
    ? db().prepare(
        `SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND username != ?`
      )
    : db().prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin'`);
  const row = (excludeUsername ? stmt.get(excludeUsername) : stmt.get()) as {
    count: number;
  };
  return row.count;
}

export function updateUserRole(id: string, role: "admin" | "user"): boolean {
  const stmt = db().prepare(
    `UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?`
  );
  const result = stmt.run(role, id);
  return result.changes > 0;
}

export function createPasswordlessUser(params: {
  username: string;
  email: string | null;
  role: "admin" | "user";
}): UserPublic {
  const stmt = db().prepare(
    `INSERT INTO users (username, email, password, role)
     VALUES (?, ?, NULL, ?)
     RETURNING id, username, role, created_at, updated_at`
  );
  return stmt.get(params.username, params.email, params.role) as UserPublic;
}

export async function updateUserPassword(
  id: string,
  plainPassword: string
): Promise<boolean> {
  const hashed = await hash(plainPassword);
  const stmt = db().prepare(
    `UPDATE users SET password = ?, updated_at = datetime('now') WHERE id = ?`
  );
  const result = stmt.run(hashed, id);
  return result.changes > 0;
}

export function deleteUser(id: string): boolean {
  const stmt = db().prepare(`DELETE FROM users WHERE id = ?`);
  const result = stmt.run(id);
  return result.changes > 0;
}
