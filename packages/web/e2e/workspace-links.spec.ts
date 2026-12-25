import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/w", (route) => route.fulfill({
    json: { workspaces: [{ slug: "default", name: "Default", bundle_count: 0 }] },
  }));
  await page.route("**/api/w/default/bundle", (route) => route.fulfill({ json: { bundles: [] } }));
});

test("keeps an authenticated workspace open on reload", async ({ page }) => {
  await page.goto("/w/default");
  const heading = page.getByRole("heading", { name: "Default", exact: true, level: 2 });
  await expect(heading).toBeVisible();
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(page).toHaveURL("/w/default");
});

test("returns to the requested workspace after signing in", async ({ page }) => {
  // The Playwright server bypasses auth, so simulate a session starting at login.
  let signedIn = false;
  const user = { id: "test-user", username: "reader", role: "user" };
  await page.route("**/api/auth/me", (route) => signedIn
    ? route.fulfill({ json: { user } })
    : route.fulfill({ status: 401, json: { error: "Unauthenticated" } }));
  await page.route("**/api/auth/login", (route) => {
    signedIn = true;
    return route.fulfill({ json: { user } });
  });

  await page.goto("/w/default");
  await expect(page).toHaveURL("/login?callbackUrl=%2Fw%2Fdefault");
  await page.getByLabel("Username").fill(user.username);
  await page.getByLabel("Password").fill("test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Default", exact: true, level: 2 })).toBeVisible();
  await expect(page).toHaveURL("/w/default");
});

test("shows a missing workspace at its requested URL", async ({ page }) => {
  await page.goto("/w/missing");
  await expect(page.getByText("Workspace not found")).toBeVisible();
  await expect(page).toHaveURL("/w/missing");
});
