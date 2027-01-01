import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// SITE=live makes the real one, and anything else the preview's: docs/runbook.md.
const live = process.env["SITE"] === "live";

// Where listmonk is, and which list to join. The preview has neither, and then
// the Worker refuses every signup: see ready() in src/index.ts.
const listmonk = live ? "https://admin.lewellingmilwaukie.org" : process.env["LISTMONK_URL"];
const list = process.env["LISTMONK_LIST"];
if (live && !list) throw new Error("LISTMONK_LIST is missing: see docs/runbook.md");

// The signup API behind the site, which reaches it over a private
// binding. A Worker with a Durable Object gets no address per version, so this is
// not part of the site's own Worker: pull requests would lose their previews.
export default defineConfig({
  worker: {
    name: live ? "lewelling-signup" : "lewelling-preview-signup",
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
      // The live site stays closed until P11, when real email works. Tests set their own
      // LISTMONK_URL, and are open.
      SIGNUPS_OPEN: bindings.json(!live && listmonk !== undefined),
      LISTMONK_URL: listmonk ? bindings.text(listmonk) : undefined,
      LISTMONK_LIST: list ? bindings.text(list) : undefined,
      // For the hashes of addresses. Set in Cloudflare, never here: docs/runbook.md.
      HASH_KEY: listmonk ? bindings.secret() : undefined,
      // For Cloudflare Access, which is in front of the live listmonk only.
      ACCESS_CLIENT_ID: live ? bindings.secret() : undefined,
      ACCESS_CLIENT_SECRET: live ? bindings.secret() : undefined,
    },
    exports: { Signups: exports.durableObject({ storage: "sqlite" }) },
  },
});
