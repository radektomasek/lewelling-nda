// @ts-check
import { satteri } from "@astrojs/markdown-satteri";
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://lewellingmilwaukie.org",
  integrations: [svelte()],
  // The legal text is shown as written, with its own quotes and dashes.
  markdown: { processor: satteri({ features: { smartPunctuation: false } }) },
});
