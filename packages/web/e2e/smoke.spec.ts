import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, type Locator, type Route, expect, test } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const sampleBundlePath = path.join(repoRoot, "examples", "sample.zip");

async function uploadSamples(request: APIRequestContext, bundleIds: string[]) {
  const workspaceSlug = `smoke-${Date.now()}`;

  const workspaceResponse = await request.post("/api/w", {
    data: {
      slug: workspaceSlug,
      name: "Smoke Workspace",
      description: "Playwright smoke workspace",
    },
  });
  expect(workspaceResponse.ok()).toBe(true);

  for (const bundleId of bundleIds) {
    const uploadResponse = await request.post(`/api/w/${workspaceSlug}/bundle`, {
      multipart: {
        bundleId,
        file: {
          name: "sample.zip",
          mimeType: "application/zip",
          buffer: fs.readFileSync(sampleBundlePath),
        },
      },
    });
    expect(uploadResponse.ok()).toBe(true);
  }
  return workspaceSlug;
}

test("uploads and renders a fixture bundle", async ({ page, request }) => {
  const bundleId = "sample-smoke";
  const workspaceSlug = await uploadSamples(request, [bundleId]);
  const devtoolsRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("TanStackRouterDevtools")) devtoolsRequests.push(request.url());
  });
  await page.goto(`/w/${workspaceSlug}/b/${bundleId}`);

  await expect(page.getByRole("heading", { name: "Evidence Browser Demo Bundle" })).toBeVisible();
  await expect(page.getByText("Bundle upload")).toBeVisible();
  await expect(page.getByText("Nested report details")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open TanStack Router Devtools" })).toHaveCount(0);
  expect(devtoolsRequests).toEqual([]);
});

test("direct workspace navigation survives auth startup and matches index navigation", async ({ page, request }) => {
  const ids = ["first", "second"];
  const workspace = await uploadSamples(request, ids);
  const workspacePath = `/w/${workspace}`;

  async function expectWorkspace() {
    await expect(page.getByRole("heading", { name: "Recent Bundles" })).toBeVisible();
    for (const id of ids) {
      await expect(page.locator(`a[href="${workspacePath}/b/${id}"]`)).toBeVisible();
    }
    await expect(page).toHaveURL(workspacePath);
  }

  // Hold the initial auth request while the workspace query is disabled.
  const pendingAuth = Promise.withResolvers<Route>();
  await page.route("**/api/auth/me", pendingAuth.resolve, { times: 1 });
  await page.goto(workspacePath);
  const auth = await pendingAuth.promise;
  await expect(page).toHaveURL(workspacePath);
  await auth.continue();
  await expectWorkspace();

  await page.goto("/");
  await page.locator(`a[href="${workspacePath}"]`).click();
  await expectWorkspace();
});

test("distinguishes workspace bundles with identical titles on mobile", async ({ page, request }) => {
  const ids = ["sample", "mcp-up"];
  const workspace = await uploadSamples(request, ids);
  await page.goto(`/w/${workspace}`);

  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const id of ids) {
      const link = page.locator(`a[href="/w/${workspace}/b/${id}"]`);
      const title = link.getByText("Evidence Browser Demo Bundle");
      await expect(title).toBeVisible();
      if (width < 768) await expect(link.getByText(id, { exact: true })).toBeVisible();
      await expect(link.getByText(/\d (KB|MB|B)\b/)).toBeVisible();
      await expect(link.getByText(/\w{3} \d{1,2}, \d{4}/)).toBeVisible();
      expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
      expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
});

async function expectTouchTarget(target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(40);
  expect(box?.height).toBeGreaterThanOrEqual(40);
}

test.describe("touch layouts", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("admin navigation keeps the page heading near the top and follows history", async ({ page }) => {
    await page.goto("/admin/users/");
    const navigation = page.getByRole("combobox", { name: "Admin navigation" });
    const heading = page.getByRole("heading", { name: "Users", exact: true });
    for (const width of [360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(navigation).toHaveValue("/admin/users");
      await expect(heading).toBeVisible();
      expect((await heading.boundingBox())?.y).toBeLessThan(844 / 3);
    }

    await navigation.selectOption({ label: "Overview" });
    await expect(page).toHaveURL(/\/admin$/);
    await page.goBack();
    await expect(navigation).toHaveValue("/admin/users");

    await navigation.selectOption({ label: "Storage / System" });
    await expect(page).toHaveURL(/\/admin\/system$/);
    await page.goBack();
    await expect(navigation).toHaveValue("/admin/users");

    await page.setViewportSize({ width: 1280, height: 844 });
    await expect(navigation).toBeHidden();
    await expect(page.getByRole("link", { name: "Users", exact: true })).toBeVisible();
  });

  test("header actions, bundle deletion and Quick Links have room to tap", async ({ page, request }) => {
    const bundleId = "sample-smoke";
    const workspaceSlug = await uploadSamples(request, [bundleId]);
    await page.goto("/");
    const workspace = page.locator(`a[href="/w/${workspaceSlug}"]`);
    await expect(workspace.getByText("1 bundles")).toHaveCSS("font-size", "12px");
    await workspace.tap();
    await expectTouchTarget(page.getByRole("button", { name: `Delete ${bundleId}` }));

    await page.goto(`/w/${workspaceSlug}/b/${bundleId}`);
    await expectTouchTarget(page.getByRole("link", { name: "Settings" }));
    await expectTouchTarget(page.getByRole("button", { name: "Sign out" }));
    await expectTouchTarget(page.getByRole("button", { name: "Toggle sidebar" }));
    await expectTouchTarget(page.getByRole("button", { name: "Copy share link" }));
    await expectTouchTarget(page.getByRole("link", { name: "Application log" }));
  });
});
