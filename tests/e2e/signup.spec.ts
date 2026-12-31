/*
 * The signup form against a fake API: the browser's request is answered here.
 * The signup Worker arrives in P8.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

const api = "**/api/subscribe";

/** Answers every signup, and keeps what was sent. */
async function fake(page: Page, status: number) {
  const sent: Record<string, unknown>[] = [];
  await page.route(api, (route) => {
    sent.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status, json: { ok: status === 200 } });
  });
  return sent;
}

async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

const card = (page: Page) => page.locator("#newsletter");
const email = (page: Page) => page.getByRole("textbox", { name: "Email address" });
const name = (page: Page) => page.getByRole("textbox", { name: "Full name (optional)" });
const submit = (page: Page) => card(page).locator('button[type="submit"]');
const success = (page: Page) => card(page).getByRole("heading", { name: "Check your inbox" });

async function fill(page: Page, address = "name@example.com") {
  await email(page).fill(address);
  await name(page).fill("Test Neighbor");
}

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include("#newsletter")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
}

async function expectKept(page: Page) {
  await expect(email(page)).toHaveValue("name@example.com");
  await expect(name(page)).toHaveValue("Test Neighbor");
}

test("F4: idle shows the form with Subscribe", async ({ page }) => {
  await open(page);
  await expect(submit(page)).toHaveText("Subscribe");
  await expect(submit(page)).toBeEnabled();
  await expect(card(page).getByRole("alert")).toHaveCount(0);
  await expect(page.locator("#email-error")).toBeEmpty();
  await scan(page);
});

test("F4: the button is disabled while sending, and sends once", async ({ page }) => {
  let calls = 0;
  let held: Route | undefined;
  await page.route(api, (route) => {
    calls++;
    held = route;
  });
  await open(page);
  await fill(page);
  await email(page).press("Enter");
  await expect(submit(page)).toBeDisabled();
  await scan(page);
  await email(page).press("Enter");
  await held?.fulfill({ json: { ok: true } });
  await expect(success(page)).toBeVisible();
  expect(calls).toBe(1);
});

test("F4: two submits in the same instant send once", async ({ page }) => {
  const sent = await fake(page, 200);
  await open(page);
  await fill(page);
  await card(page)
    .locator("form")
    .evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
      form.requestSubmit();
    });
  await expect(success(page)).toBeVisible();
  expect(sent).toHaveLength(1);
});

const incomplete = "Enter a complete email address, like name@example.com.";
const longName = "Enter a name of 100 characters or fewer.";

/** Enters text as a paste does. fill() would ignore a maxlength. */
async function paste(page: Page, field: Locator, text: string) {
  await field.fill("");
  await field.focus();
  await page.keyboard.insertText(text);
}

test("F4: a pasted address of 255 characters is refused, not cut short", async ({ page }) => {
  const sent = await fake(page, 200);
  await open(page);
  const address = `${"a".repeat(243)}@example.com`;
  await paste(page, email(page), address);
  await submit(page).click();

  await expect(page.locator("#email-error")).toHaveText(incomplete);
  await expect(email(page)).toBeFocused();
  await expect(email(page)).toHaveValue(address);
  expect(sent).toEqual([]);
});

test("F4: a name over 100 characters is announced, focused and not sent", async ({ page }) => {
  const sent = await fake(page, 200);
  await open(page);
  await fill(page);
  await paste(page, name(page), "a".repeat(101));
  await submit(page).click();

  await expect(page.locator('#name-error[aria-live="polite"]')).toHaveText(longName);
  await expect(name(page)).toBeFocused();
  await expect(name(page)).toHaveAttribute("aria-invalid", "true");
  await expect(name(page)).toHaveAccessibleDescription(longName);
  await expect(name(page)).toHaveValue("a".repeat(101));
  await expect(email(page)).toHaveValue("name@example.com");
  expect(sent).toEqual([]);
  await scan(page);

  // With both fields wrong, both say so and the first gets the focus.
  await email(page).fill("name@example");
  await submit(page).click();
  await expect(page.locator("#email-error")).toHaveText(incomplete);
  await expect(page.locator("#name-error")).toHaveText(longName);
  await expect(email(page)).toBeFocused();

  // Put right, it goes through.
  await fill(page);
  await submit(page).click();
  await expect(success(page)).toBeVisible();
});

test("F4: a 400 shows the incomplete address message", async ({ page }) => {
  await fake(page, 400);
  await open(page);
  await fill(page);
  await submit(page).click();

  await expect(page.locator("#email-error")).toHaveText(incomplete);
  await expect(email(page)).toBeFocused();
  await expect(email(page)).toHaveAttribute("aria-invalid", "true");
  await expect(card(page).getByRole("alert")).toHaveCount(0);
  await expect(success(page)).toHaveCount(0);
  await expect(submit(page)).toBeEnabled();
  await expectKept(page);
});

for (const [state, address, message] of [
  ["empty email", "   ", "Enter your email address."],
  ["incomplete address", "name@example", incomplete],
] as const) {
  test(`F4: ${state} is announced, focused and not sent`, async ({ page }) => {
    const sent = await fake(page, 200);
    await open(page);
    await fill(page, address);
    await submit(page).click();

    await expect(page.locator('#email-error[aria-live="polite"]')).toHaveText(message);
    await expect(email(page)).toBeFocused();
    await expect(email(page)).toHaveAttribute("aria-invalid", "true");
    await expect(email(page)).toHaveAccessibleDescription(message);
    await expect(name(page)).toHaveValue("Test Neighbor");
    expect(sent).toEqual([]);
    await scan(page);

    // Put right, it goes through.
    await email(page).fill("name@example.com");
    await submit(page).click();
    await expect(success(page)).toBeVisible();
  });
}

const couldNot =
  "We couldn't sign you up.Check your connection and try again. What you typed is still here.";

for (const [what, answer] of [
  ["no connection", (route: Route) => route.abort()],
  ["a 502", (route: Route) => route.fulfill({ status: 502 })],
  ["a 404, with no API there", (route: Route) => route.fulfill({ status: 404 })],
  ["a 405", (route: Route) => route.fulfill({ status: 405 })],
  [
    "a web page answering 200",
    (route: Route) => route.fulfill({ contentType: "text/html", body: "<p>Hi</p>" }),
  ],
  ["other JSON answering 200", (route: Route) => route.fulfill({ json: {} })],
  ["a 201", (route: Route) => route.fulfill({ status: 201, json: { ok: true } })],
] as const) {
  test(`F4: could not send, after ${what}`, async ({ page }) => {
    await page.route(api, answer);
    await open(page);
    await fill(page);
    await submit(page).click();

    const alert = card(page).getByRole("alert");
    await expect(alert).toHaveText(couldNot);
    await expect(alert).toBeFocused();
    await expect(submit(page)).toHaveText("Try again");
    await expect(submit(page)).toBeEnabled();
    await expect(success(page)).toHaveCount(0);
    await expectKept(page);
  });
}

test("F4: could not send, after 20 seconds with no answer", async ({ page }) => {
  // The browser's own timeout ignores the test clock, so this one follows it.
  await page.clock.install();
  await page.addInitScript(() => {
    AbortSignal.timeout = (ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("", "TimeoutError")), ms);
      return controller.signal;
    };
  });
  await page.route(api, () => {});
  await open(page);
  await fill(page);
  const request = page.waitForRequest(api);
  await submit(page).click();
  await request;

  const alert = card(page).getByRole("alert");
  await page.clock.fastForward(15_000);
  await expect(submit(page)).toBeDisabled();
  await expect(alert).toHaveCount(0);

  await page.clock.fastForward(6_000);
  await expect(alert).toHaveText(couldNot);
  await expect(alert).toBeFocused();
  await expect(submit(page)).toHaveText("Try again");
  await expectKept(page);
});

// Nothing is faked: the site as built has no API, just like the preview.
test("F4: with no API the form shows no success", async ({ page }) => {
  await open(page);
  await fill(page);
  await submit(page).click();
  await expect(card(page).getByRole("alert")).toHaveText(couldNot);
  await expect(success(page)).toHaveCount(0);
  await scan(page);
});

test("F4: too many tries, and the button comes back later", async ({ page }) => {
  await page.clock.install();
  await fake(page, 429);
  await open(page);
  await fill(page);
  await submit(page).click();

  const alert = card(page).getByRole("alert");
  await expect(alert).toHaveText("Too many attempts.Please wait a few minutes, then try again.");
  await expect(alert).toBeFocused();
  await expect(submit(page)).toBeDisabled();
  await expectKept(page);
  await scan(page);

  await page.clock.fastForward("02:01");
  await expect(submit(page)).toBeEnabled();
});

test("F4: the daily limit", async ({ page }) => {
  await fake(page, 503);
  await open(page);
  await fill(page);
  await submit(page).click();

  const alert = card(page).getByRole("alert");
  await expect(alert).toHaveText("We've had a lot of signups today.Please try again tomorrow.");
  await expect(alert).toBeFocused();
  await expect(submit(page)).toHaveText("Subscribe");
  await expectKept(page);
  await scan(page);
});

test("F4: success names the address and offers another", async ({ page }) => {
  const sent = await fake(page, 200);
  await open(page);
  await email(page).fill("  name@example.com ");
  await name(page).fill("  Test Neighbor  ");
  await submit(page).click();

  await expect(success(page)).toBeFocused();
  await expect(card(page).locator("p")).toHaveText([
    "We sent a confirmation link to name@example.com. Click it and you're on the list. " +
      "It can take a minute or two to arrive, and it may land in spam.",
    "Already subscribed? You won't get another email.",
  ]);
  expect(sent).toEqual([
    {
      email: "name@example.com",
      name: "Test Neighbor",
      website: "",
      seconds: expect.any(Number),
    },
  ]);
  await scan(page);

  await card(page).getByRole("button", { name: "Use a different email" }).click();
  await expect(email(page)).toBeFocused();
  await expect(email(page)).toHaveValue("");
  await expect(name(page)).toHaveValue("  Test Neighbor  ");
});

test("the trap field and the seconds are sent for the Worker to judge", async ({ page }) => {
  await page.clock.install();
  const sent = await fake(page, 200);
  await open(page);
  await fill(page);
  await page.locator('[name="website"]').evaluate((input: HTMLInputElement) => {
    input.value = "https://spam.example";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.clock.fastForward("00:30");
  await submit(page).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.["website"]).toBe("https://spam.example");
  expect(sent[0]?.["seconds"]).toBeGreaterThanOrEqual(30);
});

test("the trap field asks autofill and password managers to skip it", async ({ page }) => {
  await open(page);
  const trap = page.locator('[name="website"]');
  await expect(trap).toHaveAttribute("autocomplete", "off");
  await expect(trap).toHaveAttribute("data-1p-ignore"); // 1Password
  await expect(trap).toHaveAttribute("data-lpignore", "true"); // LastPass
  await expect(trap).toHaveAttribute("data-bwignore", "true"); // Bitwarden
  await expect(trap).toHaveAttribute("data-form-type", "other"); // Dashlane
});

test("A2: the whole signup works by keyboard", async ({ page }) => {
  await fake(page, 200);
  await open(page);
  await email(page).focus();
  await page.keyboard.press("Enter");
  await expect(email(page)).toBeFocused();
  await page.keyboard.type("name@example.com");
  await page.keyboard.press("Tab");
  await expect(name(page)).toBeFocused();
  await page.keyboard.type("Test Neighbor");
  await page.keyboard.press("Tab");
  await expect(submit(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(success(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(card(page).getByRole("button", { name: "Use a different email" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(email(page)).toBeFocused();
});

test("what is typed before the script runs is kept", async ({ page }) => {
  const sent = await fake(page, 200);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await fill(page);
  release();
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await expectKept(page);
  await submit(page).click();
  await expect.poll(() => sent[0]?.["email"]).toBe("name@example.com");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a plain post to a site with no API shows no success", async ({ page }) => {
    await page.goto("/");
    await fill(page);
    const answer = page.waitForResponse(api);
    await submit(page).click();
    expect([404, 405]).toContain((await answer).status());
    await expect(page.getByText("Check your inbox")).toHaveCount(0);
  });

  test("the result pages never show an address", async ({ page }) => {
    for (const [path, heading] of [
      ["/check-inbox", "Check your inbox"],
      ["/signup-problem", "We couldn't sign you up."],
    ] as const) {
      await page.goto(`${path}?email=name@example.com`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await expect(page.locator("main")).not.toContainText("@");
    }
  });
});
