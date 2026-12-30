import { defineConfig } from "cf/config";

// The preview site: the built pages and nothing else. It is its own Worker, so
// the token that publishes previews cannot touch the real site later.
export default defineConfig({
  worker: {
    name: "lewelling-preview",
    compatibilityDate: "2026-12-01",
    workersDev: true,
    previewUrls: true,
    assets: {
      // Addresses have no last slash, as links and canonical tags are written.
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "404-page",
    },
  },
});
