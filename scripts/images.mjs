// Makes the home-screen icon and the link preview in public/ from the artwork.
//   node scripts/images.mjs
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
];

const browser = await chromium.launch();
for (const { path, width, height, html } of images) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<!doctype html><style>body{margin:0}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file(path).pathname });
  await page.close();
}
await browser.close();
