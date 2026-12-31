/* F5: the daily cap, repeat signups, retries after a failure, and the alerts. */
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { expect, test, vi } from "vitest";
import {
  alerts, configured, crowd, hour, known, later, listmonk, lists, minute, newIp, sent, signUp,
  signups, tally,
} from "./helpers";

const fails = () => new Response(null, { status: 500 });

/** Every row the Durable Object holds. */
const stored = () =>
  runInDurableObject(signups(), (_, { storage }) =>
    ["attempts", "places", "alerts"].flatMap((table) =>
      storage.sql.exec(`SELECT * FROM ${table}`).toArray(),
    ),
  );

test("F5: one address five times, written differently, asks listmonk once", async () => {
  for (const email of [
    "name@example.com",
    "NAME@example.com",
    "Name@Example.COM",
    "  name@example.com",
    "name@example.com \t",
  ]) {
    expect((await signUp({ email })).status).toBe(200);
  }
  expect(listmonk.calls).toHaveLength(1);
  expect(listmonk.calls[0]?.body.email).toBe("name@example.com");
});

test("F5: one mailbox under several addresses gets one email, sent as typed", async () => {
  for (const [first, ...others] of [
    ["Nick+News@outlook.com", "nick@outlook.com", "nick+a+b@Outlook.com"],
    ["nick@hotmail.com", "nick+x@hotmail.com"],
    ["nick+x@live.com", "nick@live.com"],
    ["nick@icloud.com", "nick+x@icloud.com"],
    ["nick+x@me.com", "nick@me.com"],
    ["nick@mac.com", "nick+x@mac.com"],
    ["n.i.c.k@gmail.com", "nick@gmail.com", "Ni.ck+x@Gmail.com", "ni.ck+y@GoogleMail.com"],
    // The other way round: Google gives both domains the same mailbox.
    ["pat@googlemail.com", "p.at@gmail.com"],
  ] as const) {
    listmonk.calls = [];
    for (const email of [first, ...others]) expect((await signUp({ email })).status).toBe(200);
    expect(listmonk.calls.map(({ body }) => body.email)).toEqual([first]);
  }
});

// Where a tag is part of the name, name+x is somebody else, or nobody. Taking it for
// name would tell name to check an inbox that got nothing.
test("F5: a tag counts where it may be part of the name, so nobody can block another", async () => {
  const all = [
    "nick+x@example.com", "nick@example.com",
    "nick+x@outlook.example.com", "nick@outlook.example.com",
    "nick+x@notgmail.com", "nick@notgmail.com",
    // Nothing before the tag, so it is an address of its own.
    "+x@outlook.com", "+y@outlook.com",
  ];
  for (const email of all) expect((await signUp({ email })).status).toBe(200);
  expect(listmonk.emails).toEqual(all);
});

test("dots count outside Gmail", async () => {
  const all = ["ni.ck@example.com", "nick@example.com", "ni.ck@outlook.com", "nick@outlook.com"];
  for (const email of all) await signUp({ email });
  expect(listmonk.emails).toEqual(all);
});

test("F5: one address five times at the same moment asks listmonk once", async () => {
  const responses = await Promise.all(Array.from({ length: 5 }, () => signUp()));
  expect(tally(responses)).toEqual({ 200: 5 });
  expect(listmonk.calls).toHaveLength(1);
});

test("a second signup of an address waits for the first one's result", async () => {
  let release = (_: Response) => {};
  listmonk.reply = () => new Promise((resolve) => (release = resolve));
  let answered = 0;
  const count = (response: Response) => (answered++, response.status);
  const first = signUp().then(count);
  await vi.waitFor(() => expect(listmonk.calls).toHaveLength(1));
  const second = signUp().then(count);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(answered).toBe(0);

  // The first fails, so the second must not claim that an email was sent.
  release(fails());
  expect(await Promise.all([first, second])).toEqual([502, 502]);
  expect(listmonk.calls).toHaveLength(1);
});

test("F5: 100 signups at the same moment send exactly 50", async () => {
  expect(tally(await crowd(100))).toEqual({ 200: 50, 503: 50 });
  expect(listmonk.emails).toHaveLength(50);
  expect(listmonk.calls).toHaveLength(50);
});

test("F5: failures among simultaneous signups never push the total over 50", async () => {
  let asked = 0;
  listmonk.reply = async () => {
    const turn = asked++;
    await new Promise((resolve) => setTimeout(resolve, turn % 7));
    if (turn % 3 === 0) return fails();
    return sent();
  };
  for (let wave = 0; wave < 20 && listmonk.emails.length < 50; wave++) {
    await crowd(60, wave * 60);
    expect(listmonk.emails.length).toBeLessThanOrEqual(50);
  }
  // Places given back were used by later signups, up to the cap and no further.
  expect(listmonk.emails).toHaveLength(50);
  expect((await signUp()).status).toBe(503);
});

test("F5: signups that wait on the list check together never pass the cap", async () => {
  await crowd(45);
  // All 30 see free places, and only then does the list check answer.
  listmonk.lists = async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    return lists();
  };
  expect(tally(await crowd(30, 100))).toEqual({ 200: 5, 503: 25 });
  expect(listmonk.checks).toBe(75);
  expect(listmonk.emails).toHaveLength(50);
});

test("the cap is a setting", async () => {
  const env = { ...configured, DAILY_CAP: 10 };
  expect(tally(await crowd(15, 0, { env }))).toEqual({ 200: 10, 503: 5 });
  expect(alerts.sent.map(({ subject }) => subject)).toEqual([
    "8 of 10 newsletter signups used",
    "Newsletter signups are paused: 10 of 10 used",
  ]);
});

test("F5: known and repeated addresses count toward the cap like new ones", async () => {
  listmonk.reply = known;
  expect(tally(await crowd(20))).toEqual({ 200: 20 });
  listmonk.reply = sent;
  // Together, so that some wait for the first; then one by one.
  expect(tally(await Promise.all(Array.from({ length: 10 }, () => signUp())))).toEqual({ 200: 10 });
  for (let i = 0; i < 10; i++) expect((await signUp()).status).toBe(200);
  expect(listmonk.emails).toEqual(["name@example.com"]);
  expect(tally(await crowd(15, 100))).toEqual({ 200: 10, 503: 5 });
});

test("F5: repeats that waited for a failed signup are not counted", async () => {
  listmonk.reply = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return fails();
  };
  expect(tally(await Promise.all(Array.from({ length: 10 }, () => signUp())))).toEqual({ 502: 10 });
  listmonk.reply = sent;
  expect(tally(await crowd(50))).toEqual({ 200: 50 });
});

for (const [what, reply] of [
  ["an error", fails],
  ["a refusal", () => new Response('{"message":"no"}', { status: 400 })],
  ["a redirect", () => new Response(null, { status: 302, headers: { Location: "/login" } })],
] as const) {
  test(`F5: after ${what} nothing is counted, and a retry really sends`, async () => {
    listmonk.reply = reply;
    expect(tally(await crowd(50))).toEqual({ 502: 50 });
    expect(await runInDurableObject(signups(), (_, { storage }) =>
      storage.sql.exec("SELECT * FROM places").toArray())).toEqual([]);

    listmonk.reply = sent;
    expect(tally(await crowd(50))).toEqual({ 200: 50 });
    expect(listmonk.emails).toHaveLength(50);
  });
}

// The email may have gone out, so it counts. The address is forgotten: remembering it
// would show for a day who had tried, and keep that person from trying again.
for (const [what, reply] of [
  ["a lost connection", () => Promise.reject(new TypeError("connection lost"))],
  ["an error from a server in between", () => new Response(null, { status: 502 })],
  ["a 200 that is not listmonk's", () => new Response("<p>Hello</p>")],
] as const) {
  test(`F5: after ${what} the place stays taken, and a retry is like any new signup`, async () => {
    const env = { ...configured, DAILY_CAP: 3 };
    listmonk.reply = reply;
    expect((await signUp({}, { env })).status).toBe(502);
    expect((await stored()).map((row) => row["address"] ?? null)).not.toContainEqual(expect.any(String));
    listmonk.reply = sent;
    expect((await signUp({}, { env })).status).toBe(200);
    expect(listmonk.emails).toEqual(["name@example.com"]);
    // The try and its retry took two of the three.
    expect(tally(await crowd(3, 0, { env }))).toEqual({ 200: 1, 503: 2 });
  });
}

test("F5: retries after unclear results never pass the cap", async () => {
  listmonk.reply = () => Promise.reject(new TypeError("connection lost"));
  for (let i = 0; i < 50; i++) expect((await signUp()).status).toBe(502);
  expect((await signUp()).status).toBe(503);
  expect(listmonk.calls).toHaveLength(50);
});

test("a repeat that waited for an unclear result is not told it worked", async () => {
  listmonk.reply = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    throw new TypeError("connection lost");
  };
  expect(tally(await Promise.all([signUp(), signUp()]))).toEqual({ 502: 2 });
  expect(listmonk.calls).toHaveLength(1);
});

test("F5: listmonk gets 10 seconds in all; then the place stays taken", async () => {
  const limit = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("", "TimeoutError")), 50);
    return controller.signal;
  });
  listmonk.reply = (_, signal) =>
    new Promise((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason));
    });
  expect((await signUp()).status).toBe(502);
  // One limit for the list check and the signup together.
  expect(limit).toHaveBeenCalledExactlyOnceWith(10_000);
  listmonk.reply = sent;
  expect((await signUp()).status).toBe(200);
  expect(listmonk.emails).toEqual(["name@example.com"]);
  // The place of the first one is still taken.
  expect(tally(await crowd(49))).toEqual({ 200: 48, 503: 1 });
});

test("F5: a signup whose result was never recorded stays counted for 24 hours", async () => {
  // As if the Worker died, or could not reach the counters again, after taking the place.
  expect((await signups().reserve("someone", 50)).state).toBe("reserved");
  await evictDurableObject(signups());
  later(2 * minute);
  expect(tally(await crowd(50))).toEqual({ 200: 49, 503: 1 });
  later(24 * hour);
  expect((await signups().reserve("someone", 50)).state).toBe("reserved");
});

for (const restarted of [true, false]) {
  const how = restarted ? " because the counters restarted" : "";
  test(`F5: a signup that was never recorded${how} is forgotten once listmonk must be done`, async () => {
    await signups().reserve("someone", 50);
    if (restarted) {
      await evictDurableObject(signups());
      // listmonk may still be sending, so this is no success and no new signup.
      expect((await signups().reserve("someone", 50)).state).toBe("failed");
    }
    later(15_000);
    expect((await signups().reserve("someone", 50)).state).toBe("reserved");
  });
}

test("a result that is recorded late still counts", async () => {
  const place = await signups().reserve("someone", 50);
  later(20_000);
  await signups().attempt("anyone");
  if (place.state !== "reserved") throw new Error(place.state);
  await signups().settle(place.id, "someone", "sent", 50);
  expect((await signups().reserve("someone", 50)).state).toBe("done");
});

test("signups that were never recorded still bring on the alerts", async () => {
  const env = { ...configured, DAILY_CAP: 5 };
  for (let i = 0; i < 5; i++) await signups().reserve(`someone${i}`, 5);
  expect(alerts.sent).toEqual([]);
  later(2 * minute);
  expect((await signUp({}, { env })).status).toBe(503);
  expect(alerts.sent.map(({ subject }) => subject)).toEqual([
    "Newsletter signups are paused: 5 of 5 used",
  ]);
});

test("F5: the cap and the repeat check clear after 24 hours", async () => {
  await crowd(50);
  later(24 * hour - 1);
  expect((await signUp({ email: "neighbor0@example.com" })).status).toBe(503);
  later(1);
  expect((await signUp({ email: "neighbor0@example.com" })).status).toBe(200);
  expect(listmonk.emails.filter((email) => email === "neighbor0@example.com")).toHaveLength(2);
});

test("F5: never more than 50 in any 24 hours, not just in one day", async () => {
  await crowd(30);
  later(12 * hour);
  expect(tally(await crowd(30, 100))).toEqual({ 200: 20, 503: 10 });
  later(12 * hour);
  // Only the first 30 have expired.
  expect(tally(await crowd(60, 200))).toEqual({ 200: 30, 503: 30 });
});

test("F5: one alert at 40 and one at 50", async () => {
  await crowd(39);
  expect(alerts.sent).toEqual([]);
  await signUp({ email: "fortieth@example.com" });
  expect(alerts.sent.map(({ subject }) => subject)).toEqual([
    "40 of 50 newsletter signups used",
  ]);
  await crowd(30, 100);
  await crowd(5, 200);
  expect(alerts.sent.map(({ subject }) => subject)).toEqual([
    "40 of 50 newsletter signups used",
    "Newsletter signups are paused: 50 of 50 used",
  ]);
  expect(JSON.stringify(alerts.sent)).not.toContain("@");
});

test("F5: 100 signups at the same moment still give one alert each", async () => {
  await crowd(100);
  expect(alerts.sent).toHaveLength(2);
});

test("the count passing 40 again within 24 hours gives no second alert", async () => {
  await crowd(10);
  later(12 * hour);
  await crowd(30, 100);
  expect(alerts.sent).toHaveLength(1);
  // The first 10 expire: 30 left, then 40 again.
  later(12 * hour);
  await crowd(10, 200);
  expect(alerts.sent).toHaveLength(1);
});

test("an alert that fails is tried again, and never fails the signup", async () => {
  await crowd(39);
  alerts.failures = 2;
  expect((await signUp()).status).toBe(200);
  expect(alerts.sent).toHaveLength(1);
});

test("only hashes are stored, and all of it is deleted by itself", async () => {
  const ip = newIp();
  await signUp({ email: "private@example.com", name: "Private Person" }, { ip });
  const rows = await stored();
  expect(rows).toHaveLength(2);
  const text = JSON.stringify(rows);
  expect(text).not.toMatch(/private|person|@/i);
  expect(text).not.toContain(ip);

  // Another key gives other hashes, so without it they cannot be guessed.
  await signUp({ email: "private@example.com" }, { ip, env: { ...configured, HASH_KEY: "fedcba9876543210".repeat(4) } });
  expect(new Set((await stored()).map((row) => row["ip"] ?? row["address"])).size).toBe(4);

  // The object wakes itself each time something expires, until nothing is left.
  const alarm = () => runInDurableObject(signups(), (_, { storage }) => storage.getAlarm());
  const holdsIps = async () => (await stored()).some((row) => row["ip"] !== undefined);
  const begun = Date.now();
  let ipsGone = 0;
  for (let next = await alarm(); next !== null; next = await alarm()) {
    vi.setSystemTime(next);
    expect(await runDurableObjectAlarm(signups())).toBe(true);
    if (!ipsGone && !(await holdsIps())) ipsGone = Date.now();
  }
  expect(await stored()).toEqual([]);
  expect(ipsGone - begun).toBe(10 * minute);
  expect(Date.now() - begun).toBe(24 * hour);
});
