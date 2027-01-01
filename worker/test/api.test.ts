/* What the API answers, and what it refuses before listmonk is asked. */
import { expect, test } from "vitest";
import type { Env } from "../src/env";
import {
  alerts, configured, crowd, known, later, listmonk, lists, logged, newIp, plainSignUp, send, sent,
  signUp, signups, site, slowSignUp, whole,
} from "./helpers";

test("200: a new address is passed to listmonk, trimmed", async () => {
  const response = await signUp({ email: "  Name@Example.com ", name: "  Test Neighbor " });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(listmonk.calls).toEqual([
    {
      url: "https://listmonk.example/api/public/subscription",
      headers: expect.any(Headers),
      body: {
        email: "Name@Example.com",
        name: "Test Neighbor",
        list_uuids: [configured.LISTMONK_LIST],
      },
    },
  ]);
});

test("a name is optional", async () => {
  expect((await signUp({ name: undefined })).status).toBe(200);
  expect(listmonk.calls[0]?.body.name).toBe("");
});

for (const [what, fields] of [
  ["no email", { email: undefined }],
  ["an empty email", { email: "  " }],
  ["an incomplete email", { email: "name@example" }],
  ["an email over 254 characters", { email: `${"a".repeat(243)}@example.com` }],
  ["an email with an invisible character", { email: "\u0085name@example.com" }],
  ["an email with a letter listmonk would change", { email: "n\u0130ck@example.com" }],
  ["an email with two dots in a row", { email: "a..b@example.com" }],
  ["an email that is not text", { email: ["name@example.com"] }],
  ["a name over 100 characters", { name: "a".repeat(101) }],
  ["a name that is not text", { name: 5 }],
  ["a body over 10,000 bytes", { extra: "a".repeat(10_000) }],
] as const) {
  test(`400: ${what}`, async () => {
    const response = await signUp(fields);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false });
    expect(listmonk.calls).toEqual([]);
  });
}

for (const body of ["", "{", "null", "[]", '"name@example.com"']) {
  test(`400: the JSON body ${body || "(empty)"}`, async () => {
    const response = await send(
      new Request(`${site}/api/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: site },
        body,
      }),
      configured,
    );
    expect(response.status).toBe(400);
    expect(listmonk.calls).toEqual([]);
  });
}

test("the longest valid email and name are accepted", async () => {
  const email = `${"a".repeat(242)}@example.com`;
  expect(email).toHaveLength(254);
  expect((await signUp({ email, name: "é".repeat(100) })).status).toBe(200);
});

test("404 elsewhere, and 405 for anything but a POST", async () => {
  expect((await signUp({}, { path: "/api/other" })).status).toBe(404);
  const response = await send(new Request(`${site}/api/subscribe`), configured);
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("POST");
});

test("answers are never stored or indexed", async () => {
  const { headers } = await signUp();
  expect(headers.get("Cache-Control")).toBe("no-store");
  expect(headers.get("X-Robots-Tag")).toBe("noindex");
  expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(headers.get("Set-Cookie")).toBeNull();
});

// --- Requests from other websites ---

for (const [what, headers] of [
  ["another website", { Origin: "https://other.example" }],
  ["the same host without https", { Origin: "http://lewelling.example" }],
  ["a hidden origin", { Origin: "null" }],
] as const) {
  test(`403: a request from ${what}`, async () => {
    expect((await signUp({}, { headers })).status).toBe(403);
    expect((await plainSignUp({}, { headers })).status).toBe(403);
    expect(listmonk.calls).toEqual([]);
  });
}

test("with no Origin, the browser's Sec-Fetch-Site decides", async () => {
  const post = (headers: Record<string, string>) =>
    send(
      new Request(`${site}/api/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ email: "name@example.com" }),
      }),
      configured,
    );
  expect((await post({})).status).toBe(403);
  expect((await post({ "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
  expect((await post({ "Sec-Fetch-Site": "same-site" })).status).toBe(403);
  expect(listmonk.calls).toEqual([]);
  expect((await post({ "Sec-Fetch-Site": "same-origin" })).status).toBe(200);
});

// --- A5: JavaScript off ---

test("A5: a plain post is accepted without the seconds, and goes to /check-inbox", async () => {
  const response = await plainSignUp();
  expect(response.status).toBe(303);
  expect(response.headers.get("Location")).toBe("/check-inbox");
  expect(await response.text()).toBe("");
  expect(listmonk.emails).toEqual(["name@example.com"]);
});

test("A5: every other result of a plain post goes to /signup-problem", async () => {
  const problem = async (response: Response) => {
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/signup-problem");
    expect(await response.text()).toBe("");
  };
  await problem(await plainSignUp({ email: "name@example" }));
  listmonk.reply = () => new Response(null, { status: 500 });
  await problem(await plainSignUp());

  listmonk.reply = known;
  const ip = newIp();
  for (let i = 0; i < 20; i++) await plainSignUp({ email: `n${i}@example.com` }, { ip });
  await problem(await plainSignUp({}, { ip }));

  await problem(await plainSignUp({}, { env: { ...configured, DAILY_CAP: 0 } }));

  listmonk.lists = () => Response.json([]);
  await problem(await plainSignUp());
});

// --- F3: the traps and the rate limit ---

for (const [what, fields] of [
  ["the honeypot is filled", { website: "https://spam.example" }],
  ["the honeypot is filled with something else", { website: 1 }],
  ["it is sent in under 2 seconds", { seconds: 1 }],
  ["the seconds are negative", { seconds: -5 }],
] as const) {
  test(`F3: ${what}: looks like a success, sends nothing`, async () => {
    const trapped = await whole(await signUp(fields));
    expect(listmonk.calls).toEqual([]);
    expect(trapped).toEqual(await whole(await signUp()));
  });
}

test("F3: a plain post with the honeypot filled looks accepted, sends nothing", async () => {
  const response = await plainSignUp({ website: "https://spam.example" });
  expect(response.headers.get("Location")).toBe("/check-inbox");
  expect(listmonk.calls).toEqual([]);
});

test("exactly 2 seconds, or no seconds at all, is fine", async () => {
  expect((await signUp({ email: "a@example.com", seconds: 2 })).status).toBe(200);
  expect((await signUp({ email: "b@example.com", seconds: undefined })).status).toBe(200);
  expect(listmonk.emails).toEqual(["a@example.com", "b@example.com"]);
});

test("F3: 20 tries per IP address in 10 minutes, and others are not affected", async () => {
  const ip = newIp();
  for (let i = 0; i < 20; i++) {
    expect((await signUp({ email: `n${i}@example.com` }, { ip })).status).toBe(200);
  }
  const response = await signUp({ email: "late@example.com" }, { ip });
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({ ok: false });
  expect(listmonk.calls).toHaveLength(20);
  expect((await signUp({ email: "late@example.com" })).status).toBe(200);
});

test("F3: 30 tries from one IP address at the same moment let 20 through", async () => {
  const ip = newIp();
  const responses = await Promise.all(
    Array.from({ length: 30 }, (_, i) => signUp({ email: `n${i}@example.com` }, { ip })),
  );
  expect(responses.filter(({ status }) => status === 429)).toHaveLength(10);
  expect(listmonk.calls).toHaveLength(20);
});

test("F3: the rate limit clears after 10 minutes, and invalid tries count", async () => {
  const ip = newIp();
  for (let i = 0; i < 20; i++) await signUp({ email: "nope" }, { ip });
  later(10 * 60_000 - 1);
  expect((await signUp({}, { ip })).status).toBe(429);
  later(1);
  expect((await signUp({}, { ip })).status).toBe(200);
});

test("F3: IPv6 addresses of one /64 share the limit, however they are written", async () => {
  const from = (ip: string) => signUp({ email: "nope" }, { ip });
  for (let i = 0; i < 10; i++) await from(`2001:db8:1:2::${i.toString(16)}`);
  for (let i = 0; i < 10; i++) await from(`2001:0DB8:0001:0002:${i}:a:b:c`);
  expect((await from("2001:db8:1:2:ffff:ffff:ffff:ffff")).status).toBe(429);
  expect((await from("2001:db8:1:3::1")).status).toBe(400);
});

test("F3: IPv4 addresses are counted one by one", async () => {
  for (let i = 0; i < 20; i++) await signUp({ email: "nope" }, { ip: "203.0.113.1" });
  expect((await signUp({ email: "nope" }, { ip: "203.0.113.1" })).status).toBe(429);
  expect((await signUp({ email: "nope" }, { ip: "203.0.113.2" })).status).toBe(400);
});

// --- F2: known and new addresses ---

test("F2: a new and a known address get the same response", async () => {
  const fresh = await whole(await signUp({ email: "new@example.com" }));
  listmonk.reply = known;
  const old = await whole(await signUp({ email: "known@example.com" }));
  expect(old).toEqual(fresh);
  expect(fresh.body).toBe('{"ok":true}');
  // One that signed up a moment ago, too.
  expect(await whole(await signUp({ email: "new@example.com" }))).toEqual(fresh);

  listmonk.reply = known;
  const plainOld = await whole(await plainSignUp({ email: "known@example.com" }));
  const plainRecent = await whole(await plainSignUp({ email: "new@example.com" }));
  expect(plainOld).toEqual(plainRecent);
});

test("F2: at the cap, new, known and recent addresses get the same response", async () => {
  await crowd(50);
  const asked = listmonk.calls.length;
  const fresh = await whole(await signUp({ email: "new@example.com" }));
  expect(fresh.status).toBe(503);
  listmonk.reply = known;
  expect(await whole(await signUp({ email: "known@example.com" }))).toEqual(fresh);
  expect(await whole(await signUp({ email: "neighbor0@example.com" }))).toEqual(fresh);
  expect(listmonk.calls).toHaveLength(asked);
});

test("F2: how much is left of the cap does not tell a new address from a known one", async () => {
  const last = async (reply: typeof known, email: string) => {
    listmonk.reply = reply;
    const env = { ...configured, DAILY_CAP: 1 };
    expect((await signUp({ email }, { env })).status).toBe(200);
    return (await signUp({ email: "probe@example.com" }, { env })).status;
  };
  expect(await last(known, "known@example.com")).toBe(503);
  later(24 * 60 * 60_000);
  expect(await last(sent, "new@example.com")).toBe(503);
});

test("F2: every answer takes at least the set time, whatever it is", async () => {
  const least = 150;
  const env = { ...configured, MIN_ANSWER_MS: least };
  const { HASH_KEY: _, ...unready } = env;
  const ip = newIp();
  for (let i = 0; i < 20; i++) await signUp({ email: "nope" }, { ip });
  // Date is faked here; this clock is not.
  const took = async (expected: number, answer: () => Promise<Response>) => {
    const begun = performance.now();
    expect((await answer()).status).toBe(expected);
    expect(performance.now() - begun).toBeGreaterThanOrEqual(least - 2);
  };
  await took(200, () => signUp({ email: "new@example.com" }, { env }));
  await took(200, () => signUp({ email: "new@example.com" }, { env }));
  await took(200, () => signUp({ website: "x" }, { env }));
  await took(400, () => signUp({ email: "nope" }, { env }));
  await took(429, () => signUp({}, { env, ip }));
  await took(502, () => signUp({}, { env: unready }));
  await took(503, () => signUp({}, { env: { ...env, DAILY_CAP: 0 } }));
  listmonk.reply = known;
  await took(200, () => signUp({ email: "known@example.com" }, { env }));
  await took(303, () => plainSignUp({ email: "known@example.com" }, { env }));
  listmonk.lists = () => Response.json([]);
  await took(502, () => signUp({ email: "known@example.com" }, { env }));
});

test("F2: holding back the end of the body does not use up the set time", async () => {
  const least = 300;
  const env = { ...configured, MIN_ANSWER_MS: least };
  // listmonk takes a moment to send an email, and none to find a known address.
  listmonk.reply = async (email) => {
    if (email.startsWith("known")) return known();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return sent();
  };
  for (const email of ["new@example.com", "known@example.com"]) {
    const signup = slowSignUp({ email }, env);
    await new Promise((resolve) => setTimeout(resolve, least + 50));
    const { status, took } = await signup.finish();
    expect(status).toBe(200);
    expect(took).toBeGreaterThanOrEqual(least - 2);
  }
});

test("408: a body that never ends is cut off, also when it keeps trickling in", async () => {
  const begun = performance.now();
  const [silent, trickling] = [slowSignUp(), slowSignUp()];
  const trickle = setInterval(() => void trickling.write(new Uint8Array([32])), 500);
  const answers = await Promise.all([silent.response, trickling.response]);
  clearInterval(trickle);
  expect(performance.now() - begun).toBeLessThan(7000);
  for (const answer of answers) {
    expect(answer.status).toBe(408);
    expect(await answer.json()).toEqual({ ok: false });
  }
  expect(listmonk.checks).toBe(0);
  expect(listmonk.calls).toEqual([]);
}, 15_000);

// --- The list itself ---

for (const [what, reply] of [
  ["is missing", () => Response.json([{ uuid: "99999999-2222-4333-8444-555555555555", name: "Other" }])],
  ["check gets an error", () => new Response(null, { status: 500 })],
  ["check gets a login page", () => new Response("<p>Sign in</p>")],
  ["check gets a redirect", () => new Response(null, { status: 302, headers: { Location: "/login" } })],
  ["check gets something else", () => Response.json({ data: [null] })],
  ["check gets no answer", () => Promise.reject(new TypeError("connection lost"))],
] as const) {
  test(`502 for every address when the list ${what}, and nothing is counted`, async () => {
    await signUp({ email: "recent@example.com" });
    const [asked, env] = [listmonk.calls.length, { ...configured, DAILY_CAP: 2 }];
    listmonk.lists = reply;
    logged.text = "";
    const answers = [];
    for (const email of ["new@example.com", "known@example.com", "recent@example.com"]) {
      listmonk.reply = email.startsWith("known") ? known : sent;
      answers.push(await whole(await signUp({ email }, { env })));
    }
    expect(answers[0]?.status).toBe(502);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    expect(listmonk.calls).toHaveLength(asked);
    expect(logged.text).toMatch(/list/);
    expect(logged.text).not.toContain("@");

    // One place is left, and the address is not remembered: a retry really sends.
    listmonk.lists = lists;
    listmonk.reply = sent;
    expect((await signUp({ email: "new@example.com" }, { env })).status).toBe(200);
    expect(listmonk.emails).toContain("new@example.com");
  });
}

test("the list is checked for every signup that passes the checks, and no other", async () => {
  await signUp({ email: "nope" });
  await signUp({ website: "x" });
  expect(listmonk.checks).toBe(0);
  await signUp({ email: "new@example.com" });
  await signUp({ email: "new@example.com" });
  listmonk.reply = known;
  await signUp({ email: "known@example.com" });
  expect(listmonk.checks).toBe(3);
});

test("F5: at the cap nothing reaches listmonk, not even the list check", async () => {
  const env = { ...configured, DAILY_CAP: 5 };
  await crowd(5, 0, { env });
  expect(listmonk.checks).toBe(5);
  // Also with the list missing: the cap is what every address hears about.
  listmonk.lists = () => Response.json([]);
  const answers = [await signUp({ email: "neighbor0@example.com" }, { env })];
  answers.push(...(await crowd(30, 100, { env })));
  expect(answers.map(({ status }) => status)).toEqual(Array(31).fill(503));
  expect(listmonk.checks).toBe(5);
  expect(listmonk.calls).toHaveLength(5);
});

// --- With no listmonk, as on the preview ---

for (const missing of ["LISTMONK_URL", "LISTMONK_LIST", "HASH_KEY"] as const) {
  test(`without ${missing} nothing ever looks accepted`, async () => {
    const { [missing]: _, ...env } = configured;
    expect((await signUp({}, { env })).status).toBe(502);
    // The traps pretend to succeed elsewhere, but not here.
    expect((await signUp({ website: "https://spam.example" }, { env })).status).toBe(502);
    expect((await signUp({ seconds: 0 }, { env })).status).toBe(502);
    expect((await signUp({ email: "nope" }, { env })).status).toBe(400);
    for (const fields of [{}, { website: "https://spam.example" }, { email: "nope" }]) {
      const response = await plainSignUp(fields as Record<string, string>, { env });
      expect(response.headers.get("Location")).toBe("/signup-problem");
    }
    expect(listmonk.calls).toEqual([]);
  });
}

for (const [what, key] of [
  ["of 31 bytes", "ab".repeat(31)],
  ["that is not hex", "a long sentence that is not random but has more than 64 characters"],
  ["with half a byte too many", `${"ab".repeat(32)}a`],
] as const) {
  test(`with a HASH_KEY ${what} nothing is accepted, and the log says why`, async () => {
    const env = { ...configured, HASH_KEY: key };
    expect((await signUp({}, { env })).status).toBe(502);
    expect((await signUp({ website: "https://spam.example" }, { env })).status).toBe(502);
    expect(listmonk.calls).toEqual([]);
    expect(logged.text).toContain("HASH_KEY");
    expect(logged.text).not.toContain(key);
  });
}

// --- Closed, as on the live site until P11 ---

// Only true itself opens them. A setting that was mistyped must not.
for (const value of [false, undefined, "false", "no", "off", "False", 1, "true"]) {
  test(`with SIGNUPS_OPEN ${JSON.stringify(value) ?? "missing"}, nothing looks accepted or is sent`, async () => {
    const { SIGNUPS_OPEN: _, ...rest } = configured;
    const env = (value === undefined ? rest : { ...rest, SIGNUPS_OPEN: value }) as Env;
    for (const fields of [{}, { website: "https://spam.example" }, { seconds: 0 }]) {
      const response = await signUp(fields, { env });
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ ok: false });
    }
    expect((await signUp({ email: "nope", website: "x" }, { env })).status).toBe(400);
    for (const fields of [{}, { website: "https://spam.example" }, { email: "nope" }]) {
      const response = await plainSignUp(fields as Record<string, string>, { env });
      expect(response.headers.get("Location")).toBe("/signup-problem");
    }
    expect(listmonk.calls).toEqual([]);
    // No place is taken, and nobody is told of a signup.
    expect(await signups().full(1)).toMatchObject({ full: false });
    expect(alerts.sent).toEqual([]);
  });
}

test("while signups are closed, the log says whether listmonk can be reached", async () => {
  const env = { ...configured, SIGNUPS_OPEN: false };
  await signUp({}, { env });
  expect(logged.text).toContain("signups are closed; the newsletter list was found");
  listmonk.lists = () => new Response(null, { status: 403 });
  expect((await signUp({}, { env })).status).toBe(502);
  expect(logged.text).toContain("the newsletter list was not found");
});

test("closed, the rate limit still protects listmonk", async () => {
  const [env, ip] = [{ ...configured, SIGNUPS_OPEN: false }, newIp()];
  for (let i = 0; i < 20; i++) await signUp({}, { env, ip });
  expect((await signUp({}, { env, ip })).status).toBe(429);
  expect(listmonk.checks).toBe(20);
});

// --- Cloudflare Access, in front of the live listmonk ---

test("the service token goes with both requests, and never into an answer or the log", async () => {
  const env = { ...configured, ACCESS_CLIENT_ID: "the-id", ACCESS_CLIENT_SECRET: "the-secret" };
  const answer = await whole(await signUp({}, { env }));
  expect(answer.status).toBe(200);
  for (const headers of [listmonk.checked, listmonk.calls[0]?.headers]) {
    expect(headers?.get("CF-Access-Client-Id")).toBe("the-id");
    expect(headers?.get("CF-Access-Client-Secret")).toBe("the-secret");
    expect(headers?.get("User-Agent")).toBe("lewellingmilwaukie.org signup");
  }
  // What Access says to a wrong or expired token.
  listmonk.lists = () => new Response("the-secret", { status: 403 });
  expect((await signUp({}, { env })).status).toBe(502);
  expect(JSON.stringify(answer) + logged.text).not.toMatch(/the-(id|secret)/);
});

test("without a whole service token, none is sent", async () => {
  await signUp({}, { env: { ...configured, ACCESS_CLIENT_ID: "the-id" } });
  expect(listmonk.calls[0]?.headers.has("CF-Access-Client-Id")).toBe(false);
});

// --- Logs ---

test("no email address, name or IP address is ever logged", async () => {
  const person = { email: "private@example.com", name: "Private Person" };
  const ip = "203.0.113.77";
  await signUp(person, { ip });
  for (const reply of [
    () => new Response("private@example.com is not welcome", { status: 400 }),
    () => new Response("private@example.com"),
    () => Promise.reject(new Error("private@example.com 203.0.113.77")),
  ]) {
    listmonk.reply = reply;
    await signUp({ ...person, email: "also.private@example.com" }, { ip });
  }
  await signUp({ ...person, website: "x" }, { ip });
  alerts.failures = 9;
  listmonk.reply = () => Response.json({ data: { has_optin: true } });
  await signUp({ ...person, email: "last.private@example.com" }, {
    ip,
    env: { ...configured, DAILY_CAP: 4 },
  });
  expect(logged.text).toContain("listmonk answered 400");
  expect(logged.text).toContain("alert not sent");
  expect(logged.text).not.toMatch(/private|person|@|203\.0\.113/i);
});
