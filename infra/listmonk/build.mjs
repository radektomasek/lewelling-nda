/*
 * Makes infra/listmonk/dist/static, which listmonk loads over its own pages and
 * emails: the files in static/, and the site's stylesheet, fonts and logo. They come
 * from src/, so listmonk's pages change with the site.
 *   node infra/listmonk/build.mjs
 */
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

export async function buildPages() {
  const pages = path("dist/static");
  const files = `${pages}/public/static`;
  // Emptied, not deleted: a running listmonk has this very folder.
  rmSync(files, { recursive: true, force: true });
  cpSync(path("static"), pages, { recursive: true });
  cpSync(path("../../src/assets/art/logo.svg"), `${files}/logo.svg`);
  await build({
    configFile: false,
    logLevel: "warn",
    // Addresses inside the stylesheet are relative to it.
    base: "./",
    publicDir: false,
    build: {
      outDir: files,
      emptyOutDir: false,
      rollupOptions: {
        input: { site: path("../../src/styles/global.css") },
        output: { assetFileNames: "[name][extname]" },
      },
    },
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildPages();
