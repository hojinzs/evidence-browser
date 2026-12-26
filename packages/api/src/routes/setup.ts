import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { createFirstAdmin } from "@/lib/db/users";
import { createSession } from "@/lib/db/sessions";
import { signSessionId, SESSION_COOKIE_NAME } from "@/lib/auth";
import { SESSION_TTL_SECONDS } from "@/lib/auth/types";
import { requireAdmin, type AppVariables } from "@/middleware/auth";
import { createWorkspace, findWorkspaceBySlug, listWorkspaces } from "@/lib/db/workspaces";
import { getStorageAdapter } from "@/lib/storage";
import { getEnv } from "@/config/env";
import { AUTH_BYPASS_USERNAME, isAuthBypassEnabled } from "@/lib/auth/bypass";
import {
  consumeSetupToken,
  hasRealAdmin,
  validateNewCredentials,
  verifySetupToken,
} from "@/lib/auth/setup";

const setup = new Hono<{ Variables: AppVariables }>();

setup.get("/status", (c) => {
  const hasAdmin = hasRealAdmin();
  const hasWorkspace = listWorkspaces().length > 0;
  return c.json({
    needsSetup: isAuthBypassEnabled() ? false : !hasAdmin || !hasWorkspace,
    hasAdmin,
    hasWorkspace,
  });
});

setup.post("/admin", async (c) => {
  if (hasRealAdmin()) {
    return c.json({ error: "Admin already exists" }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const fingerprint = verifySetupToken(body?.setupToken);
  if (!fingerprint) {
    return c.json({ error: "Invalid setup token" }, 403);
  }

  const error = validateNewCredentials(body.username, body.password);
  if (error) return c.json({ error }, 400);

  try {
    const user = await createFirstAdmin(body.username, body.password, AUTH_BYPASS_USERNAME, fingerprint);
    if (!user) return c.json({ error: "Admin already exists" }, 403);
    consumeSetupToken();
    const session = createSession(user.id);
    const signedSessionId = signSessionId(session.id);

    setCookie(c, SESSION_COOKIE_NAME, signedSessionId, {
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
      maxAge: SESSION_TTL_SECONDS,
      secure: process.env.NODE_ENV === "production",
    });
    return c.json({ user });
  } catch (err) {
    if (err instanceof Error && err.message.includes("UNIQUE")) {
      return c.json({ error: "Username already exists" }, 409);
    }
    throw err;
  }
});

setup.post("/workspace", requireAdmin, async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  if (!body?.slug || !body?.name) {
    return c.json({ error: "slug and name are required" }, 400);
  }

  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/.test(body.slug)) {
    return c.json(
      { error: "Slug must be lowercase alphanumeric with hyphens (e.g. my-workspace)" },
      400
    );
  }

  if (findWorkspaceBySlug(body.slug)) {
    return c.json({ error: "Workspace with this slug already exists" }, 409);
  }

  const workspace = createWorkspace(
    body.slug,
    body.name,
    typeof body.description === "string" ? body.description : "",
    user.id
  );

  return c.json({ workspace });
});

setup.post("/verify-storage", requireAdmin, async (c) => {
  try {
    const env = getEnv();
    const adapter = getStorageAdapter();

    let bundles: string[] = [];
    if (adapter.listBundles) {
      bundles = await adapter.listBundles();
    }

    return c.json({
      ok: true,
      storageType: env.STORAGE_TYPE,
      bundleCount: bundles.length,
    });
  } catch (error) {
    return c.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Storage connection failed",
      },
      400
    );
  }
});

export const setupRoutes = setup;
