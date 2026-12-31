/*
 * The form, the site's Worker and the signup Worker together, as built. Only
 * listmonk is a stand-in: tests/listmonk.mjs. The limits have their own tests in
 * worker/test/.
 */
import { expect, test, type Page } from "@playwright/test";
import { request as post } from "node:http";
import { askedUrl, signupEnv } from "../listmonk.mjs";

test.skip(!!process.env["BASE_URL"], "needs the stand-in for listmonk");

/** The signup Worker takes 3 seconds or more to answer, on purpose. */
const slow = { timeout: 10_000 };

/** What listmonk was asked to add for this address. */
async function asked(email: string) {
  const all = (await (await fetch(askedUrl)).json()) as { email: string }[];
  return all.filter((signup) => signup.email === email);
}

async function submit(page: Page, email: string) {
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("textbox", { name: "Full name (optional)" }).fill("Test Neighbor");
  await page.getByRole("button", { name: "Subscribe" }).click();
}

const signup = (email: string) => ({
  email,
  name: "Test Neighbor",
  list_uuids: [signupEnv.LISTMONK_LIST],
});

test("F4: a signup goes all the way to listmonk", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  // As long as a person takes; anything faster is treated as a bot.
  await page.waitForFunction(() => performance.now() > 2100);
  await submit(page, "browser@example.com");
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible(slow);
  expect(await asked("browser@example.com")).toEqual([signup("browser@example.com")]);
});

test("F4: when listmonk refuses, the form says so", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.waitForFunction(() => performance.now() > 2100);
  await submit(page, "refused.browser@example.com");
  await expect(page.locator("#newsletter").getByRole("alert")).toContainText(
    "We couldn't sign you up.",
    slow,
  );
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("A5: the whole signup works", async ({ page }) => {
    await page.goto("/");
    await submit(page, "plain@example.com");
    await expect(page).toHaveURL(/\/check-inbox$/, slow);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your inbox");
    await expect(page.locator("main")).not.toContainText("@");
    expect(await asked("plain@example.com")).toEqual([signup("plain@example.com")]);
  });

  for (const [what, email] of [
    ["an address the browser lets through but we don't", "name@example"],
    ["an error from listmonk", "refused.plain@example.com"],
  ] as const) {
    test(`A5: ${what} leads to the problem page`, async ({ page }) => {
      await page.goto("/");
      await submit(page, email);
      await expect(page).toHaveURL(/\/signup-problem$/, slow);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn't sign you up.");
    });
  }
});

test("F3: the visitor's IP address reaches the rate limit", async ({ request, baseURL }) => {
  // Trapped, so that nothing is sent and none of the day's places are used.
  const post = (ip: string) =>
    request.post("/api/subscribe", {
      headers: { Origin: new URL(baseURL ?? "").origin, "CF-Connecting-IP": ip },
      data: { email: "limit@example.com", website: "x", seconds: 30 },
    });
  const begun = Date.now();
  const first = await Promise.all(Array.from({ length: 20 }, () => post("203.0.113.1")));
  expect(first.map((response) => response.status())).toEqual(Array(20).fill(200));
  // F2: no answer is quicker than this.
  expect(Date.now() - begun).toBeGreaterThanOrEqual(3000);
  expect((await post("203.0.113.1")).status()).toBe(429);
  expect((await post("203.0.113.2")).status()).toBe(200);
  expect(await asked("limit@example.com")).toEqual([]);
});

/** Posts a trapped signup by hand, so that its last byte can wait, or never come. */
function slowly(baseURL: string, ip: string, hold: number | undefined) {
  const body = JSON.stringify({ email: "slow@example.com", website: "x", seconds: 30 });
  return new Promise<{ status: number | undefined; took: number }>((resolve, reject) => {
    let begun = Date.now();
    const sending = post(new URL("/api/subscribe", baseURL), {
      method: "POST",
      headers: {
        Origin: new URL(baseURL).origin,
        "Content-Type": "application/json",
        "Content-Length": body.length,
        "CF-Connecting-IP": ip,
      },
    });
    sending.on("error", reject);
    sending.on("response", (response) => {
      resolve({ status: response.statusCode, took: Date.now() - begun });
      sending.destroy();
    });
    sending.write(body.slice(0, -1));
    if (hold === undefined) return;
    setTimeout(() => {
      begun = Date.now();
      sending.end(body.slice(-1));
    }, hold);
  });
}

test("F2: holding back the last byte does not make the answer quicker", async ({ baseURL }) => {
  const { status, took } = await slowly(baseURL ?? "", "203.0.113.3", 3200);
  expect(status).toBe(200);
  expect(took).toBeGreaterThanOrEqual(2990);
});

test("a body that never ends is cut off", async ({ baseURL }) => {
  const { status, took } = await slowly(baseURL ?? "", "203.0.113.4", undefined);
  expect(status).toBe(408);
  expect(took).toBeLessThan(12_000);
});

test("F3: another website's request is refused, in both forms", async ({ request }) => {
  const headers = { Origin: "https://other.example" };
  const fields = { email: "foreign@example.com" };
  expect((await request.post("/api/subscribe", { headers, data: fields })).status()).toBe(403);
  expect((await request.post("/api/subscribe", { headers, form: fields })).status()).toBe(403);
  expect(await asked("foreign@example.com")).toEqual([]);
});
