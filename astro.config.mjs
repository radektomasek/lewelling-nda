// @ts-check
import { satteri } from "@astrojs/markdown-satteri";
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://lewellingmilwaukie.org",
  // Links and canonical tags have no last slash; public/_headers and
  // cloudflare.config.ts serve pages the same way.
  trailingSlash: "never",
  // Astro adds a hash for each of its own scripts and styles to every page.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
    },
  },
  integrations: [svelte()],
  // The legal text is shown as written, with its own quotes and dashes.
  markdown: {
    processor: satteri({ features: { smartPunctuation: false } }),
    // There are no code blocks, and the highlighter's styles break the policy.
    syntaxHighlight: false,
  },
});
