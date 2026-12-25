import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnv } from "@/config/env";
import { generateLlmText } from "@/lib/mcp/llm-text";
import { createApp, redactRequestLog, resolveStaticRoot } from "./app";

describe("SPA static serving", () => {
  const originalStaticRoot = process.env.STATIC_ROOT;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAuthSecret = process.env.AUTH_SECRET;
  const tempDirs: string[] = [];

  afterEach(() => {
    vi.unstubAllEnvs();
    if (originalStaticRoot === undefined) {
      delete process.env.STATIC_ROOT;
    } else {
      process.env.STATIC_ROOT = originalStaticRoot;
    }
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
    if (originalAuthSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalAuthSecret;
    }
    vi.restoreAllMocks();
    resetEnv();

    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prefers an explicit STATIC_ROOT", () => {
    expect(resolveStaticRoot("/srv/app")).toBe("/srv/app");
    expect(resolveStaticRoot("relative/spa", "/repo")).toBe(join("/repo", "relative/spa"));
  });

  it("defaults to packages/web/dist from root or api workspace cwd", () => {
    expect(resolveStaticRoot(undefined, "/repo", (path) => path === "/repo/packages/web/dist")).toBe(
      "/repo/packages/web/dist"
    );
    expect(
      resolveStaticRoot(undefined, "/repo/packages/api", (path) => path === "/repo/packages/web/dist")
    ).toBe("/repo/packages/web/dist");
  });

  it("redacts signed upload capability tokens from request logs", () => {
    expect(redactRequestLog("<-- POST /api/upload/ebu1.payload.signature")).toBe(
      "<-- POST /api/upload/:token"
    );
    expect(redactRequestLog("--> POST /api/upload/ebu1.payload.signature 201 4ms")).toBe(
      "--> POST /api/upload/:token 201 4ms"
    );
  });

  it("redacts OIDC callback query strings from request logs", () => {
    expect(
      redactRequestLog(
        "<-- GET /api/auth/oidc/callback?code=secret-code&state=state"
      )
    ).toBe("<-- GET /api/auth/oidc/callback?[redacted]");
    expect(
      redactRequestLog(
        "--> GET /api/auth/oidc/callback?code=secret-code&state=state 302 4ms"
      )
    ).toBe("--> GET /api/auth/oidc/callback?[redacted] 302 4ms");
  });

  it("redacts signed upload capability tokens from structured error logs", async () => {
    process.env.AUTH_SECRET = "test-production-secret";
    resetEnv();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const app = createApp();
    app.get("/api/upload/ebu1.payload.signature/throw", () => {
      throw new Error("boom");
    });

    const response = await app.request("/api/upload/ebu1.payload.signature/throw");

    expect(response.status).toBe(500);
    const logged = JSON.parse(consoleError.mock.calls[0]?.[0] ?? "{}") as { path?: string };
    expect(logged.path).toBe("/api/upload/:token");
    consoleError.mockRestore();
  });

  it("serves the plain-text MCP guide before the SPA fallback", async () => {
    const staticRoot = mkdtempSync(join(tmpdir(), "evidence-browser-spa-"));
    tempDirs.push(staticRoot);
    writeFileSync(join(staticRoot, "index.html"), "<!doctype html><title>Evidence Browser</title>");
    vi.stubEnv("STATIC_ROOT", staticRoot);
    vi.stubEnv("MCP_API_KEY", undefined);
    resetEnv();

    const response = await createApp().request("/llm.txt");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")?.toLowerCase()).toBe("text/plain; charset=utf-8");
    await expect(response.text()).resolves.toBe(generateLlmText());
  });

  it("requires MCP authorization for /llm.txt when a key is configured", async () => {
    vi.stubEnv("AUTH_BYPASS", "false");
    vi.stubEnv("MCP_API_KEY", "test-mcp-key");
    resetEnv();

    const app = createApp();
    expect((await app.request("/llm.txt")).status).toBe(401);
    const response = await app.request("/llm.txt", {
      headers: { Authorization: "Bearer test-mcp-key" },
    });
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe(generateLlmText());
  });

  it("serves SPA fallback from STATIC_ROOT without copying to root web", async () => {
    const staticRoot = mkdtempSync(join(tmpdir(), "evidence-browser-spa-"));
    tempDirs.push(staticRoot);
    writeFileSync(join(staticRoot, "index.html"), "<!doctype html><title>Evidence Browser</title>");

    process.env.STATIC_ROOT = staticRoot;
    resetEnv();

    const app = createApp();
    const frontendRoute = await app.request("/w/demo");
    const apiRoute = await app.request("/api/missing");

    expect(frontendRoute.status).toBe(200);
    await expect(frontendRoute.text()).resolves.toContain("Evidence Browser");
    expect(apiRoute.status).toBe(404);
    await expect(apiRoute.json()).resolves.toEqual({ error: "Not found" });
  });

  it("returns generic JSON for unhandled errors in production", async () => {
    process.env.NODE_ENV = "production";
    process.env.AUTH_SECRET = "test-production-secret";
    resetEnv();

    const app = createApp();
    app.get("/api/test/throw", () => {
      throw new Error("secret implementation detail");
    });

    const response = await app.request("/api/test/throw");

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    await expect(response.json()).resolves.toEqual({ error: "Internal server error" });
  });
});
