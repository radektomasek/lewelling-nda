import { expect, test, type Page } from "@playwright/test";

const cityPage =
  "https://www.milwaukieoregon.gov/government/neighborhood_district_association/lewelling.php";

test("the landing page has its sections in order", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading")).toHaveText([
    "Know what's happening in Lewelling.",
    "Newsletter",
    "What’s in each issue",
    "Meeting recaps",
    "What’s coming up",
    "Ways to pitch in",
    "Next meeting",
    "Run by neighbors, for neighbors",
    "Want to help write it?",
  ]);
});

test("the line above the heading and the top bar name the place", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".hero .eyebrow")).toHaveText("Lewelling · Milwaukie · Oregon");
  await expect(page.locator(".top-bar .place")).toHaveText(/Milwaukie, Oregon$/);
});

test("every link to a part of the page has somewhere to go", async ({ page }) => {
  await page.goto("/");
  const targets = await page
    .locator('a[href^="#"]')
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")?.slice(1) ?? ""));
  expect(new Set(targets)).toEqual(new Set(["inside", "meeting", "about", "newsletter", "contact"]));
  for (const id of new Set(targets)) await expect(page.locator(`#${id}`)).toHaveCount(1);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the meeting shows the fallback and the City link under it", async ({ page }) => {
    await page.goto("/");
    const meeting = page.locator("#meeting");
    await expect(meeting.locator(".date")).toHaveText(
      "Second Wednesday of every month, except July and August · 6:30–8:00 PM",
    );
    const link = meeting.getByRole("link", { name: "Check the City page for the date" });
    await expect(link).toHaveAttribute("href", cityPage);
  });
});

for (const [state, width] of ["loading", "dated"].flatMap((state) =>
  [320, 360, 390, 760, 1024, 1280].map((width) => [state, width] as const),
)) {
  test(`the ${state} meeting line fits at ${width}px, time on one row`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    if (state === "loading") {
      await page.route("**/_server-islands/**", (route) => route.abort());
    }
    await page.goto("/");
    await expect(page.locator("#meeting time")).toHaveCount(state === "loading" ? 0 : 1);
    await page.evaluate(() => document.fonts.ready);
    const rows = await page.locator("#meeting .date").evaluate((date) => {
      const text = document.createTreeWalker(date, NodeFilter.SHOW_TEXT);
      const time: Range = document.createRange();
      while (text.nextNode()) {
        const at = text.currentNode.textContent?.indexOf("6:30–8:00 PM") ?? -1;
        if (at < 0) continue;
        time.setStart(text.currentNode, at);
        time.setEnd(text.currentNode, at + "6:30–8:00 PM".length);
      }
      const all = document.createRange();
      all.selectNodeContents(date);
      const box = date.getBoundingClientRect();
      return {
        time: new Set([...time.getClientRects()].map((rect) => rect.top)).size,
        inside: [...all.getClientRects()].every((rect) => rect.right <= box.right + 0.5),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(rows).toEqual({ time: 1, inside: true, overflow: 0 });
  });
}

for (const width of [390, 1280]) {
  test(`each card holds a small icon and all its text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const cards = await page.locator("#inside .card").evaluateAll((all) =>
      all.map((card) => {
        const tile = card.querySelector(".tile")?.getBoundingClientRect();
        const text = card.querySelector("p")?.getBoundingClientRect();
        return {
          tile: [tile?.width, tile?.height],
          inside: (text?.bottom ?? Infinity) <= card.getBoundingClientRect().bottom,
        };
      }),
    );
    expect(cards).toEqual(Array(3).fill({ tile: [40, 40], inside: true }));
  });
}

test("the meeting is open to guests as well as neighbors", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#meeting .where")).toContainText(
    "Open to every Lewelling neighbor and curious guest.",
  );
});

test("the form has the spec's fields and small print", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("#newsletter form");
  await expect(form).toHaveAttribute("method", "post");
  await expect(form).toHaveAttribute("action", "/api/subscribe");

  const email = form.getByRole("textbox", { name: "Email address" });
  await expect(email).toHaveAttribute("name", "email");
  await expect(email).toHaveAttribute("maxlength", "254");
  await expect(email).toHaveAttribute("required");

  const name = form.getByRole("textbox", { name: "Full name (optional)" });
  await expect(name).toHaveAttribute("name", "name");
  await expect(name).toHaveAttribute("maxlength", "100");

  await expect(form.getByRole("button", { name: "Subscribe" })).toBeVisible();
  await expect(form).toContainText("Every newsletter has a one-click unsubscribe.");
});

test("the trap field is out of reach of people", async ({ page }) => {
  await page.goto("/");
  const form = page.locator("#newsletter form");
  // Not offered to screen readers: only the two real fields have the role.
  await expect(form.getByRole("textbox")).toHaveCount(2);
  await expect(form.locator('[name="website"]')).toHaveValue("");

  await form.getByRole("textbox", { name: "Full name (optional)" }).focus();
  await page.keyboard.press("Tab");
  await expect(form.getByRole("button", { name: "Subscribe" })).toBeFocused();
});

for (const width of [1440, 1920, 2560]) {
  test(`the skyline art stops at 1440px on a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const art = page.locator(".skyline img");
    await art.scrollIntoViewIfNeeded();
    await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.complete)).toBe(true);
    const box = await art.boundingBox();
    const ground = await page.locator(".skyline").boundingBox();
    if (!box || !ground) throw new Error("the skyline is not shown");

    expect(box.width).toBe(1440);
    expect(box.x).toBe((width - 1440) / 2);
    expect(ground.width).toBe(width);
    expect(ground.height).toBeCloseTo(box.height, 1);
  });
}

/** The colors down one column of pixels at the foot of the skyline. */
async function column(page: Page, x: number, bottom: number): Promise<string[]> {
  const shot = await page.screenshot({
    clip: { x, y: bottom - 30, width: 1, height: 34 },
    fullPage: true,
  });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(1, image.height).getContext("2d");
    canvas?.drawImage(image, 0, 0);
    const pixels = canvas?.getImageData(0, 0, 1, image.height).data ?? [];
    return Array.from({ length: image.height }, (_, row) =>
      [...pixels.slice(row * 4, row * 4 + 3)].join(),
    );
  }, shot.toString("base64"));
}

/** Odd widths leave the art starting halfway through a pixel. */
const wideScreens = [1920, 1525, 1603, 2560];

for (const scale of [1, 1.25, 1.5, 2]) {
  test.describe(`at ${scale}x pixels`, () => {
    test.use({ deviceScaleFactor: scale, viewport: { width: 1920, height: 900 } });

    for (const width of wideScreens) {
      test(`the ground runs on past the art without a seam at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        const art = page.locator(".skyline img");
        await art.scrollIntoViewIfNeeded();
        await art.evaluate((img: HTMLImageElement) => img.decode());
        const box = await art.evaluate((img) => {
          const { left, right, bottom } = img.getBoundingClientRect();
          return { left, right, bottom: bottom + scrollY };
        });
        // The art is bare ground and sky at its own edges, down low.
        const outside = await column(page, box.left - 40, box.bottom);
        for (const x of [box.left - 1, box.left, box.left + 1, box.right - 1, box.right]) {
          const colors = await column(page, x, box.bottom);
          expect(colors.length).toBe(outside.length);
          // The browser rounds the art and the CSS color a shade differently. A
          // seam or a step in the ground would be far more than this.
          const apart = colors.flatMap((color, row) => {
            const other = outside[row]?.split(",").map(Number) ?? [];
            return color.split(",").map((value, i) => Math.abs(Number(value) - (other[i] ?? 0)));
          });
          expect(Math.max(...apart), `at ${x}px`).toBeLessThanOrEqual(8);
        }
      });
    }

    // Narrow enough to fill the page, and wider than the art.
    for (const width of [1000, 1280, 1920]) {
      test(`no sky shows under the buildings at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        const art = page.locator(".skyline img");
        await art.scrollIntoViewIfNeeded();
        await art.evaluate((img: HTMLImageElement) => img.decode());
        const box = await art.evaluate((img) => {
          const { left, width, bottom } = img.getBoundingClientRect();
          return { left, width, bottom: bottom + scrollY };
        });
        // A plain stretch of City Hall's wall, 934 units along the wide art.
        const colors = await column(page, box.left + (box.width * 934) / 1200, box.bottom);
        const rgb = colors.map((color) => color.split(",").map(Number));
        const wall = rgb[0] ?? [];
        // 8px above the foot of the art, in the middle of the ground.
        const inGround = Math.round((rgb.length * 22) / 34);
        const ground = rgb[inGround] ?? [];
        expect(wall[0], "the column starts on brick").toBeGreaterThan((wall[1] ?? 0) + 50);
        // From wall to ground there are only the two and mixes of them.
        rgb.slice(0, inGround).forEach((color, row) => {
          color.forEach((value, i) => {
            const [low, high] = [wall[i] ?? 0, ground[i] ?? 0].sort((a, b) => a - b);
            expect(value, `row ${row}`).toBeGreaterThanOrEqual((low ?? 0) - 2);
            expect(value, `row ${row}`).toBeLessThanOrEqual((high ?? 0) + 2);
          });
        });
      });
    }
  });
}

for (const [width, file] of [
  [390, /skyline-phone/],
  [1280, /skyline-wide/],
] as const) {
  test(`one skyline is shown at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const loaded: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("skyline")) loaded.push(request.url());
    });
    await page.goto("/");
    const art = page.getByRole("img", { name: /^Illustration of the Water Tower/ });
    await expect(art).toHaveCount(1);
    expect(await art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    // The other one is not even fetched.
    expect(loaded).toEqual([expect.stringMatching(file)]);
  });
}
