/*
 * Asks listmonk to add a signup. Its answer is only ever used here and to count
 * signups: it tells known addresses from new ones, so it must not reach a visitor.
 */

/**
 * "sent": a confirmation email went out. "none": the address needed none, as when
 * it is subscribed already. "failed": listmonk said no, so no email went out.
 * "unknown": there may have been one.
 */
export type Outcome = "sent" | "none" | "failed" | "unknown";

/** How long listmonk may take for a whole signup. The browser waits longer. */
export const patience = 10_000;

export interface Listmonk {
  url: string;
  list: string;
  /** For the live listmonk, which is behind Cloudflare Access. */
  token?: { id: string; secret: string } | undefined;
}

/** Sent with every request. */
function headersFor({ token }: Listmonk): Record<string, string> {
  return {
    // A Worker names none by itself, and Cloudflare may refuse a request without one.
    "User-Agent": "lewellingmilwaukie.org signup",
    ...(token && { "CF-Access-Client-Id": token.id, "CF-Access-Client-Secret": token.secret }),
  };
}

/**
 * Whether our list is there to join. With a wrong or deleted list, listmonk
 * answers a new address as it answers a subscribed one, and sends nothing.
 */
export async function listed(listmonk: Listmonk, signal: AbortSignal): Promise<boolean> {
  const { url, list } = listmonk;
  try {
    const response = await fetch(new URL("/api/public/lists", url), {
      headers: headersFor(listmonk),
      redirect: "manual",
      signal,
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      console.error(`listmonk answered ${response.status} when asked for its lists`);
      return false;
    }
    const lists = await response.json();
    const found =
      Array.isArray(lists) &&
      lists.some((one: { uuid?: unknown } | null) => one?.uuid === list.toLowerCase());
    if (!found) console.error("the newsletter list was not found among listmonk's public lists");
    return found;
  } catch (error) {
    console.error(`listmonk did not give its lists: ${nameOf(error)}`);
    return false;
  }
}

export async function subscribe(
  listmonk: Listmonk,
  email: string,
  name: string,
  signal: AbortSignal,
): Promise<Outcome> {
  const { url, list } = listmonk;
  try {
    const response = await fetch(new URL("/api/public/subscription", url), {
      method: "POST",
      headers: { ...headersFor(listmonk), "Content-Type": "application/json" },
      body: JSON.stringify({ email, name, list_uuids: [list] }),
      // A redirect is a login page or a wrong address, never a signup.
      redirect: "manual",
      signal,
    });
    // Only the status is logged, since the text can name the address.
    if (response.status !== 200) {
      await response.body?.cancel();
      console.error(`listmonk answered ${response.status}`);
      // listmonk's own errors are 400 and 500, also for a failed send. The others
      // from 501 come from a server in between, which may have lost its answer.
      return response.status <= 500 ? "failed" : "unknown";
    }
    const body = await response.json<{ data?: { has_optin?: unknown } } | null>();
    const sent = body?.data?.has_optin;
    if (typeof sent === "boolean") return sent ? "sent" : "none";
    console.error("listmonk answered 200 with something else");
  } catch (error) {
    console.error(`listmonk did not answer: ${nameOf(error)}`);
  }
  return "unknown";
}

/** Never the message, which can hold what was sent. */
const nameOf = (error: unknown) => (error instanceof Error ? error.name : "error");
