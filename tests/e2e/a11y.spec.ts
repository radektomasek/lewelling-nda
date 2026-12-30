import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { pages } from "./pages";

async function scan(page: Page, state: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations, state).toEqual([]);
}

for (const path of pages) {
  test(`A2: axe finds nothing on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    // The version with a date, not the loading text it replaces.
    if (path === "/") await expect(page.locator("#meeting time")).toBeVisible();
    await scan(page, "desktop");

    await page.setViewportSize({ width: 390, height: 844 });
    await scan(page, "phone");
    await page.getByRole("button", { name: "Menu" }).click();
    await scan(page, "phone, menu open");
  });
}
