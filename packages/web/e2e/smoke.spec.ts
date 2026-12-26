import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { type APIRequestContext, expect, test } from "@playwright/test";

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
