import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`search matches equivalent Korean text and shows identifiers at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const slug = "very-long-workspace-slug-for-the-payments-team-production";
    const workspaces = [
      { id: slug, slug, name: "결제 NFD".normalize("NFD"), bundle_count: 2 },
      { id: "billing", slug: "billing", name: "결제 NFC", description: "QA workspace", bundle_count: 0 },
    ];
    const created_at = new Date().toISOString().slice(0, -1);
    const bundles = ["run-1", "run-2"].map((bundle_id, index) => ({
      id: bundle_id, bundle_id, title: "결제 화면".normalize(index === 0 ? "NFD" : "NFC"), size_bytes: 100, created_at, uploader_username: "Ada",
    }));
    await page.route("**/api/w", (route) => route.fulfill({ json: { workspaces } }));
    await page.route(`**/api/w/${slug}/bundle`, (route) => route.fulfill({ json: { bundles } }));

    await page.goto("/");
    const search = page.getByRole("searchbox");
    for (const query of ["결제", "결제".normalize("NFD")]) {
      await search.fill(query);
      for (const workspace of workspaces) {
        await expect(page.getByText(workspace.slug, { exact: true })).toBeInViewport({ ratio: 1 });
      }
    }
    await expect(page.getByRole("link", { name: /결제 NFC QA workspace billing/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    await page.getByText(slug, { exact: true }).click();
    await page.getByRole("searchbox", { name: "Search bundles" }).fill("결제");
    for (const bundle of bundles) {
      await expect(page.getByText(bundle.bundle_id, { exact: true })).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
