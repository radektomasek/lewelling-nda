import { globSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * What is left to fill in: "[anything]" and the design's draft note, in the text
 * a page shows or in its attributes. The page is parsed first, so formatting or
 * character codes inside the brackets do not hide them.
 */
function placeholders(page: Page, html: string): Promise<string[]> {
  return page.evaluate((source) => {
    const parsed = new DOMParser().parseFromString(source, "text/html");
    // Scripts and styles use brackets of their own.
    for (const element of parsed.querySelectorAll("script, style")) element.remove();
    const values = [parsed.documentElement.textContent ?? ""];
    for (const element of parsed.querySelectorAll("*")) {
      for (const { name, value } of element.attributes) {
        // The data Astro hands to a component; what it shows is in the text.
        if (element.localName !== "astro-island" || name !== "props") values.push(value);
      }
    }
    return values.flatMap(
      (value) => value.match(/\[[^\]]*\]|Draft\s+for\s+review/gi) ?? [],
    );
  }, html);
}

for (const [html, found] of [
  ["<p>Effective date: [date] · Draft for review</p>", ["[date]", "Draft for review"]],
  ["<p>since [<b>date</b>]</p>", ["[date]"]],
  ["<p>within [<strong>number</strong>] days</p>", ["[number]"]],
  ["<p>within [**number**] days</p>", ["[**number**]"]],
  ["<p>&#91;ZIP&#x5d; and &lbrack;name&rbrack;</p>", ["[ZIP]", "[name]"]],
  ["<p>Draft <em>for</em>\nreview</p>", ["Draft for\nreview"]],
  ['<meta content="[name]">', ["[name]"]],
  ['<astro-island props="[0]"><a>[label]</a></astro-island>', ["[label]"]],
  ["<script>a[0]</script><style>a[href] {}</style><p>Fine</p>", []],
] as const) {
  test(`L1: the search reads ${JSON.stringify(html)}`, async ({ page }) => {
    expect(await placeholders(page, html)).toEqual(found);
  });
}

// The pages have just been built.
test("L1: no built page has a placeholder", async ({ page }) => {
  const files = globSync("dist/**/*.html");
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    // Soft, so that one run names every page with something to fill in.
    expect.soft(await placeholders(page, readFileSync(file, "utf8")), file).toEqual([]);
  }
});
