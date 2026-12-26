import { expect, test } from "@playwright/test";

const username = "review-admin";
const keyName = "Continuous integration uploads";
const workspaceName = "Release verification workspace";

test.beforeEach(async ({ page }) => {
  const now = new Date().toISOString();
  const user = { id: "user", username, role: "admin", created_at: now, updated_at: now };
  const workspace = { id: "ws", name: workspaceName, slug: "release", bundle_count: 2, created_at: now, updated_at: now };
  const key = { id: "key", username, name: keyName, scope: "upload", key_prefix: "eb_test", created_at: now };

  await page.route("**/api/admin/users", (route) => route.fulfill({ json: { users: [user] } }));
  await page.route("**/api/w", (route) => route.fulfill({ json: { workspaces: [workspace] } }));
  await page.route("**/api/api-keys", (route) => route.fulfill({ json: { keys: [key] } }));
  await page.route("**/api/admin/api-keys", (route) => route.fulfill({ json: { keys: [key] } }));
});

for (const { path, heading, value, actions } of [
  { path: "/settings", heading: "Name", value: keyName, actions: ["Delete key"] },
  { path: "/admin/users", heading: "Username", value: username, actions: ["Demote", `Delete ${username}`] },
  { path: "/admin/workspaces", heading: "Name", value: workspaceName, actions: [`Edit ${workspaceName}`, `Delete ${workspaceName}`] },
  { path: "/admin/api-keys", heading: "Owner", value: username, actions: ["Delete key"] },
]) {
  for (const width of [360, 390, 768, 1280]) {
    test(`${path} shows the first column and reachable actions at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const card = page.locator('[data-slot="card"]').filter({ hasText: value });
      for (const text of [heading, value]) {
        const cell = card.getByText(text, { exact: true });
        await expect(cell).toBeInViewport({ ratio: 1 });
        expect(await cell.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
      }

      await card.evaluate((el) => {
        if (["auto", "scroll"].includes(getComputedStyle(el).overflowX)) el.scrollLeft = el.scrollWidth;
      });
      for (const name of actions) {
        const action = card.getByRole("button", { name, exact: true });
        await expect(action).toBeInViewport({ ratio: 1 });
        if (width < 1024 && name !== "Demote") {
          const box = await action.boundingBox();
          expect(box?.width).toBeGreaterThanOrEqual(40);
          expect(box?.height).toBeGreaterThanOrEqual(40);
        }
      }
      if (path === "/admin/workspaces") {
        await card.getByRole("button", { name: `Edit ${workspaceName}` }).click();
        await expect(card.getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
      }
    });
  }
}
