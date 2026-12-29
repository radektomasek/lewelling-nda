import { expect, test } from "@playwright/test";
import { pages } from "./pages";

for (const path of pages) {
  test(`A4: ${path} stores nothing and asks no other site`, async ({
    page,
    context,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "").origin;
    const external: string[] = [];
    const cookieHeaders: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (!url.startsWith("data:") && new URL(url).origin !== origin) external.push(url);
    });
    page.on("response", (response) => {
      if (response.headers()["set-cookie"]) cookieHeaders.push(response.url());
    });

    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

    expect(cookieHeaders).toEqual([]);
    expect(await context.cookies()).toEqual([]);
    const stored = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }));
    expect(stored).toEqual({ local: 0, session: 0, databases: 0, caches: 0 });
    expect(external).toEqual([]);
  });
}
