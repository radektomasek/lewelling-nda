// Every page of the build is scored; a new one is picked up by itself.
const { files } = require("./tests/e2e/pages.ts");

const atLeast95 = ["error", { minScore: 0.95, aggregationMethod: "median" }];

module.exports = {
  ci: {
    collect: {
      staticDistDir: "./dist",
      url: files.map((file) => `http://localhost/${file}`),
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
