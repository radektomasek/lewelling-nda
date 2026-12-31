import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  // Tests start from nothing, and leave nothing behind.
  plugins: [cloudflare({ persistState: process.env["LISTMONK_URL"] === undefined })],
});
