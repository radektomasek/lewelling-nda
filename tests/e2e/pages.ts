/*
 * Every page of the site, read from the build, so that a new page is checked
 * without anyone remembering to add it. The browser tests and Lighthouse both
 * use this list. Build the site first; playwright.config.ts does.
 */
import { globSync } from "node:fs";

/** The HTML files of the build, as they are named in dist. */
export const files: string[] = globSync("**/*.html", { cwd: "dist" }).sort();

if (files.length === 0) throw new Error("dist has no pages: build the site first");

/** Their addresses, as the site links to them: no "index.html", no last slash. */
export const pages: string[] = files.map(
  (file) => `/${file.replace(/(^|\/)index\.html$|\.html$/, "")}`,
);
