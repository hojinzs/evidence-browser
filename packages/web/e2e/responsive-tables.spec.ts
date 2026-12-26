import { expect, test } from "@playwright/test";

const username = "review-admin";
const keyName = "Continuous integration uploads";
const workspaceName = "Release verification workspace";
const workspaceSlug = "very-long-workspace-slug-for-the-payments-team-production";

test.beforeEach(async ({ page }) => {
  const now = new Date().toISOString();
  const user = { id: "user", username, role: "admin", created_at: now, updated_at: now };
  const workspace = { id: "ws", name: workspaceName, slug: workspaceSlug, bundle_count: 2, created_at: now, updated_at: now };
  const key = {
    id: "key", username, name: keyName, scope: "upload", key_prefix: "eb_3363984c",
    created_at: now, last_used_at: now, expires_at: now,
  };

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
  for (const width of [360, 390, 768, 1280, 1440, 1920]) {
    test(`${path} shows the first column and reachable actions at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const card = page.locator('[data-slot="card"]').filter({ hasText: value });
      const columns = [heading, value];
      if (path === "/admin/workspaces") columns.push(workspaceSlug);
      for (const text of columns) {
        const cell = card.getByText(text, { exact: true });
        if (text === workspaceSlug) await cell.scrollIntoViewIfNeeded();
        await expect(cell).toBeInViewport({ ratio: 1 });
        expect(await cell.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
      }

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width >= 1280) {
        expect(await card.evaluate((el) => el.scrollLeft === 0 && el.scrollWidth <= el.clientWidth)).toBe(true);
        const dates = card.getByText(/^\d{1,2}\/\d{1,2}\/\d{4}/);
        await expect(dates).toHaveCount(path === "/settings" || path === "/admin/api-keys" ? 3 : 2);
        const cells = await dates.all();
        if (path === "/admin/api-keys") cells.push(card.getByText(keyName, { exact: true }));
        for (const cell of cells) {
          await expect(cell).toBeInViewport({ ratio: 1 });
          expect(await cell.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        }
      } else {
        await card.evaluate((el) => {
          el.scrollLeft = el.scrollWidth;
        });
      }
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
