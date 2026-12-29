import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("every dependency is pinned to an exact version", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  const all: Record<string, string> = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
  };
  for (const [name, version] of Object.entries(all)) {
    expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
  }
});
