// Every page of the build is scored; a new one is picked up by itself.
const { pages, unindexed } = require("./tests/e2e/pages.ts");

// A deployed address to score in place of the built files, such as a preview.
const deployed = process.env.BASE_URL;

// The signup results stay out of search engines on purpose, so they are scored in
// a second round without that one audit. Every threshold still applies to them.
const second = process.env.LIGHTHOUSE_UNINDEXED === "1";
const local = pages.filter((path) => unindexed.includes(path) === second);

const atLeast95 = ["error", { minScore: 0.95, aggregationMethod: "median" }];

module.exports = {
  ci: {
    collect: {
      ...(deployed
        ? {
            url: pages.map((path) => new URL(path, deployed).href),
            // A preview tells search engines to stay out, which is on purpose.
            settings: { skipAudits: ["is-crawlable"] },
          }
        : {
            // Served by the site's own preview, so the meeting date loads too.
            startServerCommand: "node tests/serve.mjs 4331",
            startServerReadyPattern: "ready in",
            url: local.map((path) => `http://localhost:4331${path}`),
            // The second round adds to the results of the first.
            ...(second && { additive: true, settings: { skipAudits: ["is-crawlable"] } }),
          }),
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        "categories:performance": atLeast95,
        "categories:accessibility": atLeast95,
        "categories:best-practices": atLeast95,
        "categories:seo": atLeast95,
      },
    },
  },
};
