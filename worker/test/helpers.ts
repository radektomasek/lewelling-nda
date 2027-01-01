/*
 * A fake listmonk and a fake alert sender. Nothing here reaches a real service:
 * every request the Worker makes is answered below.
 */
import { createExecutionContext, reset, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, vi } from "vitest";
import type { Env } from "../src/env";
import worker from "../src/index";

export const site = "https://lewelling.example";
export const start = new Date("2027-01-04T18:00:00Z").getTime();
export const minute = 60_000;
export const hour = 60 * minute;

type Reply = (email: string, signal: AbortSignal | null | undefined) => Response | Promise<Response>;

const list = "11111111-2222-4333-8444-555555555555";
/** listmonk's public lists, with ours among them. It answers a plain array. */
export const lists = () =>
  Response.json([{ uuid: "99999999-2222-4333-8444-555555555555", name: "Other" }, { uuid: list, name: "Newsletter" }]);

/** listmonk's answer when it sent a confirmation email, and when it needed none. */
export const sent = () => Response.json({ data: { has_optin: true } });
export const known = () => Response.json({ data: { has_optin: false } });

export const listmonk = {
  /** What it was asked to add. */
  calls: [] as { url: string; headers: Headers; body: { email: string; name: string; list_uuids: string[] } }[],
  /** The addresses it sent an email to. */
  emails: [] as string[],
  reply: sent as Reply,
  /** How often it was asked for its lists, and what it says. */
  checks: 0,
  /** The headers of the last such request. */
  checked: new Headers(),
  lists: lists as () => Response | Promise<Response>,
};

export const alerts = {
  sent: [] as { subject: string; text: string }[],
  failures: 0,
  async send(message: { subject: string; text: string }) {
    if (alerts.failures-- > 0) throw new Error("no");
    alerts.sent.push(message);
  },
};

/** Everything the Worker logged, as one text. */
export const logged = { text: "" };

export const configured: Env = {
  DAILY_CAP: 50,
  // The tests of the wait set their own.
  MIN_ANSWER_MS: 0,
  SIGNUPS_OPEN: true,
  LISTMONK_URL: "https://listmonk.example",
  LISTMONK_LIST: list,
  // For tests only. A real one is random: see docs/runbook.md.
  HASH_KEY: "0123456789abcdef".repeat(4),
  ALERTS: alerts,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: start });
  listmonk.calls = [];
  listmonk.emails = [];
  listmonk.reply = sent;
  listmonk.checks = 0;
  listmonk.lists = lists;
  alerts.sent = [];
  alerts.failures = 0;
  logged.text = "";
  for (const level of ["debug", "log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => {
      logged.text += `${parts.map(String).join(" ")}\n`;
    });
  }
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input as RequestInfo, init as RequestInit);
    if (request.method === "GET" && new URL(request.url).pathname === "/api/public/lists") {
      listmonk.checks++;
      listmonk.checked = request.headers;
      return listmonk.lists();
    }
    const body = await request.json<(typeof listmonk.calls)[number]["body"]>();
    listmonk.calls.push({ url: request.url, headers: request.headers, body });
    const response = await listmonk.reply(body.email, init?.signal);
    const answer = await response
      .clone()
      .json<{ data?: { has_optin?: boolean } }>()
      .catch(() => undefined);
    if (response.status === 200 && answer?.data?.has_optin) listmonk.emails.push(body.email);
    return response;
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

let visitors = 0;
/** An IP address from a network nobody has used yet. */
export const newIp = () => `2001:db8:0:${(++visitors).toString(16)}::1`;

export interface Options {
  env?: Env;
  ip?: string;
  headers?: Record<string, string>;
  path?: string;
}

async function run(request: Request, env: Env) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

/** Signs up as the form does. Pass fields to change them, or undefined to leave one out. */
export function signUp(fields: Record<string, unknown> = {}, options: Options = {}) {
  const { env = configured, ip = newIp(), headers = {}, path = "/api/subscribe" } = options;
  return run(
    new Request(site + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: site,
        "CF-Connecting-IP": ip,
        ...headers,
      },
      body: JSON.stringify({
        email: "name@example.com",
        name: "Test Neighbor",
        website: "",
        seconds: 30,
        ...fields,
      }),
    }),
    env,
  );
}

/** Signs up as a browser does with JavaScript off. */
export function plainSignUp(fields: Record<string, string> = {}, options: Options = {}) {
  const { env = configured, ip = newIp(), headers = {} } = options;
  return run(
    new Request(`${site}/api/subscribe`, {
      method: "POST",
      headers: { Origin: site, "CF-Connecting-IP": ip, ...headers },
      body: new URLSearchParams({
        email: "name@example.com",
        name: "",
        website: "",
        ...fields,
      }),
      redirect: "manual",
    }),
    env,
  );
}

/**
 * A signup whose body arrives in two parts. The rest is sent by finish(), or never.
 * The answer's time is counted from there.
 */
export function slowSignUp(fields: Record<string, unknown> = {}, env: Env = configured) {
  const body = new TextEncoder().encode(
    JSON.stringify({ email: "name@example.com", name: "", website: "", seconds: 30, ...fields }),
  );
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  // Fails when the Worker stops reading, which is what some tests are about.
  const write = (part: Uint8Array) => writer.write(part).catch(() => {});
  const request = new Request(`${site}/api/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: site, "CF-Connecting-IP": newIp() },
    body: readable,
  });
  const response = run(request, env);
  void write(body.slice(0, -1));
  return {
    response,
    write,
    async finish() {
      const begun = performance.now();
      void write(body.slice(-1)).then(() => writer.close().catch(() => {}));
      const { status } = await response;
      return { status, took: performance.now() - begun };
    },
  };
}

export const send = run;
export const signups = () => exports.Signups.getByName("all");
export const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

/** Many signups at the same moment, each from its own address and visitor. */
export const crowd = (count: number, from = 0, options: Options = {}) =>
  Promise.all(
    Array.from({ length: count }, (_, i) =>
      signUp({ email: `neighbor${from + i}@example.com` }, options),
    ),
  );

/** How many answers there were of each status. */
export function tally(responses: Response[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const { status } of responses) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
}

/** All of an answer that a visitor could tell apart. */
export async function whole(response: Response) {
  return {
    status: response.status,
    headers: [...response.headers].sort(),
    body: await response.text(),
  };
}
