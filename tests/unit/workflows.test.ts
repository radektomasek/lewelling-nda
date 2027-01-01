import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

for (const name of ["ci", "preview"]) {
  test(`${name}.yml installs Chromium before a browser test needs it`, () => {
    const lines = readFileSync(`.github/workflows/${name}.yml`, "utf8").split("\n");
    const install = lines.findIndex((line) => /run: .*playwright install .*\bchromium\b/.test(line));
    const use = lines.findIndex((line) => /run: .*(playwright test|test:e2e)/.test(line));
    expect(use).toBeGreaterThan(-1);
    expect(install).toBeGreaterThan(-1);
    expect(install).toBeLessThan(use);
  });
}

test("CI is given no secrets", () => {
  expect(readFileSync(".github/workflows/ci.yml", "utf8")).not.toMatch(/\$\{\{\s*secrets\b/);
});
