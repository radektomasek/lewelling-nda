/*
 * F1, F2 and F5 with the real listmonk 6.2.0. worker/test/ has every case, with a fake
 * one; these show that the fake tells the truth. Only the Worker's clock is moved:
 * listmonk's stays, and none of its answers depend on it.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Env } from "../src/env";
import { alerts, configured, crowd, hour, later, logged, signUp, tally, whole } from "../test/helpers";
import { confirm, confirmation, leave, listmonkUrl, stack } from "./stack";

let env: Env;
const day = 24 * hour;
const post = (email: string, more: Partial<Env> = {}) =>
  signUp({ email }, { env: { ...env, ...more } });
const status = async (email: string) => (await stack.subscriber(email))?.status;
const seconds = (count: number) => new Promise((resolve) => setTimeout(resolve, count * 1000));

beforeEach(async () => {
  // The helpers stand in for listmonk. Here it is real.
  vi.mocked(globalThis.fetch).mockRestore();
  await stack.clear();
  env = {
    ...configured,
    LISTMONK_URL: listmonkUrl,
    LISTMONK_LIST: await stack.list(),
    HASH_KEY: crypto.getRandomValues(new Uint8Array(32)).toHex(),
  };
});

/** F1, as a check that can also be shown to fail: see "wrong settings" below. */
async function joinsOnlyByConfirming(email: string) {
  expect((await post(email)).status).toBe(200);
  expect(await stack.emails(email)).toHaveLength(1);
  expect(await status(email)).toBe("unconfirmed");
  await confirm(email);
  expect(await status(email)).toBe("confirmed");
}

/** One of each kind of known address, a day after they signed up. */
async function neighbors() {
  for (const email of ["waiting@example.com", "confirmed@example.com", "left@example.com"]) {
    expect((await post(email)).status).toBe(200);
  }
  await confirm("confirmed@example.com");
  await confirm("left@example.com");
  await leave("left@example.com");
  expect(await status("waiting@example.com")).toBe("unconfirmed");
  expect(await status("confirmed@example.com")).toBe("confirmed");
  expect(await status("left@example.com")).toBe("unsubscribed");
  later(day);
  return ["new@example.com", "waiting@example.com", "confirmed@example.com", "left@example.com"];
}

test("F1: a new address gets one email, and joins only by confirming", async () => {
  await joinsOnlyByConfirming("name@example.com");
});

test("the name reaches listmonk, and a missing one is made up from the address", async () => {
  await signUp({ email: "named@example.com", name: " Test Neighbor " }, { env });
  await signUp({ email: "unnamed@example.com", name: "" }, { env });
  expect((await stack.subscriber("named@example.com"))?.name).toBe("Test Neighbor");
  expect((await stack.subscriber("unnamed@example.com"))?.name).toBe("unnamed");
  // Which is why the email greets nobody by name.
  const { html } = await confirmation("unnamed@example.com");
  expect(html.replaceAll(/<[^>]*>/g, "")).not.toMatch(/unnamed/i);
});

test("F2: new, waiting, confirmed and unsubscribed addresses get the same answer", async () => {
  const answers = [];
  for (const email of await neighbors()) answers.push(await whole(await post(email)));
  expect(answers[0]?.status).toBe(200);
  for (const answer of answers) expect(answer).toEqual(answers[0]);
  // What really happened differs: listmonk writes to all but the confirmed one.
  expect(await stack.emails("new@example.com")).toHaveLength(1);
  expect(await stack.emails("waiting@example.com")).toHaveLength(2);
  expect(await stack.emails("confirmed@example.com")).toHaveLength(1);
  expect(await stack.emails("left@example.com")).toHaveLength(2);
  expect(await status("confirmed@example.com")).toBe("confirmed");
});

test("F2: they all take the minimum time, and none much more", async () => {
  const took = await Promise.all(
    (await neighbors()).map(async (email) => {
      const begun = performance.now();
      expect((await post(email, { MIN_ANSWER_MS: 3000 })).status).toBe(200);
      return performance.now() - begun;
    }),
  );
  for (const time of took) {
    expect(time).toBeGreaterThanOrEqual(2990);
    expect(time).toBeLessThan(3500);
  }
});

test("F5: one address five times sends one email, and another after 24 hours", async () => {
  for (const email of ["name@example.com", "NAME@example.com", " name@example.com ", "Name@Example.com", "name@example.com"]) {
    expect((await post(email)).status).toBe(200);
  }
  expect(await stack.emails()).toHaveLength(1);
  later(day - 1);
  expect((await post("name@example.com")).status).toBe(200);
  expect(await stack.emails()).toHaveLength(1);
  later(1);
  expect((await post("name@example.com")).status).toBe(200);
  expect(await stack.emails("name@example.com")).toHaveLength(2);
});

test("F5: 60 signups at the same moment send exactly 50 emails, and one alert each", async () => {
  expect(tally(await crowd(60, 0, { env }))).toEqual({ 200: 50, 503: 10 });
  expect(await stack.emails()).toHaveLength(50);
  expect(alerts.sent).toHaveLength(2);
});

test("F5: with the mail server stopped a signup fails, and a retry sends one email", async () => {
  expect(tally(await crowd(20, 100, { env }))).toEqual({ 200: 20 });
  await stack.mail("stop");
  try {
    expect((await post("name@example.com")).status).toBe(502);
  } finally {
    await stack.mail("start");
  }
  // listmonk keeps the person all the same, as somebody who has not confirmed.
  expect(await status("name@example.com")).toBe("unconfirmed");
  expect(await stack.emails("name@example.com")).toHaveLength(0);
  await joinsOnlyByConfirming("name@example.com");
  // The failed one gave its place back.
  expect(tally(await crowd(50, 0, { env }))).toEqual({ 200: 29, 503: 21 });
});

test("F5: after the mail server dropped every open connection, the next signup sends", async () => {
  // listmonk tries the dropped ones first, so it needs more tries than connections.
  // Kept open for longer than we do, or they would be closed before the restart.
  await stack.changeSmtp({ idle_timeout: "15s" });
  try {
    // All 8 connections (max_conns) at once: none is free again while the server waits.
    await stack.mail("pause");
    const signups = crowd(8, 100, { env });
    await seconds(1);
    await stack.mail("unpause");
    expect(tally(await signups)).toEqual({ 200: 8 });
    await stack.mail("stop");
    await stack.mail("start");
    await joinsOnlyByConfirming("name@example.com");
  } finally {
    await stack.changeSmtp({});
  }
});

test("F5: with the mail server out of reach signups clearly fail, and a retry sends one email", async () => {
  // Others signed up just before, so that there were open mail connections.
  expect(tally(await crowd(20, 100, { env }))).toEqual({ 200: 20 });
  await seconds(4);
  await stack.blockMail(true);
  try {
    for (let tries = 0; tries < 2; tries++) {
      expect((await post("name@example.com")).status).toBe(502);
    }
  } finally {
    await stack.blockMail(false);
  }
  expect((await post("name@example.com")).status).toBe(200);
  // Time for listmonk to send the first two after all, if it had not given up on them.
  await seconds(6);
  expect(await stack.emails("name@example.com")).toHaveLength(1);
  // They gave their places back, so the Worker was told before it stopped waiting.
  expect(tally(await crowd(50, 0, { env }))).toEqual({ 200: 29, 503: 21 });
});

test("F5: with the mail server hanging a signup is unclear, and a retry really sends", async () => {
  await stack.mail("pause");
  const begun = performance.now();
  try {
    expect((await post("name@example.com")).status).toBe(502);
    expect(performance.now() - begun).toBeGreaterThan(9_900);
    expect(performance.now() - begun).toBeLessThan(12_000);
  } finally {
    await stack.mail("unpause");
  }
  // The first one still arrives, as the spec says. It must not pass for the retry's.
  await expect.poll(() => stack.emails("name@example.com"), { timeout: 10_000 }).toHaveLength(1);
  await stack.clearEmails();
  expect((await post("name@example.com")).status).toBe(200);
  expect(await stack.emails("name@example.com")).toHaveLength(1);
  // Both kept their place.
  expect(tally(await crowd(50, 0, { env }))).toEqual({ 200: 48, 503: 2 });
});

test("F5: someone who left can rejoin after 24 hours, by confirming again", async () => {
  await joinsOnlyByConfirming("name@example.com");
  await leave("name@example.com");
  expect(await status("name@example.com")).toBe("unsubscribed");
  later(day);
  expect((await post("name@example.com")).status).toBe(200);
  expect(await status("name@example.com")).toBe("unconfirmed");
  await confirm("name@example.com");
  expect(await status("name@example.com")).toBe("confirmed");
});

test("someone who never confirmed can unsubscribe with the link in the email", async () => {
  expect((await post("name@example.com")).status).toBe(200);
  await leave("name@example.com");
  expect(await status("name@example.com")).toBe("unsubscribed");
});

test("known limitation: the header of the confirmation email unsubscribes nobody", async () => {
  // If this fails after an update, listmonk was fixed: shorten the spec's section 3.
  await joinsOnlyByConfirming("name@example.com");
  const { headers } = await confirmation("name@example.com");
  expect(headers["List-Unsubscribe-Post"]).toEqual(["List-Unsubscribe=One-Click"]);
  const url = headers["List-Unsubscribe"]?.[0]?.slice(1, -1) ?? "";
  const response = await fetch(url, {
    method: "POST",
    body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
  });
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("unsubscribed");
  expect(await status("name@example.com")).toBe("confirmed");
});

describe("with the wrong list", () => {
  let known: string[];
  beforeEach(async () => {
    known = await neighbors();
  });
  afterEach(() => stack.useList());

  test.each([
    ["deleted", () => stack.deleteList()],
    ["private", () => stack.changeList({ type: "private" })],
    ["archived", () => stack.changeList({ status: "archived" })],
  ])("F2: when it is %s, every address gets the same 502 and nothing is sent", async (_, change) => {
    const before = (await stack.emails()).length;
    await change();
    for (const email of known) expect((await post(email)).status).toBe(502);
    expect(await stack.emails()).toHaveLength(before);
    expect(logged.text).toContain("the newsletter list was not found");
  });
});

/*
 * The two mistakes the Worker cannot see: the visitor reads "Check your inbox" and no
 * email comes. The runbook's check after every settings change is what finds them.
 */
describe("with the wrong settings, F1's check fails", () => {
  test("on single opt-in", async () => {
    await stack.changeList({ optin: "single" });
    try {
      await expect(joinsOnlyByConfirming("name@example.com")).rejects.toThrow("length of 1");
      expect(await stack.emails()).toHaveLength(0);
    } finally {
      await stack.useList();
    }
    await joinsOnlyByConfirming("other@example.com");
  });

  test("with confirmation emails turned off", async () => {
    await stack.changeSettings({ "app.send_optin_confirmation": false });
    try {
      await expect(joinsOnlyByConfirming("name@example.com")).rejects.toThrow("length of 1");
      expect(await stack.emails()).toHaveLength(0);
      expect(await status("name@example.com")).toBe("unconfirmed");
    } finally {
      await stack.changeSettings({ "app.send_optin_confirmation": true });
    }
    await joinsOnlyByConfirming("other@example.com");
  });
});
