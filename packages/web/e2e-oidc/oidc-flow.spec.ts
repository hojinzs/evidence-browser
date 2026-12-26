import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const sampleBundlePath = path.join(repoRoot, "examples", "sample.zip");

async function seedDefaultWorkspace(request: APIRequestContext, baseURL: string | undefined) {
  // Playwright sends Secure cookies over HTTP on localhost but not on 127.0.0.1.
  const setup = new URL("/api/setup/", baseURL);
  if (setup.protocol === "http:" && setup.hostname === "127.0.0.1") {
    setup.hostname = "localhost";
  }

  const status = await request.get(new URL("status", setup).href);
  expect(status.ok()).toBe(true);
  if ((await status.json()).hasAdmin) return;

  const admin = await request.post(new URL("admin", setup).href, {
    data: {
      username: `setup-${Date.now()}`,
      password: "oidc-test-password",
      setupToken: process.env.OIDC_TEST_SETUP_TOKEN,
    },
  });
  expect(admin.status()).toBe(200);

  const workspace = await request.post(new URL("workspace", setup).href, {
    data: {
      slug: "default",
      name: "Default",
      description: "OIDC QA workspace",
    },
  });
  expect([200, 409]).toContain(workspace.status());
}

async function chooseDexLoginMethod(page: Page, method: "password" | "mock") {
  if (method === "mock") {
    const mockLink = page.getByRole("link", { name: /Mock Groups/i });
    if (await mockLink.isVisible()) {
      await mockLink.click();
    }
    return;
  }

  const passwordLink = page.getByRole("link", { name: /Email|Password/i });
  if (await passwordLink.isVisible()) {
    await passwordLink.click();
  }
}

async function signInWithDex(page: Page, callbackUrl = "/", method: "password" | "mock" = "password") {
  await page.goto(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  await expect(page.getByRole("link", { name: "Continue with Dex SSO" })).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await expect(page.getByLabel("Password")).toHaveCount(0);

  await page.getByRole("link", { name: "Continue with Dex SSO" }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:5556\/dex\/auth/);
  await chooseDexLoginMethod(page, method);

  if (method === "mock") {
    await expect(page).toHaveURL(new RegExp(`${callbackUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    return;
  }

  await page.getByRole("textbox", { name: /email address/i }).fill("oidc-member@example.com");
  await page.getByRole("textbox", { name: "Password" }).fill("password");
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL(new RegExp(`${callbackUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
}

async function fetchJson<T>(page: Page, path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ requestPath, requestInit }) => {
      const response = await fetch(requestPath, requestInit);
      const body = (await response.json().catch(() => null)) as T;
      return { status: response.status, body };
    },
    { requestPath: path, requestInit: init }
  );
}

async function createApiKey(page: Page): Promise<string> {
  const response = await fetchJson<{ key: string }>(page, "/api/api-keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "oidc-upload", scope: "upload" }),
  });
  expect(response.status).toBe(201);
  return response.body.key;
}

test.describe("OIDC authorization-code flow with Dex", () => {
  test("signs in through Dex, reuses the user row, and preserves API-key uploads", async ({
    browser,
    baseURL,
    page,
    request,
  }) => {
    await seedDefaultWorkspace(request, baseURL);

    await signInWithDex(page, "/");
    await expect(page.getByRole("heading", { name: "Workspaces", level: 2 })).toBeVisible();
    await expect(page.getByRole("link", { name: /Default OIDC QA workspace/ })).toBeVisible();

    const firstMe = await fetchJson<{ user: { id: string; username: string; role: string } }>(
      page,
      "/api/auth/me"
    );
    expect(firstMe.status).toBe(200);
    const firstUser = firstMe.body.user;
    expect(firstUser).toMatchObject({ role: "user" });
    expect(firstUser.username).toMatch(/^oidc-/);

    await page.getByRole("button", { name: "Sign out" }).click();
    await signInWithDex(page, "/");

    const secondMe = await fetchJson<{ user: { id: string; username: string } }>(
      page,
      "/api/auth/me"
    );
    expect(secondMe.status).toBe(200);
    const secondUser = secondMe.body.user;
    expect(secondUser.id).toBe(firstUser.id);

    const localLogin = await fetchJson<{ error: string }>(page, "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: firstUser.username, password: "password" }),
    });
    expect(localLogin.status).toBe(403);

    const key = await createApiKey(page);
    const apiContext = await browser.newContext({
      baseURL,
      extraHTTPHeaders: { authorization: `Bearer ${key}` },
    });
    const apiRequest = apiContext.request;
    const uploadResponse = await apiRequest.post(`/api/w/default/bundle`, {
      multipart: {
        bundleId: `oidc-${Date.now()}`,
        file: {
          name: "sample.zip",
          mimeType: "application/zip",
          buffer: fs.readFileSync(sampleBundlePath),
        },
      },
    });
    expect(uploadResponse.status()).toBe(201);
    await apiContext.close();
  });

  test("maps a real provider admin-group claim to the admin role", async ({ baseURL, page, request }) => {
    await seedDefaultWorkspace(request, baseURL);

    await signInWithDex(page, "/admin", "mock");
    await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();

    const me = await fetchJson<{ user: { username: string; role: string } }>(
      page,
      "/api/auth/me"
    );
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ role: "admin" });
  });
});
