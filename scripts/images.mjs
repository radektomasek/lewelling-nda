// Makes the pictures that have to be PNG from the artwork: the home-screen icon, the
// link preview and the logo in emails.
//   node scripts/images.mjs            all of them
//   node scripts/images.mjs email      those with "email" in their path
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const file = (path) => new URL(`../${path}`, import.meta.url);
const data = (type, path) =>
  `data:${type};base64,${readFileSync(file(path)).toString("base64")}`;
const art = (name) => data("image/svg+xml", `src/assets/art/${name}.svg`);
const font = (family, name, weight) =>
  `@font-face{font-family:"${family}";font-weight:${weight};src:url(${data(
    "font/woff2",
    `src/assets/fonts/${name}-latin-${weight}-normal.woff2`,
  )})}`;

// The colors of src/styles/tokens.css.
const forest = "hsl(155.2 42.6% 21.2%)";
const cream = "hsl(40 45.5% 93.5%)";
const ink = "hsl(150 16.7% 14.1%)";
const muted = "hsl(147.7 7.1% 35.9%)";
const leaf = "hsl(114.4 18.8% 66.7%)";
const gold = "hsl(42.9 84.6% 61.8%)";

const images = [
  {
    path: "public/apple-touch-icon.png",
    width: 180,
    height: 180,
    // The home screen rounds the corners itself, so they are filled here.
    html: `<body style="background:${forest}">
      <img src="${art("logo")}" width="180" height="180">`,
  },
  {
    path: "public/link-preview.png",
    width: 1200,
    height: 630,
    html: `<style>
        ${font("Montserrat", "montserrat", 700)}
        ${font("Open Sans", "open-sans", 700)}
        body { background: ${cream}; color: ${ink}; height: 630px; position: relative }
        header { display: flex; align-items: center; justify-content: center; gap: 40px; padding-top: 130px }
        h1 { margin: 0; font: 700 110px/1.1 Montserrat }
        p { margin: 16px 0 0; font: 700 28px/1.2 "Open Sans"; letter-spacing: 0.1em; text-transform: uppercase; color: ${muted} }
        .art { position: absolute; inset: auto 0 0; background: linear-gradient(to top, ${leaf} 15px, transparent 0) }
        .art img { display: block; width: 100% }
      </style>
      <body>
      <header>
        <img src="${art("logo")}" width="168" height="168">
        <div><h1>Lewelling</h1><p>Neighborhood District Association</p></div>
      </header>
      <div class="art"><img src="${art("skyline-wide")}"></div>`,
  },
  {
    // The wordmark of docs/design/logo-milwaukie.md, for the confirmation email.
    path: "infra/listmonk/static/public/static/email-logo.png",
    width: 328,
    height: 48,
    scale: 2,
    html: `<style>
        ${font("Montserrat", "montserrat", 700)}
        ${font("Montserrat", "montserrat", 400)}
        ${font("Open Sans", "open-sans", 700)}
        body { display: flex; align-items: center; gap: 12px; height: 48px; background: ${cream}; color: ${ink}; white-space: nowrap }
        div { display: flex; align-items: baseline; gap: 9px; font: 700 28px/1.1 Montserrat; letter-spacing: -0.01em }
        i { align-self: center; height: 22px; border-left: 2px solid ${gold} }
        span { color: ${forest}; font-size: 21px; font-weight: 400; letter-spacing: 0 }
        p { margin: 4px 0 0; font: 700 9.5px/1.1 "Open Sans"; letter-spacing: 0.08em; text-transform: uppercase; color: ${muted} }
      </style>
      <body>
      <img src="${art("logo")}" width="44" height="44">
      <section><div>Lewelling<i></i><span>Milwaukie</span></div><p>Neighborhood District Association</p></section>`,
  },
];

const wanted = images.filter(({ path }) => path.includes(process.argv[2] ?? ""));
const browser = await chromium.launch();
for (const { path, width, height, scale = 1, html } of wanted) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(`<!doctype html><style>body{margin:0}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file(path).pathname });
  await page.close();
}
await browser.close();
