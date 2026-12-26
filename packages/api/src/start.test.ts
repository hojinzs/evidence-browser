import { afterEach, expect, it, vi } from "vitest";
import { getEnv, resetEnv } from "./config/env";
import { authRoutes } from "./routes/auth";

vi.mock("./server", () => ({}));
vi.mock("./lib/auth/login-throttle", () => ({
  throttledLogin: async () => ({ result: { signedSessionId: "test-session", user: {} } }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnv();
});

it("starts in production and requires a non-default secret for Secure sessions", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const { server } = await import("./start");
  await server;
  expect(process.env.NODE_ENV).toBe("production");

  for (const secret of [undefined, "", "  ", "evidence-browser-default-secret-change-me"]) {
    vi.stubEnv("AUTH_SECRET", secret);
    expect(getEnv).toThrow(/AUTH_SECRET must be explicitly set/);
  }

  vi.stubEnv("AUTH_SECRET", "test-secret");
  const response = await authRoutes.request("/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "test", password: "password" }),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toMatch(/; Secure(?:;|$)/);
});
