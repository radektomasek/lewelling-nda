/*
 * Astro asks the browser to preload each server island. Safari does not reuse the
 * preload, so it asked for the meeting date, and so the City, twice. The link is
 * taken out of the pages as they are built.
 */
import { defineMiddleware } from "astro:middleware";

const preload = /<link rel="preload" as="fetch" href="\/_server-islands\/[^>]*>/g;

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  const page = response.headers.get("content-type")?.startsWith("text/html");
  if (!context.isPrerendered || !page) return response;
  return new Response((await response.text()).replace(preload, ""), response);
});
