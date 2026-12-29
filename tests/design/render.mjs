// Makes the reference images in ./reference from the design files.
//   node tests/design/render.mjs
// The design files need a support.js that is not in the repo, so their
// placeholders are filled in here. Fonts come from src/assets/fonts, and nothing
// is fetched from elsewhere.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const screens = [
  { design: "Main", image: "home-1280", width: 1280 },
  { design: "Main-Mobile", image: "home-390", width: 390 },
  { design: "Privacy", image: "privacy-1280", width: 1280 },
  { design: "Privacy-Mobile", image: "privacy-390", width: 390 },
  { design: "Terms", image: "terms-1280", width: 1280 },
  { design: "Terms-Mobile", image: "terms-390", width: 390 },
];

// The idle form, with the meeting's fallback text.
const values = {
  nextMeeting: "Second Wednesday of every month, except July and August",
  emailStyle:
    "height:48px;padding:0 14px;font-family:inherit;font-size:1rem;border:1px solid hsl(145.7, 6.5%, 57.6%);border-radius:10px;background:hsl(0, 0%, 100%);box-sizing:border-box;width:100%",
};

const fonts = [
  ["Montserrat", "montserrat", [600, 700]],
  ["Open Sans", "open-sans", [400, 600, 700]],
]
  .flatMap(([family, file, weights]) =>
    weights.map((weight) => {
      const url = new URL(
        `../../src/assets/fonts/${file}-latin-${weight}-normal.woff2`,
        import.meta.url,
      );
      const data = readFileSync(url).toString("base64");
      return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data})}`;
    }),
  )
  .join("");

// An <sc-if> with no other inside it. They nest, so the inner ones go first.
const condition =
  /<sc-if [^>]*hint-placeholder-val="\{\{ (true|false) \}\}">((?:(?!<sc-if)[\s\S])*?)<\/sc-if>/g;

function fill(html) {
  let filled = html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<link [^>]*fonts\.googleapis[^>]*>/, `<style>${fonts}</style>`)
    .replace(/<\/?(x-dc|helmet)>/g, "")
    .replace(/ on[A-Z]\w+="[^"]*"| aria-invalid="[^"]*"/g, "")
    .replace(/\{\{ (\w+) \}\}/g, (found, name) => values[name] ?? found);
  while (filled.search(condition) >= 0) {
    filled = filled.replace(condition, (_, shown, content) =>
      shown === "true" ? content : "",
    );
  }
  return filled;
}

const out = new URL("./reference/", import.meta.url);
mkdirSync(out, { recursive: true });
const filledFile = join(tmpdir(), "design-reference.html");
const browser = await chromium.launch();

for (const { design, image, width } of screens) {
  const source = new URL(`../../docs/design/${design}.dc.html`, import.meta.url);
  writeFileSync(filledFile, fill(readFileSync(source, "utf8")));
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.goto(pathToFileURL(filledFile).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: new URL(`${image}.png`, out).pathname, fullPage: true });
  await page.close();
}

await browser.close();
rmSync(filledFile);
