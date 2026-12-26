import type Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "@/app";
import { resetEnv } from "@/config/env";
import { createApiKey } from "@/lib/db/api-keys";
import { createTestDb } from "@/lib/db/index";
import { createUser } from "@/lib/db/users";
import { checkAuth, resolveMcpAuthContext, resolvePublicOrigin } from "./mcp";

let testDb: Database.Database;

vi.mock("@/lib/db/index", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/db/index")>();
  return {
    ...original,
    getDb: () => testDb,
  };
});

const ORIGINAL_ENV = { ...process.env };

function restoreEnv() {
  process.env = { ...ORIGINAL_ENV };
  resetEnv();
}

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

describe("MCP route auth", () => {
  beforeEach(() => {
    testDb = createTestDb();
    process.env.STORAGE_TYPE = "local";
    process.env.STORAGE_LOCAL_PATH = "/private/evidence";
    process.env.AUTH_BYPASS = "false";
    delete process.env.MCP_API_KEY;
    resetEnv();
    vi.clearAllMocks();
  });

  afterEach(() => {
    restoreEnv();
  });

  async function readGuide(token?: string) {
    const app = createApp();
    const headers = token ? bearer(token) : {};
    const response = await app.request("/llm.txt", { headers });
    expect(response.status).toBe(200);
    const text = await response.text();

    const resource = await app.request("/api/mcp", {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "resources/read",
        params: { uri: "evidence://llm.txt" },
      }),
    });
    expect(resource.status).toBe(200);
    expect(await resource.json()).toMatchObject({ result: { contents: [{ text }] } });
    return text;
  }

  it.each(["local", "s3"])("shows anonymous callers only the %s storage type", async (type) => {
    process.env.STORAGE_TYPE = type;
    process.env.S3_BUCKET = "private-bucket";
    process.env.S3_ACCESS_KEY_ID = "test-id";
    process.env.S3_SECRET_ACCESS_KEY = "test-secret";
    resetEnv();
    const text = await readGuide();
    expect(text).toContain(`Storage Type: ${type}`);
    expect(text).not.toMatch(/Local Path:|^S3 /m);
  });

  it("requires a valid key and includes storage details for the instance key", async () => {
    process.env.MCP_API_KEY = "mcp-secret";
    resetEnv();
    const app = createApp();
    expect((await app.request("/llm.txt")).status).toBe(401);
    expect((await app.request("/llm.txt", { headers: bearer("wrong") })).status).toBe(401);
    await expect(readGuide("mcp-secret")).resolves.toContain("Local Path: /private/evidence");
  });

  it("includes storage details for a read key without an instance key", async () => {
    const user = await createUser("reader", "password123", "user");
    const { key } = createApiKey(user.id, "read key", "read");
    await expect(readGuide(key)).resolves.toContain("Local Path: /private/evidence");
  });

  it("includes storage details with auth bypass", async () => {
    process.env.AUTH_BYPASS = "true";
    resetEnv();
    await expect(readGuide()).resolves.toContain("Local Path: /private/evidence");
  });

  it("returns 401 for an invalid eb_ API key", () => {
    const request = new Request("http://localhost/api/mcp", {
      headers: bearer("eb_invalid"),
    });

    expect(checkAuth(request)?.status).toBe(401);
  });

  it("resolves API-key auth context with the key scope", async () => {
    const user = await createUser("member", "password123", "user");
    const key = createApiKey(user.id, "read key", "read").key;
    const request = new Request("http://localhost/api/mcp", {
      headers: bearer(key),
    });

    const authContext = await resolveMcpAuthContext(request);

    expect(authContext).toMatchObject({
      kind: "api-key",
      scope: "read",
      user: {
        id: user.id,
        role: "user",
      },
    });
  });

  it("resolves MCP_API_KEY callers as read-only instance access", async () => {
    process.env.MCP_API_KEY = "mcp-secret";
    resetEnv();
    const missing = new Request("http://localhost/api/mcp");
    const valid = new Request("http://localhost/api/mcp", {
      headers: bearer("mcp-secret"),
    });

    expect(checkAuth(missing)?.status).toBe(401);
    await expect(resolveMcpAuthContext(valid)).resolves.toEqual({
      kind: "instance-key",
    });
  });

  it("resolves the public origin from forwarded proxy headers", () => {
    const request = new Request("http://internal:3000/api/mcp", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "evidence.example",
      },
    });

    expect(resolvePublicOrigin(request)).toBe("https://evidence.example");
  });

  it("prefers PUBLIC_URL when minting externally visible URLs", () => {
    process.env.PUBLIC_URL = "https://evidence.example/app";
    resetEnv();
    const request = new Request("http://internal:3000/api/mcp", {
      headers: {
        "x-forwarded-proto": "http",
        "x-forwarded-host": "internal.example",
      },
    });

    expect(resolvePublicOrigin(request)).toBe("https://evidence.example");
  });
});
