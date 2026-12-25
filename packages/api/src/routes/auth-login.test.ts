import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { login } from "@/lib/auth";
import { throttledLogin } from "@/lib/auth/login-throttle";
import { authRoutes } from "./auth";

vi.mock("@/config/env", () => ({ getEnv: () => ({ AUTH_LOCAL_ENABLED: true }) }));
vi.mock("@/lib/db/users", () => ({
  findUserByUsername: (username: string) => ({ id: `id-${username}` }),
}));
vi.mock("@/lib/auth", () => ({ login: vi.fn(), SESSION_COOKIE_NAME: "session" }));

function attempt(username: unknown, password: unknown = "wrong-password") {
  return authRoutes.request("/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

async function failLogins(username: string, count = 5) {
  for (let i = 0; i < count; i++) {
    expect((await attempt(username)).status).toBe(401);
  }
}

describe("local login throttling", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.mocked(login).mockReset().mockResolvedValue(null);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("backs off per username and skips password verification during cooldown", async () => {
    await failLogins("backoff");
    expect(console.warn).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("wrong-password");

    const blocked = await attempt("backoff");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("30");
    expect(login).toHaveBeenCalledTimes(5);
    expect((await attempt("other")).status).toBe(401);

    vi.setSystemTime(Date.now() + 30_000);
    await failLogins("backoff", 1);
    const next = await attempt("backoff");
    expect(next.status).toBe(429);
    expect(next.headers.get("Retry-After")).toBe("60");
  });

  it("keeps active cooldowns when the username cache fills", async () => {
    await failLogins("protected");
    for (let i = 0; i < 10_000; i++) {
      await throttledLogin(`other-${i}`, "wrong-password");
    }
    expect((await attempt("protected")).status).toBe(429);
  });

  it("forgets failures after 15 minutes of inactivity", async () => {
    await failLogins("expiry");
    vi.setSystemTime(Date.now() + 15 * 60_000);
    await failLogins("expiry");
  });

  it("resets on successful authentication", async () => {
    await failLogins("reset", 4);
    vi.mocked(login).mockResolvedValueOnce({
      user: { id: "1", username: "reset", role: "user" },
      signedSessionId: "signed",
    });
    expect((await attempt("reset", "correct-password")).status).toBe(200);
    await failLogins("reset");
  });

  it("counts requests still waiting on password verification", async () => {
    vi.mocked(login).mockImplementation(
      () => new Promise<null>((resolve) => setImmediate(() => resolve(null)))
    );
    const responses = await Promise.all(Array.from({ length: 8 }, () => attempt("parallel")));
    expect(responses.filter((response) => response.status === 429)).toHaveLength(3);
    expect(login).toHaveBeenCalledTimes(5);
  });

  it("releases reservations after internal errors without recording a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(login).mockRejectedValueOnce(new Error("temporary error"));
    expect((await attempt("exception")).status).toBe(500);
    await failLogins("exception");
  });

  it("rejects non-string credentials before authenticating", async () => {
    expect((await attempt(["name"])).status).toBe(400);
    expect((await attempt("malformed", {})).status).toBe(400);
    expect(login).not.toHaveBeenCalled();
  });
});
