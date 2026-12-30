import { expect, test, webkit } from "@playwright/test";
import { announcedDay } from "../city-date.mjs";
import { longDay } from "../../src/lib/meeting";
import { settle } from "./settle";

// Against the stand-in for the City. A deployed address asks the City itself.
test.skip(!!process.env["BASE_URL"], "needs the local stand-in for the City's page");

test("M1: the City's date replaces the loading text, asked once per page open", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/_server-islands/")) asked.push(request.url());
  });
  const island = page.waitForResponse(/\/_server-islands\//);
  await page.goto("/", { waitUntil: "networkidle" });

  const day = announcedDay();
  const meeting = page.locator("#meeting");
  await expect(meeting.locator(".date:visible")).toHaveText(`${longDay(day)} · 6:30–8:00 PM`);
  await expect(meeting.locator("time")).toHaveAttribute("datetime", day);
  await expect(meeting.getByRole("link", { name: "Check the City page for changes" }))
    .toHaveAttribute("href", /milwaukieoregon\.gov.*lewelling\.php$/);
  await expect(meeting.locator(".date:visible, .where:visible")).toHaveCount(2);
  expect(asked).toHaveLength(1);

  // The stand-in answers 403 to any other User-Agent than the site's.
  const headers = (await island).headers();
  expect(headers["x-meeting-date"]).toBe("city");
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["x-content-type-options"]).toBe("nosniff");

  await page.reload({ waitUntil: "networkidle" });
  expect(asked).toHaveLength(2);
});

test("M1: if the date cannot be fetched, the loading text and City link stay", async ({
  page,
}) => {
  await page.route("**/_server-islands/**", (route) => route.abort());
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("#meeting .date:visible")).toContainText("Second Wednesday of every month");
  await expect(
    page.getByRole("link", { name: "Check the City page for the date" }),
  ).toBeVisible();
});

for (const state of ["loading", "dated"]) {
  test(`the date stands under its heading as other text does, ${state}`, async ({ page }) => {
    if (state === "loading") await page.route("**/_server-islands/**", (route) => route.abort());
    await page.goto("/", { waitUntil: "networkidle" });
    await settle(page, { date: state === "dated" });
    const heading = await page.locator("#meeting h2").boundingBox();
    const date = await page.locator("#meeting .date:visible").boundingBox();
    // --flow-label, the space under a small heading.
    const space = await page.locator("#meeting h2 + *").evaluate((next) =>
      parseFloat(getComputedStyle(next).marginTop),
    );
    expect(space).toBeGreaterThan(0);
    expect((date?.y ?? 0) - (heading?.y ?? 0) - (heading?.height ?? 0)).toBeCloseTo(space, 0);
  });
}

// Safari's engine asked twice while Astro's preload link was in the page. Counted
// by routing, which sees the preload too. CI installs WebKit; a machine without it
// skips this.
test("M1: Safari's engine asks for the date once", async ({ baseURL }) => {
  const browser = await webkit.launch().catch((error: unknown) => {
    // In CI a missing browser is a failure, not a reason to skip.
    if (process.env["CI"]) throw error;
    return undefined;
  });
  test.skip(!browser, "WebKit is not installed");
  const page = await browser!.newPage({ baseURL: baseURL! });
  let asked = 0;
  await page.route("**/_server-islands/**", (route) => {
    asked++;
    return route.continue();
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("#meeting time")).toBeVisible();
  expect(asked).toBe(1);
  await browser!.close();
});

// The dated line needs fewer rows than the loading text, at every width. The room
// to spare is kept at the end of the section, not left under the date.
test("the date arrives without a gap, and nothing under the section moves", async ({
  page,
}) => {
  for (const width of [320, 360, 390, 412, 480, 600, 759, 760, 1024, 1280, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const gate = Promise.withResolvers<void>();
    await page.route("**/_server-islands/**", async (route) => {
      await gate.promise;
      await route.continue();
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const layout = () =>
      page.evaluate(() => {
        const shown = (selector: string) =>
          [...document.querySelectorAll(selector)]
            .find((element) => getComputedStyle(element).visibility === "visible")!
            .getBoundingClientRect();
        // The end of the date's words, not its box, which could be holding room.
        const date = shown("#meeting .date .nowrap");
        const where = shown("#meeting .where");
        const link = shown("#meeting a");
        return {
          section: Math.round(shown("#meeting").height),
          next: Math.round(shown("#about").top + scrollY),
          underDate: Math.round(where.top - date.bottom),
          underWhere: Math.round(link.top - where.bottom),
        };
      });
    const loading = await layout();
    await expect(page.locator("#meeting time")).toHaveCount(0);
    gate.resolve();
    await expect(page.locator("#meeting time")).toBeVisible();
    expect(await layout(), `at ${width}px`).toEqual(loading);
    await page.unrouteAll({ behavior: "wait" });
  }
});
