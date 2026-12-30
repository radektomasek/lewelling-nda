import { expect, test, type Browser } from "@playwright/test";
import { pages } from "./pages";
import { settle } from "./settle";

// Phones draw letters at their true widths. Headless Linux, as in CI, would round
// the device's own fonts to whole pixels, and so measure a layout no phone has.
// On a Linux desktop that rounds, a line may still move as the fonts arrive.
test.use({ launchOptions: { args: ["--font-render-hinting=none"] } });

/** Where the top of the page sits, with or without the web fonts. */
async function layout(
  browser: Browser,
  url: string,
  width: number,
  fonts: boolean,
  parts = "header, main h1, .hero .lead, .hero .signup",
) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  if (!fonts) await page.route("**/*.woff2", (route) => route.abort());
  await page.goto(url);
  await settle(page);
  const boxes = await page
    .locator(parts)
    .evaluateAll((all) =>
      all.map((element) => {
        const { y, height } = element.getBoundingClientRect();
        return `${element.tagName}.${element.className} y=${Math.round(y)} h=${Math.round(height)}`;
      }),
    );
  await page.close();
  return boxes;
}

// The fallback fonts take the same room, so nothing jumps when the others arrive.
for (const width of [360, 390, 412]) {
  test(`nothing moves when the fonts arrive at ${width}px`, async ({ browser, baseURL }) => {
    for (const path of pages) {
      const url = new URL(path, baseURL).href;
      expect(await layout(browser, url, width, false), path).toEqual(
        await layout(browser, url, width, true),
      );
    }
  });
}

// At these widths the header is nearly full, where a stand-in that is a little
// wide pushes the menu button onto a second row.
for (const width of [320, 327, 338, 360, 375, 381, 400, 760]) {
  test(`the header keeps its height at ${width}px`, async ({ browser, baseURL }) => {
    for (const path of pages) {
      const url = new URL(path, baseURL).href;
      expect(await layout(browser, url, width, false, "header"), path).toEqual(
        await layout(browser, url, width, true, "header"),
      );
    }
  });
}
