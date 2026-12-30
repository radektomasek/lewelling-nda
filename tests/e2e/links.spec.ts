import { expect, test } from "@playwright/test";
import { pages } from "./pages";

for (const path of pages) {
  test(`${path} links only to addresses that answer as written`, async ({
    page,
    request,
  }) => {
    await page.goto(path);
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    const links = await page
      .locator('a[href^="/"]')
      .evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? ""));
    expect(links.length).toBeGreaterThan(0);

    for (const link of new Set(links.map((href) => href.split("#")[0] || "/"))) {
      // The same form as the canonical tags: no last slash, except on "/".
      expect(link).toMatch(/^\/$|[^/]$/);
      const response = await request.get(link, { maxRedirects: 0 });
      expect(response.status(), link).toBe(200);
    }
  });
}
