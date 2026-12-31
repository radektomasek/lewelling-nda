import { expect, test } from "@playwright/test";
import { pages, unindexed } from "./pages";

const site = "https://lewellingmilwaukie.org";

test("every page has its own title and description", async ({ page }) => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const path of pages) {
    await page.goto(path);
    titles.add(await page.title());
    const description = page.locator('meta[name="description"]');
    descriptions.add((await description.getAttribute("content")) ?? "");
  }
  expect(titles.size).toBe(pages.length);
  expect(descriptions.size).toBe(pages.length);
  expect(descriptions).not.toContain("");
});

for (const path of pages) {
  test(`${path} has icons, a link preview and its address`, async ({ page, request }) => {
    await page.goto(path);
    const attribute = (selector: string, name = "content") =>
      page.locator(selector).getAttribute(name);

    for (const selector of ['link[rel="icon"]', 'link[rel="apple-touch-icon"]']) {
      const response = await request.get((await attribute(selector, "href")) ?? "");
      expect(response.headers()["content-type"], selector).toMatch(/^image\//);
    }

    // Link previews need a full address; the file is served by this site.
    const image = (await attribute('meta[property="og:image"]')) ?? "";
    expect(image).toBe(`${site}/link-preview.png`);
    const png = await (await request.get(new URL(image).pathname)).body();
    // A PNG keeps its width and height at bytes 16 to 23.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);

    const canonical = page.locator('link[rel="canonical"]');
    if (path === "/404") {
      await expect(canonical).toHaveCount(0);
    } else {
      await expect(canonical).toHaveAttribute("href", `${site}${path}`);
    }
  });
}

test("only the signup results ask search engines to stay out", async ({ page }) => {
  const found: string[] = [];
  for (const path of pages) {
    await page.goto(path);
    if (await page.locator('meta[name="robots"][content="noindex"]').count()) found.push(path);
  }
  expect(found).toEqual(unindexed);
});
