import { expect, test, type Page } from "@playwright/test";
import { pages } from "./pages";
import { settle } from "./settle";

/** What starts each part of a page, by the pages that have it. */
function starts(path: string): string[] {
  const legal = path === "/privacy" || path === "/terms";
  return [
    ".top-bar .place",
    "header .logo",
    "main h1",
    ...(legal ? [".breadcrumb li:first-child", ".effective", ".prose h2", ".prose p"] : []),
    "footer .name",
    "footer .email",
    "footer .small-print",
  ];
}

const left = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => element.getBoundingClientRect().left);

for (const width of [320, 374, 390, 760, 1024, 1199, 1280, 1920, 2560]) {
  test(`every page starts on one left edge at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The page's side padding, plus half of any room beyond the 70rem container.
    const edge = width < 760 ? 20 : Math.max(0, width - 1120) / 2 + 32;

    for (const path of pages) {
      await page.goto(path);
      await settle(page);
      for (const selector of starts(path)) {
        expect(await left(page, selector), `${path} ${selector}`).toBeCloseTo(edge, 0);
      }
    }
  });
}

for (const path of ["/privacy", "/terms"]) {
  test(`${path} has about 70 characters a line`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path);
    await settle(page);
    // The characters on each full line: wrapped paragraphs, not the address with
    // its own breaks, and never a paragraph's last, shorter line.
    const lengths = await page.locator(".prose p:not(:has(br))").evaluateAll((all) =>
      all.flatMap((paragraph) => {
        const rows = new Map<number, number>();
        const text = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        while (text.nextNode()) {
          const node = text.currentNode as Text;
          for (let i = 0; i < node.length; i++) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const top = Math.round(range.getBoundingClientRect().top);
            rows.set(top, (rows.get(top) ?? 0) + 1);
          }
        }
        return [...rows.values()].slice(0, -1);
      }),
    );
    expect(lengths.length).toBeGreaterThan(0);
    const average = lengths.reduce((sum, n) => sum + n, 0) / lengths.length;
    expect(average).toBeGreaterThanOrEqual(60);
    expect(average).toBeLessThanOrEqual(80);
  });
}
