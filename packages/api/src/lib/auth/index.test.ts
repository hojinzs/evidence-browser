import type Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnv } from "@/config/env";
import { createTestDb } from "@/lib/db/index";
import { findSession } from "@/lib/db/sessions";
import { createUser, findUserByUsername } from "@/lib/db/users";
import { login, signSessionId, verifySignedCookie } from "./index";
import { throttledLogin } from "./login-throttle";

let testDb: Database.Database;

vi.mock("@/lib/db/index", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/db/index")>();
  return {
    ...original,
    getDb: () => testDb,
  };
});

describe("auth session signing and login", () => {
  const originalAuthSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    testDb = createTestDb();
    process.env.AUTH_SECRET = "test-auth-secret-for-signing";
    resetEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    testDb.close();
    if (originalAuthSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalAuthSecret;
    }
    resetEnv();
  });

  it("round-trips signed session IDs through cookie verification", () => {
    const sessionId = "session-123";

    const signed = signSessionId(sessionId);

    expect(signed).toMatch(/^session-123\.[a-f0-9]{64}$/);
    expect(verifySignedCookie(signed)).toBe(sessionId);
  });

  it("rejects tampered, malformed, and wrong-length signed cookies", () => {
    const signed = signSessionId("session-123");
    const lastChar = signed.at(-1);
    const tampered = `${signed.slice(0, -1)}${lastChar === "0" ? "1" : "0"}`;

    expect(verifySignedCookie(tampered)).toBeNull();
    expect(verifySignedCookie("session-123-without-dot")).toBeNull();
    expect(verifySignedCookie("session-123.abc")).toBeNull();
  });

  it("isolates real accounts when every unknown username slot is in cooldown", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const protectedUser = await createUser("protected", "correct-password", "user");
      const admin = await createUser("admin", "correct-password", "admin");
      for (let i = 0; i < 5; i++) {
        await throttledLogin("protected", "wrong-password");
      }
      for (let i = 0; i < 10_000; i++) {
        for (let j = 0; j < 5; j++) {
          await throttledLogin(`unknown-${i}`, "wrong-password");
        }
      }
      expect(await throttledLogin("admin", "correct-password")).toMatchObject({
        result: { user: { id: admin.id } },
      });
      expect(await throttledLogin("unknown-9999", "wrong-password")).toEqual({ retryAfter: 30 });
      expect(await throttledLogin("overflow", "wrong-password")).toEqual({ result: null });
      expect(await throttledLogin("unknown-0", "wrong-password")).toEqual({ result: null });
      expect(await throttledLogin("protected", "correct-password")).toEqual({ retryAfter: 30 });
      expect(warn).toHaveBeenCalledTimes(10_001);
      expect(warn.mock.calls[0][1]).toEqual({
        userId: protectedUser.id, failures: 5, cooldownSeconds: 30,
      });
      expect(warn.mock.calls[1][1]).toEqual({ failures: 5, cooldownSeconds: 30 });
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it("returns null for invalid passwords", async () => {
    await createUser("admin", "correct-password", "admin");

    await expect(login(findUserByUsername("admin"), "wrong-password")).resolves.toBeNull();
  });

  it("returns a signed session and public user on successful login", async () => {
    const user = await createUser("admin", "correct-password", "admin");

    const result = await login(findUserByUsername("admin"), "correct-password");

    expect(result).not.toBeNull();
    expect(result?.user).toEqual({
      id: user.id,
      username: "admin",
      role: "admin",
    });
    expect(result?.user).not.toHaveProperty("password");

    const sessionId = verifySignedCookie(result!.signedSessionId);
    expect(sessionId).toEqual(expect.any(String));
    expect(findSession(sessionId!)).toMatchObject({
      id: sessionId,
      user_id: user.id,
    });
  });
});
