/*
 * F1 as a neighbor lives it, in a browser: the site's form, the email, the confirm page
 * and the ways to leave. With listmonk 6.2.0 and a mail server that keeps every email.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Stack } from "../../infra/local/stack.mjs";

const listmonk = new URL(process.env["LISTMONK_URL"] ?? "");
const stack = new Stack({
  project: "lewelling-listmonk-test-browser",
  port: Number(listmonk.port),
  mailPort: 8045,
  secrets: process.env["LISTMONK_SECRETS"] ?? "",
});

test.beforeAll(() => stack.connect());

/** Signs up on the site, and gives the confirmation email. */
async function signUp(page: Page, email: string, name = "") {
  await page.goto("/");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  // As long as a person takes; anything faster is treated as a bot.
  await page.waitForFunction(() => performance.now() > 2100);
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("textbox", { name: "Full name" }).fill(name);
  await page.getByRole("button", { name: "Subscribe" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible({
    timeout: 10_000,
  });
  const emails = await stack.emails(email);
  expect(emails).toHaveLength(1);
  return { id: emails[0].ID, ...(await stack.email(emails[0].ID)) };
}

/** Opens an email as a person sees it. */
const open = (page: Page, id: string) => page.goto(`${stack.mailUrl}/view/${id}.html`);

/** No serious accessibility issue, nothing from elsewhere, no cookies, no sideways scroll. */
async function wellMade(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
  const loaded = await page.evaluate(() =>
    performance.getEntriesByType("resource").map(({ name }) => new URL(name).origin),
  );
  expect(loaded.filter((origin) => origin !== listmonk.origin)).toEqual([]);
  expect(await page.context().cookies(listmonk.origin)).toEqual([]);
  const { width } = page.viewportSize() ?? { width: 0 };
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

const status = async (email: string) => (await stack.subscriber(email))?.status;

test("F1: sign up, get the email, confirm, and only then be on the list", async ({ page }) => {
  const email = await signUp(page, "browser@example.com");
  expect(email.subject).toBe("Confirm your Lewelling newsletter signup");
  expect(email.from).toEqual({ Name: "Lewelling NDA", Address: "hello@lewellingmilwaukie.org" });

  await open(page, email.id);
  const text = page.locator("body");
  await expect(text).toContainText(
    "Someone, hopefully you, asked to get the Lewelling NDA newsletter at this address.",
  );
  await expect(text).toContainText(
    "If it wasn't you, ignore this email and you won't get the newsletter.",
  );
  await expect(text).toContainText("Lewelling Neighborhood District Association");
  await expect(text).toContainText("10501 SE Main St., Milwaukie, OR 97222");
  await expect(page.getByRole("link", { name: "Unsubscribe" })).toBeVisible();
  const logo = page.getByRole("img", { name: "Lewelling Milwaukie Neighborhood District Association" });
  expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(656);

  expect(await status("browser@example.com")).toBe("unconfirmed");
  await page.getByRole("link", { name: "Confirm my subscription" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirm your subscription");
  await wellMade(page);
  // Opening the page is not enough: mail scanners open every link.
  expect(await status("browser@example.com")).toBe("unconfirmed");
  await page.getByRole("button", { name: "Confirm my subscription" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're subscribed");
  await wellMade(page);
  expect(await status("browser@example.com")).toBe("confirmed");
});

test("the link in the confirmation email unsubscribes, in one press, also after confirming", async ({ page }) => {
  const email = await signUp(page, "leaving@example.com");
  await open(page, email.id);
  await page.getByRole("link", { name: "Confirm my subscription" }).click();
  await page.getByRole("button", { name: "Confirm my subscription" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're subscribed");

  await open(page, email.id);
  await page.getByRole("link", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Unsubscribe");
  await wellMade(page);
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Done");
  await wellMade(page);
  expect(await status("leaving@example.com")).toBe("unsubscribed");
});

test("the longest name we accept does not stop someone from unsubscribing", async ({ page }) => {
  // 100 characters, which are 300 bytes. listmonk's form refuses more than 256.
  const name = "名".repeat(100);
  const email = await signUp(page, "long-name@example.com", name);
  await open(page, email.id);
  await page.getByRole("link", { name: "Confirm my subscription" }).click();
  await page.getByRole("button", { name: "Confirm my subscription" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're subscribed");
  expect(await stack.subscriber("long-name@example.com")).toMatchObject({ name, status: "confirmed" });

  await open(page, email.id);
  await page.getByRole("link", { name: "Unsubscribe" }).click();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Done");
  expect(await status("long-name@example.com")).toBe("unsubscribed");
});

test("a newsletter reaches only confirmed people, untracked, and unsubscribes in one click", async ({ page, request }) => {
  await signUp(page, "waiting@example.com");
  const press = (link: string, form: Record<string, string>) => request.post(link, { form });
  for (const email of ["header@example.com", "link@example.com"]) {
    const { links } = await signUp(page, email);
    await press(links.find((link: string) => link.includes("/optin/")) ?? "", { confirm: "true" });
    expect(await status(email), email).toBe("confirmed");
  }
  const { id } = await stack.api("POST", "campaigns", {
    name: "Test",
    subject: "Test newsletter",
    lists: [stack.listId],
    type: "regular",
    content_type: "html",
    body: '<p>Hello from the test. <a href="https://example.com/news">Read more</a></p>',
    altbody: "Hello from the test, in plain text.",
    messenger: "email",
  });
  await stack.api("PUT", `campaigns/${id}/status`, { status: "running" });
  await expect
    .poll(async () => (await stack.api("GET", `campaigns/${id}`)).status, { timeout: 30_000 })
    .toBe("finished");

  const received = (await stack.emails()).filter(
    ({ Subject }: { Subject: string }) => Subject === "Test newsletter",
  );
  const to = received.map((one: { To: { Address: string }[] }) => one.To[0]?.Address).sort();
  expect(to).toEqual(expect.arrayContaining(["header@example.com", "link@example.com"]));
  expect(to).not.toContain("waiting@example.com");

  const newsletter = (address: string) =>
    stack.email(
      received.find((one: { To: { Address: string }[] }) => one.To[0]?.Address === address).ID,
    );
  const first = await newsletter("header@example.com");
  expect(first.text).toContain("Hello from the test, in plain text.");
  // No opens, no clicks: neither a hidden picture nor a link that passes through us.
  expect(first.html).toContain('href="https://example.com/news"');
  expect(first.html).not.toMatch(/px\.png|\/link\//);

  // What an email app does when its own Unsubscribe button is pressed.
  expect(first.headers["List-Unsubscribe-Post"]).toEqual(["List-Unsubscribe=One-Click"]);
  const url = first.headers["List-Unsubscribe"][0].slice(1, -1);
  expect((await press(url, { "List-Unsubscribe": "One-Click" })).status()).toBe(200);
  expect(await status("header@example.com")).toBe("unsubscribed");
  expect(await status("link@example.com")).toBe("confirmed");

  // And the link in the text.
  const { links } = await newsletter("link@example.com");
  await page.goto(links.find((link: string) => link.includes("/subscription/")) ?? "");
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Done");
  expect(await status("link@example.com")).toBe("unsubscribed");
});

test("a used or unknown link gives a page that says so", async ({ page }) => {
  const { links } = await signUp(page, "twice@example.com");
  const link = links.find((one: string) => one.includes("/optin/")) ?? "";
  await page.goto(link);
  await page.getByRole("button", { name: "Confirm my subscription" }).click();
  await page.goto(link);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing to confirm");
  await wellMade(page);
  const unknown = "00000000-1111-4222-8333-444444444444";
  await page.goto(`${listmonk.origin}/subscription/optin/${unknown}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not found");
});

test("what we turned off is off", async ({ request }) => {
  const uuid = (await stack.subscriber("twice@example.com"))?.uuid;
  const at = (path: string) => `${listmonk.origin}${path}`;
  // CVE-2026-138261 needs the archive, and CVE-2026-128334 the bounce webhooks.
  for (const path of ["/archive", "/archive/latest", "/archive.xml", "/api/public/archive"]) {
    expect((await request.get(at(path))).status(), path).toBe(404);
  }
  expect((await request.post(at("/webhooks/service/azure"), { data: [] })).status()).toBe(404);
  // Nobody can delete or export with a link from a forwarded email.
  for (const path of ["export", "wipe"]) {
    expect((await request.post(at(`/subscription/${path}/${uuid}`))).status(), path).toBe(400);
  }
  expect(await status("twice@example.com")).toBe("confirmed");
});

test("nothing in the stack that handles email can reach the internet", async () => {
  // Shows that the command works, before it shows that nothing else answers.
  const reach = (from: string, host: string, port: number) =>
    stack
      .compose("exec", "-T", from, "nc", "-z", "-w", "3", host, String(port))
      .then(() => true, () => false);
  expect(await reach("listmonk", "mail", 1025)).toBe(true);
  await Promise.all(
    ["listmonk", "mail", "db"].map(async (from) => {
      // By address, so that it is not just a name that fails.
      expect(await reach(from, "1.1.1.1", 443), from).toBe(false);
      expect(await reach(from, "smtp.gmail.com", 587), from).toBe(false);
    }),
  );
});

// Last, because it changes the lists.
test("starting again deletes no list but listmonk's own samples", async () => {
  const names = async () => {
    const { results } = await stack.api("GET", "lists?per_page=all");
    return results.map(({ name }: { name: string }) => name).sort();
  };
  // The first start, on a new listmonk, left none of its samples.
  expect(await names()).toEqual(["Lewelling NDA newsletter"]);

  // Two that the team made, one of them with the name of a sample.
  const create = (name: string) =>
    stack.api("POST", "lists", { name, type: "private", optin: "single", status: "active", tags: [] });
  const team = await create("Team");
  await create("Default list");
  await stack.api("POST", "subscribers", {
    email: "team@example.com",
    name: "Test Neighbor",
    status: "enabled",
    lists: [team.id],
  });
  await stack.up();
  expect(await names()).toEqual(["Default list", "Lewelling NDA newsletter", "Team"]);
  // And ours, if somebody renames it.
  await stack.changeList({ name: "Renamed" });
  await stack.up();
  expect(await names()).toEqual(["Default list", "Lewelling NDA newsletter", "Renamed", "Team"]);
  expect(await status("team@example.com")).toBe("unconfirmed");
});
