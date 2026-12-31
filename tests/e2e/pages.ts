/*
 * Every page of the site, read from the build, so that a new page is checked
 * without anyone remembering to add it. The browser tests and Lighthouse both
 * use this list. Build the site first; playwright.config.ts does.
 */
import { globSync } from "node:fs";

/** Where the build puts the files that are served as they are. */
export const built = ".cloudflare/output/v1/workers/default/assets";

/** The HTML files of the build, as they are named there. */
export const files: string[] = globSync("**/*.html", { cwd: built }).sort();

if (files.length === 0) throw new Error("the build has no pages: build the site first");

/** Their addresses, as the site links to them: no "index.html", no last slash. */
export const pages: string[] = files.map(
  (file) => `/${file.replace(/(^|\/)index\.html$|\.html$/, "")}`,
);

/** Results of a plain form post. They mean nothing to someone coming from a search. */
export const unindexed = ["/check-inbox", "/signup-problem"];
