/*
 * The signup API of spec section 3: POST /api/subscribe. The site's Worker passes
 * requests here over a private binding; there is no public address.
 *
 * Logs never hold an email address, a name or an IP address.
 */
import { accepted, emailProblem, nameTooLong } from "../../src/lib/validation";
import { alert } from "./alert";
import type { Env } from "./env";
import { hash, keyBytes, mailboxOf, networkOf } from "./keys";
import type { Milestone } from "./limits";
import { listed, patience, subscribe, type Listmonk, type Outcome } from "./listmonk";

export { Signups } from "./limits";

/** Anything sooner after opening the page is not a person. */
const soonest = 2;
/** Far more than the longest valid signup, in bytes. */
const largest = 10_000;
/** How long the whole body may take to arrive. It is one small piece. */
const slowest = 5_000;

interface Signup {
  email: string;
  name: string;
  website: string;
  /** Missing when JavaScript is off. */
  seconds: number | undefined;
}

interface Settings extends Listmonk {
  key: Uint8Array<ArrayBuffer>;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    if (new URL(request.url).pathname !== "/api/subscribe") return answer(404);
    if (request.method !== "POST") return answer(405, { Allow: "POST" });
    if (!fromOurPages(request)) return answer(403);

    const plain = !isJson(request);
    const body = await receive(request);
    // Sending an email takes time, so a quick answer would mean a known address. Only
    // from here: a visitor who held back the body could use this time up beforehand.
    const least = new Promise((resolve) => setTimeout(resolve, env.MIN_ANSWER_MS));
    // Finishes even if the visitor leaves, so that its result is recorded.
    const work = signUp(request, body, env, ctx).catch((error: unknown) => {
      console.error(`signup failed: ${error instanceof Error ? error.name : "error"}`);
      return 502;
    });
    ctx.waitUntil(work);
    const [status] = await Promise.all([work, least]);
    if (!plain) return answer(status);
    return answer(303, { Location: status === 200 ? "/check-inbox" : "/signup-problem" });
  },
} satisfies ExportedHandler<Env>;

/** The status that says how a signup went. */
async function signUp(
  request: Request,
  body: string | Unread,
  env: Env,
  ctx: ExecutionContext,
): Promise<number> {
  const signup = typeof body === "string" ? parse(body, isJson(request)) : undefined;
  const unreadable = typeof body === "string" ? 400 : body;
  const settings = ready(env);
  // Before the traps, which pretend: with no listmonk, nothing may look accepted.
  if (!settings) {
    if (!signup) return unreadable;
    return valid(signup) ? 502 : 400;
  }

  const signups = ctx.exports.Signups.getByName("all");
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await signups.attempt(await hash(settings.key, `ip:${networkOf(ip)}`)))) return 429;

  if (!signup) return unreadable;
  // Before the traps too. Only the list is asked for, so that the log shows whether
  // listmonk can be reached. Only true itself opens signups, not "false" in quotes.
  if (env.SIGNUPS_OPEN !== true) {
    if (!valid(signup)) return 400;
    const found = await listed(settings, AbortSignal.timeout(patience));
    console.log(`signups are closed; the newsletter list was ${found ? "found" : "not found"}`);
    return 502;
  }
  if (trapped(signup)) return 200;
  if (!valid(signup)) return 400;

  // Before listmonk is asked anything, so that the cap protects it too. Others may
  // take the last places meanwhile, so reserve() looks again.
  const today = await signups.full(env.DAILY_CAP);
  tell(today.used);
  if (today.full) return 503;

  // One limit for both questions, so that the answer is never later than that.
  const signal = AbortSignal.timeout(patience);
  // For every address, before a place is taken or the address looked up: see listed().
  if (!(await listed(settings, signal))) return 502;

  const email = signup.email.trim();
  const address = await hash(settings.key, `email:${mailboxOf(email)}`);
  const place = await signups.reserve(address, env.DAILY_CAP);
  tell(place.used);
  if (place.state === "capped") return 503;
  if (place.state === "failed") return 502;
  if (place.state === "done") return 200;

  const outcome = await subscribe(settings, email, signup.name.trim(), signal);
  await settle(place.id, outcome);
  return outcome === "sent" || outcome === "none" ? 200 : 502;

  async function settle(id: string, result: Outcome) {
    try {
      tell(await signups.settle(id, address, result, env.DAILY_CAP));
    } catch {
      // The visitor is told what listmonk said. The place stays taken.
      console.error("the result of a signup was not recorded");
    }
  }

  /** Not awaited, so that this visitor waits no longer than others. */
  function tell(used: Milestone) {
    if (used !== undefined) ctx.waitUntil(alert(env.ALERTS, used, env.DAILY_CAP));
  }
}

/** What a real signup needs, or nothing if any of it is missing. */
function ready(env: Env): Settings | undefined {
  const { LISTMONK_URL: url, LISTMONK_LIST: list, HASH_KEY: text } = env;
  const { ACCESS_CLIENT_ID: id, ACCESS_CLIENT_SECRET: secret } = env;
  if (!url || !list || !text) return undefined;
  const key = keyBytes(text);
  if (!key) console.error("HASH_KEY is not at least 32 bytes in hex, so no signup is accepted");
  return key && { url, list, key, token: id && secret ? { id, secret } : undefined };
}

/** Browsers name the page a POST comes from, and pages cannot change that. */
function fromOurPages(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (origin !== null) return origin === new URL(request.url).origin;
  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}

function isJson(request: Request): boolean {
  return /^application\/json\b/i.test(request.headers.get("Content-Type") ?? "");
}

/** What a body holds, or nothing if it is not a signup. */
function parse(body: string, json: boolean): Signup | undefined {
  let fields: Record<string, unknown>;
  try {
    fields = json
      ? ((JSON.parse(body) as Record<string, unknown> | null) ?? {})
      : Object.fromEntries(new URLSearchParams(body));
  } catch {
    return undefined;
  }
  const { email, name = "", website = "", seconds } = fields;
  if (typeof email !== "string" || typeof name !== "string") return undefined;
  return {
    email,
    name,
    website: typeof website === "string" ? website : "filled",
    seconds: typeof seconds === "number" ? seconds : undefined,
  };
}

/** The status for a body that is too large to be a signup, or never arrives whole. */
type Unread = 400 | 408;

async function receive(request: Request): Promise<string | Unread> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let result = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  // For the whole body, so that sending a little at a time does not help.
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), slowest);
  });
  try {
    for (;;) {
      const next = await Promise.race([reader.read(), late]);
      if (next === "late") return 408;
      if (next.done) return result + decoder.decode();
      size += next.value.byteLength;
      if (size > largest) return 400;
      result += decoder.decode(next.value, { stream: true });
    }
  } catch {
    // The connection was lost.
    return 408;
  } finally {
    clearTimeout(timer);
    reader.cancel().catch(() => {});
  }
}

function trapped({ website, seconds }: Signup): boolean {
  return website !== "" || (seconds !== undefined && seconds < soonest);
}

function valid({ email, name }: Signup): boolean {
  return emailProblem(email) === undefined && !nameTooLong(name);
}

function answer(status: number, headers: Record<string, string> = {}): Response {
  const all = {
    ...headers,
    // public/_headers covers only files.
    "Cache-Control": "no-store",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
  };
  if (status === 303) return new Response(null, { status, headers: all });
  return Response.json(status === 200 ? accepted : { ok: false }, { status, headers: all });
}
