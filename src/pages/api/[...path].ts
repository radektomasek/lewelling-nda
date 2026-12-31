// Passes /api/* to the signup Worker, which has no address of its own.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

export const ALL: APIRoute = async ({ request }) => {
  try {
    return await env.SIGNUP.fetch(request);
  } catch {
    console.error("the signup Worker did not answer");
  }
  const headers = { "Cache-Control": "no-store" };
  // As the signup Worker does: a plain form post always lands on a page.
  return request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")
    ? new Response(null, { status: 303, headers: { ...headers, Location: "/signup-problem" } })
    : Response.json({ ok: false }, { status: 502, headers });
};
