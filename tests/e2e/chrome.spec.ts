import { expect, test, type Page } from "@playwright/test";
import { pages } from "./pages";
import { settle } from "./settle";

const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 800 };
const sections = ["What’s in each issue", "Next meeting", "About us"];
const menuLinks = [...sections, "Subscribe to the newsletter"];

const menuButton = (page: Page) => page.getByRole("button", { name: /^(Menu|Close)$/ });
const menu = (page: Page) => page.getByRole("navigation", { name: "Main" });

/** The menu's own script, not yet run. Other parts of a page have theirs. */
const menuIsland = (page: Page) => page.locator("astro-island[ssr]:has(.mobile-menu)");

/** Loads a page and waits until the menu button works. */
async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await settle(page);
}

test.describe("phone menu", () => {
  test.use({ viewport: phone });

  test("A2: opens and closes by keyboard", async ({ page }) => {
    await open(page);
    const button = menuButton(page);
    await expect(menu(page)).toBeHidden();
    await expect(button).toHaveAttribute("aria-expanded", "false");

    // Top bar link, logo, then the button.
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    await expect(button).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(button).toHaveAccessibleName("Close");
    await expect(menu(page).getByRole("link")).toHaveText(
      menuLinks.map((name) => new RegExp(name)),
    );

    await page.keyboard.press("Space");
    await expect(menu(page)).toBeHidden();
    await expect(button).toHaveAccessibleName("Menu");
  });

  test("A2: Escape closes it and returns focus to the button", async ({ page }) => {
    await open(page);
    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Next meeting" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();
  });

  test("A2: following a link by keyboard closes it and moves on", async ({ page }) => {
    await open(page);
    await menuButton(page).focus();
    for (const key of ["Enter", "Tab", "Tab", "Enter"]) await page.keyboard.press(key);

    await expect(page).toHaveURL(/#meeting$/);
    await expect(menu(page)).toBeHidden();
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: /^Check the City page/ })).toBeFocused();
  });

  test("links from another page lead to the landing page", async ({ page }) => {
    await open(page, "/404");
    await menuButton(page).click();
    await menu(page).getByRole("link", { name: "About us" }).click();
    await expect(page).toHaveURL(/\/#about$/);
  });

  test("nothing overflows sideways at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of pages) {
      await open(page, path);
      await menuButton(page).click();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, path).toBe(320);
    }
  });
});

for (const { width, label } of [
  { width: 320, label: false },
  { width: 360, label: false },
  { width: 375, label: false },
  { width: 390, label: false },
  // The narrowest width with the label.
  { width: 400, label: true },
]) {
  test(`the phone header is one row at ${width}px, ${label ? "with" : "without"} the label`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    const button = menuButton(page);

    for (const name of ["Menu", "Close"]) {
      await expect(button).toHaveAccessibleName(name);
      const text = await button.getByText(name, { exact: true }).boundingBox();
      const words = await page.locator(".logo .wordmark").boundingBox();
      const logo = await page.locator(".logo").boundingBox();
      const box = await button.boundingBox();
      if (!text || !words || !logo || !box) throw new Error("the header is not shown");

      expect(box.width, name).toBeGreaterThanOrEqual(44);
      expect(box.height, name).toBeGreaterThanOrEqual(44);
      // Beside the logo, and ending at the page's margin.
      expect(box.y, name).toBeLessThan(logo.y + logo.height);
      expect(logo.y, name).toBeLessThan(box.y + box.height);
      expect(box.x - (words.x + words.width), name).toBeGreaterThanOrEqual(8);
      expect(box.x + box.width, name).toBeCloseTo(width - 20, 0);
      // The label is drawn inside the button, or not at all.
      const hidden = button.locator(".visually-hidden-narrow");
      if (label) {
        await expect(hidden).toHaveCSS("clip-path", "none");
        expect(text.x + text.width, name).toBeLessThan(box.x + box.width);
      } else {
        await expect(hidden).toHaveCSS("clip-path", "inset(50%)");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await button.click();
    }
  });
}

test("desktop shows the three section links and no menu button", async ({ page }) => {
  await page.setViewportSize(desktop);
  await open(page);
  await expect(menuButton(page)).toBeHidden();
  await expect(menu(page)).toHaveCount(1);
  await expect(menu(page).getByRole("link")).toHaveText(sections);
});

/** The open menu looks and behaves as it should, with or without scripts. */
async function expectWorkingMenu(page: Page) {
  await expect(menuButton(page)).toHaveAccessibleName("Close");
  await expect(menu(page).getByRole("link")).toHaveText(
    menuLinks.map((label) => new RegExp(label)),
  );
}

async function expectEscapeReturnsFocus(page: Page) {
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "What’s in each issue" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();
  await expect(menuButton(page)).toHaveAccessibleName("Menu");
}

test.describe("phone menu layout", () => {
  test.use({ viewport: phone });

  test("sits under the header, pushes the page down, with the design's rows", async ({
    page,
  }) => {
    await open(page);
    const top = async () => (await page.locator("main").boundingBox())?.y ?? 0;
    const closed = await top();
    await menuButton(page).click();

    const card = await menu(page).boundingBox();
    const button = await menuButton(page).boundingBox();
    expect(card?.x).toBe(20);
    expect(card?.width).toBe(phone.width - 40);
    expect(card?.y).toBeCloseTo((button?.y ?? 0) + (button?.height ?? 0) + 10, 0);

    const rows = await menu(page)
      .getByRole("link")
      .evaluateAll((links) => links.map((a) => a.getBoundingClientRect().height));
    expect(rows).toEqual([52, 53, 53, 53]);

    // The card, the 10px gap above it and the 8px below it.
    expect((await top()) - closed).toBeCloseTo((card?.height ?? 0) + 18, 0);
  });
});

test.describe("scripts blocked", () => {
  test.use({ viewport: phone });

  test("A2: the menu button still works", async ({ page }) => {
    let blocked = 0;
    await page.route("**/*.js", (route) => {
      blocked++;
      return route.abort();
    });
    await page.goto("/");
    await expect.poll(() => blocked).toBeGreaterThan(0);
    await expect(menuIsland(page)).toHaveCount(1);

    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await expectWorkingMenu(page);
    await expectEscapeReturnsFocus(page);
  });
});

test.describe("scripts delayed", () => {
  test.use({ viewport: phone });

  test("A2: the menu works before they arrive and stays open after", async ({ page }) => {
    const gate = Promise.withResolvers<void>();
    await page.route("**/*.js", async (route) => {
      await gate.promise;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await expectWorkingMenu(page);
    await expect(menuIsland(page)).toHaveCount(1);

    gate.resolve();
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    await expectWorkingMenu(page);
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
    await expectEscapeReturnsFocus(page);
    await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("A2: the phone menu works", async ({ page }) => {
    await page.setViewportSize(phone);
    await page.goto("/");
    await menuButton(page).focus();
    await page.keyboard.press("Enter");
    await expectWorkingMenu(page);
    await expectEscapeReturnsFocus(page);
  });

  test("A2: the desktop links are shown", async ({ page }) => {
    await page.setViewportSize(desktop);
    await page.goto("/");
    await expect(menuButton(page)).toBeHidden();
    await expect(menu(page).getByRole("link")).toHaveText(sections);
  });
});

for (const width of [760, 768, 900, 1280]) {
  test(`the header stays on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    const logo = await page.locator(".logo").boundingBox();
    const nav = await menu(page).boundingBox();
    if (!logo || !nav) throw new Error("the header is not shown");
    // Beside the logo, not below it, with room for a 15px scrollbar.
    expect(nav.y).toBeLessThan(logo.y + logo.height);
    expect(nav.x - (logo.x + logo.width)).toBeGreaterThanOrEqual(15);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const { width, name, town, gap, rows } of [
  { width: 320, name: 19, town: 14, gap: 6, rows: 2 },
  { width: 390, name: 22, town: 16, gap: 6, rows: 1 },
  { width: 760, name: 28, town: 21, gap: 9, rows: 1 },
  { width: 900, name: 28, town: 21, gap: 9, rows: 1 },
  { width: 1280, name: 28, town: 21, gap: 9, rows: 1 },
]) {
  test(`the wordmark has its sizes and fits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await page.evaluate(() => document.fonts.ready);
    for (const place of ["header", "footer"]) {
      const found = await page.locator(`${place} .wordmark`).evaluate((wordmark) => {
        const part = (selector: string) => wordmark.querySelector(selector) as Element;
        const size = (selector: string) =>
          parseFloat(getComputedStyle(part(selector)).fontSize);
        const line = getComputedStyle(part(".name"), "::after");
        const descriptor = part(".descriptor");
        return {
          name: size(".name"),
          town: size(".town"),
          before: parseFloat(line.marginInlineStart),
          after: parseFloat(getComputedStyle(part(".names")).columnGap),
          divider: parseFloat(line.borderInlineStartWidth),
          dividerHeight: parseFloat(line.height),
          descriptor: size(".descriptor"),
          rows: Math.round(
            descriptor.getBoundingClientRect().height /
              parseFloat(getComputedStyle(descriptor).lineHeight),
          ),
          fits: part(".names").scrollWidth <= part(".names").clientWidth,
        };
      });
      expect(found, place).toMatchObject({
        name,
        town,
        before: gap,
        after: gap,
        divider: 2,
        // Only the header, beside the menu button, is too narrow for one line.
        rows: place === "header" ? rows : 1,
        fits: true,
      });
      expect(found.dividerHeight, place).toBeCloseTo(name * 0.8, 0);
      expect(found.descriptor, place).toBeGreaterThanOrEqual(9);
    }
  });
}

for (const path of pages) {
  for (const viewport of [{ width: 390, height: 5000 }, { width: 1280, height: 5000 }]) {
    test(`the footer ends ${path} at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, path);
      const layout = await page.evaluate(() => {
        const bottom = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect().bottom ?? 0;
        return {
          footer: bottom("footer"),
          copyright: bottom("footer .small-print p:last-child"),
          page: document.documentElement.scrollHeight,
        };
      });
      // At the bottom of a tall window, with 28px of green under the last line.
      expect(layout.footer).toBeCloseTo(viewport.height, 0);
      expect(layout.page).toBe(viewport.height);
      expect(layout.footer - layout.copyright).toBeCloseTo(28, 0);
    });
  }
}

test("the header links home and to the City", async ({ page }) => {
  await page.goto("/404");
  await expect(
    page.getByRole("link", {
      name: "Lewelling Milwaukie Neighborhood District Association",
      exact: true,
    }),
  ).toHaveAttribute("href", "/");
  await expect(
    page.locator(".top-bar").getByRole("link", { name: "City of Milwaukie" }),
  ).toHaveAttribute("href", "https://www.milwaukieoregon.gov");
});

test("the footer says what the spec says", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.locator("p")).toHaveText([
    "Lewelling Milwaukie Neighborhood District Association",
    "10501 SE Main St., Milwaukie, OR 97222",
    "hello@lewellingmilwaukie.org",
    "Run by neighborhood volunteers. Not an official City of Milwaukie website.",
    /^© \d{4} Lewelling Neighborhood District Association · Milwaukie, Oregon$/,
  ]);

  const links = await footer
    .getByRole("navigation", { name: "Footer" })
    .getByRole("link")
    .evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute("href")]));
  expect(links).toEqual([
    ["Privacy Policy", "/privacy"],
    ["Terms of Use", "/terms"],
    ["City of Milwaukie", "https://www.milwaukieoregon.gov"],
  ]);
});

test("an unknown address gets the not-found page and a way home", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page).toHaveURL(/\/$/);
});
