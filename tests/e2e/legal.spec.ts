import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { settle } from "./settle";

const documents = [
  { path: "/privacy", file: "privacy", name: "Privacy Policy", date: "2027-01-01", shown: "January 1, 2027" },
  { path: "/terms", file: "terms", name: "Terms of Use", date: "2026-12-28", shown: "December 28, 2026" },
];
const menuLinks = [
  ["Home", "/"],
  ["Privacy Policy", "/privacy"],
  ["Terms of Use", "/terms"],
];
const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 800 };

const menuButton = (page: Page) => page.getByRole("button", { name: /^(Menu|Close)$/ });
const menu = (page: Page) => page.getByRole("navigation", { name: "Main" });
const breadcrumb = (page: Page) => page.getByRole("navigation", { name: "Breadcrumb" });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await settle(page);
}

/** A source file's words, without the marks that only say how to show them. */
function words(file: string) {
  return readFileSync(`src/content/legal/${file}.md`, "utf8")
    .replace(/^---[\s\S]*?\n---\n/, "")
    .replace(/^(#+|-) /gm, "")
    .replace(/\*\*/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<([^>\s]+@[^>\s]+)>/g, "$1")
    .replace(/\\$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

for (const { path, file, name, date, shown } of documents) {
  test(`${path} shows ${file}.md word for word`, async ({ page }) => {
    await page.goto(path);
    const shown = await page.locator(".prose").innerText();
    expect(shown.replace(/\s+/g, " ").trim()).toBe(words(file));
  });

  test(`${path} has its title and effective date`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.locator(".effective")).toHaveText(`Effective date: ${shown}`);
    await expect(page.locator(".effective time")).toHaveAttribute("datetime", date);
  });

  for (const viewport of [phone, desktop]) {
    test(`${path} breadcrumb leads home at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, path);
      const items = breadcrumb(page).getByRole("listitem");
      // The slash between them is not read out.
      await expect(items).toHaveText(["Home", name]);
      await expect(items.last()).toHaveAttribute("aria-current", "page");
      await expect(breadcrumb(page).getByRole("link")).toHaveCount(1);

      const home = breadcrumb(page).getByRole("link", { name: "Home" });
      const box = await home.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(viewport.width < 760 ? 44 : 32);

      await home.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test(`${path} header has no links on desktop`, async ({ page }) => {
    await page.setViewportSize(desktop);
    await open(page, path);
    await expect(menu(page)).toHaveCount(0);
    await expect(menuButton(page)).toBeHidden();
    // Only the logo, which leads home.
    const links = page.locator("header").getByRole("link");
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute("href", "/");
  });

  test(`A2: ${path} phone menu has Home, Privacy and Terms`, async ({ page }) => {
    await page.setViewportSize(phone);
    await open(page, path);
    await menuButton(page).focus();
    await page.keyboard.press("Enter");

    const links = menu(page).getByRole("link");
    expect(
      await links.evaluateAll((all) =>
        all.map((a) => [a.firstElementChild?.textContent, a.getAttribute("href")]),
      ),
    ).toEqual(menuLinks);
    await expect(menu(page).locator('[aria-current="page"]')).toHaveText(new RegExp(name));

    const rows = await links.evaluateAll((all) =>
      all.map((a) => a.getBoundingClientRect().height),
    );
    expect(rows).toEqual([52, 53, 53]);

    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(menuButton(page)).toBeFocused();

    // Follow the first link by keyboard.
    for (const key of ["Enter", "Tab", "Enter"]) await page.keyboard.press(key);
    await expect(page).toHaveURL(/\/$/);
  });

  test(`${path} phone menu makes room for its three rows`, async ({ page }) => {
    await page.setViewportSize(phone);
    await open(page, path);
    const top = async () => (await page.locator("main").boundingBox())?.y ?? 0;
    const closed = await top();
    await menuButton(page).click();
    const card = await menu(page).boundingBox();
    // The card, the 10px gap above it and the 8px below it.
    expect((await top()) - closed).toBeCloseTo((card?.height ?? 0) + 18, 0);
  });

  test.describe(`${path} without JavaScript`, () => {
    test.use({ javaScriptEnabled: false, viewport: phone });

    test("A2: the phone menu and breadcrumb work", async ({ page }) => {
      await page.goto(path);
      await expect(breadcrumb(page).getByRole("link", { name: "Home" })).toBeVisible();
      await menuButton(page).click();
      await expect(menu(page).getByRole("link")).toHaveCount(3);
    });
  });
}
