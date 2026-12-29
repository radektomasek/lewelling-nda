import { globSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { styleBlocks, styleProblems } from "./styles";

const components = globSync("src/**/*.{astro,svelte}");
const blocks = components.flatMap((file) =>
  styleBlocks(readFileSync(file, "utf8")).map((css) => ({ file, css })),
);
const shared = "src/styles/components.css";

describe("style check", () => {
  test.each([
    ["a { color: var(--clr-forest); }", "palette variable"],
    ["a { color: #1f4d3a; }", "hex colour"],
    ["a { border: 1px solid #FFF }", "hex colour"],
    ["a { font-size: 14px; }", "px font size"],
    ["a { font: 600 14px/1.2 sans-serif; }", "px font size"],
  ])("fails on %s", (css, problem) => {
    expect(styleProblems(css)).toContain(problem);
  });

  test("passes meaning variables, rem and id selectors", () => {
    const css = "#add { color: var(--text-main); font-size: 1rem; }";
    expect(styleProblems(css)).toEqual([]);
  });

  test("shared component styles are clean", () => {
    expect(styleProblems(readFileSync(shared, "utf8"))).toEqual([]);
  });

  test("component <style> blocks are clean and in the components layer", () => {
    for (const { file, css } of blocks) {
      expect(styleProblems(css), file).toEqual([]);
      expect(css.trim(), file).toMatch(/^@layer components\s*\{/);
    }
  });
});

test("the layer order is declared exactly once", () => {
  const declarations = globSync("src/**/*.{css,astro,svelte}").flatMap(
    (file) => readFileSync(file, "utf8").match(/@layer\s+[\w-]+\s*,[^;{]*;/g) ?? [],
  );
  expect(declarations).toEqual([
    "@layer reset, base, layout, components, utilities;",
  ]);
});
