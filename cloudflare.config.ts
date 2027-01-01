import { bindings, defineConfig } from "cf/config";

// The built pages, and a Worker for the meeting date. SITE=live makes the real site,
// and anything else the preview. They are Workers of their own, so the token that
// publishes previews cannot touch the real site.
const live = process.env["SITE"] === "live";

export default defineConfig({
  worker: {
    name: live ? "lewelling" : "lewelling-preview",
    compatibilityDate: "2026-12-01",
    // Otherwise Cloudflare never asks the Worker when a browser opens an address
    // with no file, and that includes a form posted with JavaScript off. Not
    // assets.runWorkerFirst: a list there keeps the Worker from every other path.
    compatibilityFlags: ["assets_navigation_has_no_effect"],
    // The real site has no address of any kind yet. It gets one only behind a login,
    // and its domain in P13: docs/runbook.md.
    workersDev: !live,
    previewUrls: !live,
    // Keeps what the code logs. Not the line per request, which would hold
    // visitors' IP addresses.
    observability: { logs: { enabled: true, invocationLogs: false } },
    assets: {
      // Addresses have no last slash, as links and canonical tags are written.
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "404-page",
    },
    // The signup Worker, in worker/. It must be deployed before this one.
    env: {
      SIGNUP: bindings.worker({ worker: live ? "lewelling-signup" : "lewelling-preview-signup" }),
    },
  },
});
