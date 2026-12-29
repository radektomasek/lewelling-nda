import { expect, test, type Locator } from "@playwright/test";

/** Contrast between an element's text colour and the dark surface behind it. */
function contrastOnSurface(link: Locator): Promise<number> {
  return link.evaluate((element) => {
    const luminance = (color: string) => {
      const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map((value) => {
        const c = Number(value) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const surface = element.closest(".surface-dark") as Element;
    const [low = 0, high = 0] = [
      luminance(getComputedStyle(element).color),
      luminance(getComputedStyle(surface).backgroundColor),
    ].sort((a, b) => a - b);
    return (high + 0.05) / (low + 0.05);
  });
}

test("links on a dark surface use the light text colour, at 4.5:1", async ({ page }) => {
  await page.goto("/");
  // No page has a dark surface until P2, so add one to try the shared styles.
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div class="surface-dark"><p>Text</p><a href="#top">Link</a></div>',
    );
  });
  const link = page.locator(".surface-dark a");
  const textColor = await page
    .locator(".surface-dark p")
    .evaluate((element) => getComputedStyle(element).color);

  for (const state of ["rest", "hover"]) {
    if (state === "hover") await link.hover();
    await expect(link, state).toHaveCSS("color", textColor);
    expect(await contrastOnSurface(link), state).toBeGreaterThanOrEqual(4.5);
  }
});

test("the built CSS keeps -webkit-text-size-adjust", async ({ page, request }) => {
  await page.goto("/");
  // Read the files as served: the browser's parsed rules can drop the prefix.
  const sheets = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  const inline = await page.locator("style").allTextContents();
  const files = await Promise.all(
    sheets.map(async (url) => (await request.get(url)).text()),
  );
  expect([...inline, ...files].join("\n")).toContain("-webkit-text-size-adjust:");
});
