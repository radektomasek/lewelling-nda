import { expect, test } from "@playwright/test";
import { pages } from "./pages";

for (const path of pages) {
  test(`${path} has a content security policy that blocks nothing of its own`, async ({
    page,
  }) => {
    const blocked: string[] = [];
    await page.exposeFunction("reportBlocked", (what: string) => blocked.push(what));
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        const report = (window as unknown as { reportBlocked(what: string): void })
          .reportBlocked;
        report(`${event.violatedDirective} ${event.blockedURI}`);
      });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator('meta[http-equiv="content-security-policy"]')).toHaveCount(1);
    // Nor does the meeting date appear unless its script ran.
    if (path === "/") await expect(page.locator("#meeting time")).toBeVisible();
    // The menu button only works if its script was allowed to run.
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
    expect(blocked).toEqual([]);
  });
}
