import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Where listmonk is, and which list to join. The preview has neither, and then
// the Worker refuses every signup: see ready() in src/index.ts.
const listmonk = process.env["LISTMONK_URL"];
const list = process.env["LISTMONK_LIST"];

// The signup API behind the preview site, which reaches it over a private
// binding. A Worker with a Durable Object gets no address per version, so this is
// not part of the site's own Worker: pull requests would lose their previews.
export default defineConfig({
  worker: {
    name: "lewelling-preview-signup",
    entrypoint,
    compatibilityDate: "2026-12-01",
    // No public address of any kind.
    workersDev: false,
    previewUrls: false,
    // Not the line per request, which would hold visitors' IP addresses.
    observability: { logs: { enabled: true, invocationLogs: false } },
    env: {
      // Signups in any 24 hours, so never more confirmation emails than this.
      DAILY_CAP: bindings.json(50),
      // Longer than listmonk takes to send an email. P9 measures that.
      MIN_ANSWER_MS: bindings.json(3000),
      LISTMONK_URL: listmonk ? bindings.text(listmonk) : undefined,
      LISTMONK_LIST: list ? bindings.text(list) : undefined,
      // For the hashes of addresses. Set in Cloudflare, never here: docs/runbook.md.
      HASH_KEY: listmonk ? bindings.secret() : undefined,
    },
    exports: { Signups: exports.durableObject({ storage: "sqlite" }) },
  },
});
