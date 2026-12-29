// @ts-check
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://lewellingmilwaukie.org",
  integrations: [svelte()],
});
