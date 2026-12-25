import Database from "better-sqlite3";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnv } from "@/config/env";
import { AUTH_BYPASS_USERNAME } from "@/lib/auth/bypass";
import { initializeSetupToken } from "@/lib/auth/setup";
import { createTestDb } from "@/lib/db";
import { listUsers, updateUserRole } from "@/lib/db/users";
import { adminRoutes } from "./admin";
import { setupRoutes } from "./setup";

let db: Database.Database;
vi.mock("@/lib/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/db")>(),
  getDb: () => db,
}));

const app = new Hono().route("/setup", setupRoutes).route("/admin", adminRoutes);
const credentials = { username: "owner", password: "123456789012", setupToken: "test-setup-token" };

function register(overrides: Record<string, unknown> = {}) {
  return app.request("/setup/admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...credentials, ...overrides }),
  });
}

describe("first administrator", () => {
  beforeEach(() => {
    db = createTestDb();
    vi.stubEnv("AUTH_BYPASS", "false");
    vi.stubEnv("SETUP_TOKEN", credentials.setupToken);
    vi.spyOn(console, "log").mockImplementation(() => {});
    resetEnv();
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetEnv();
  });

  it("rejects missing, malformed and incorrect tokens without creating a session", async () => {
    initializeSetupToken();
    expect(console.log).not.toHaveBeenCalled();
    for (const setupToken of [undefined, "", {}, "incorrect", "test-setup-tokex"]) {
      const response = await register({ setupToken });
      expect(response.status).toBe(403);
      expect(response.headers.has("set-cookie")).toBe(false);
      expect(await response.text()).not.toContain(credentials.setupToken);
    }
    expect(listUsers()).toHaveLength(0);
  });

  it("logs a generated token only during initial setup and keeps it out of public responses", async () => {
    vi.stubEnv("SETUP_TOKEN", "");
    resetEnv();
    initializeSetupToken();
    const log = vi.mocked(console.log).mock.calls[0][0] as string;
    expect(log).toMatch(/^Setup token: \S{32,}$/);
    const setupToken = log.slice("Setup token: ".length);
    expect(await (await app.request("/setup/status")).text()).not.toContain(setupToken);
    expect((await register()).status).toBe(403);
    const response = await register({ setupToken });
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain(setupToken);
    initializeSetupToken();
    expect(console.log).toHaveBeenCalledTimes(1);
  });

  it("allows only one concurrent registration and rejects token reuse", async () => {
    initializeSetupToken();
    const responses = await Promise.all([register(), register({ username: "other" })]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(listUsers()).toHaveLength(1);
    expect((await register({ username: "third" })).status).toBe(403);
    updateUserRole(listUsers()[0].id, "user");
    // Reopen the database without the process-local token cache.
    const snapshot = db.serialize();
    db.close();
    db = new Database(snapshot);
    initializeSetupToken();
    expect((await register({ username: "third" })).status).toBe(403);
  });

  it("requires 12 characters for setup and authenticated user creation", async () => {
    initializeSetupToken();
    expect((await register({ username: AUTH_BYPASS_USERNAME })).status).toBe(400);
    expect((await register({ password: "😀".repeat(6) })).status).toBe(400);
    const short = "12345678901";
    expect((await register({ password: short })).status).toBe(400);
    const response = await register();
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    const addUser = (password: unknown) => app.request("/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ username: "member", password }),
    });
    expect((await addUser(short)).status).toBe(400);
    expect((await addUser([credentials.password])).status).toBe(400);
    expect((await addUser(credentials.password)).status).toBe(201);
  });
});
