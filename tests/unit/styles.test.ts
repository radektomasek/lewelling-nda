import { globSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { inlineStyles, styleBlocks, styleProblems } from "./styles";

const components = globSync("src/**/*.{astro,svelte}");
const blocks = components.flatMap((file) =>
  styleBlocks(readFileSync(file, "utf8")).map((css) => ({ file, css })),
);
const shared = "src/styles/components.css";
const layerOrder = "@layer reset, base, layout, components, utilities;";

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

  test.each([
    [`<a style="color: var(--clr-forest)">`, "palette variable"],
    [`<a style='color: #1f4d3a'>`, "hex colour"],
    [`<p style="margin: 0; font-size: 14px">`, "px font size"],
    [`<a style={\`color: #fff; margin: \${gap}\`}>`, "hex colour"],
    [`<a style={{ fontSize: "14px" }}>`, "px font size"],
    [`<a style:color="var(--clr-gold)">`, "palette variable"],
    [`<a style:font-size="14px">`, "px font size"],
  ])("fails on the inline style in %s", (markup, problem) => {
    expect(inlineStyles(markup).flatMap(styleProblems)).toContain(problem);
  });

  test("component inline styles are clean", () => {
    for (const file of components) {
      const styles = inlineStyles(readFileSync(file, "utf8"));
      expect(styles.flatMap(styleProblems), file).toEqual([]);
    }
  });

  test("shared component styles are clean", () => {
    expect(styleProblems(readFileSync(shared, "utf8"))).toEqual([]);
  });

  test("component <style> blocks are clean and in the components layer", () => {
    for (const { file, css } of blocks.filter(({ css }) => css.trim() !== layerOrder)) {
      expect(styleProblems(css), file).toEqual([]);
      expect(css.trim(), file).toMatch(/^@layer components\s*\{/);
    }
  });
});

test("the layer order is declared exactly once", () => {
  const declarations = globSync("src/**/*.{css,astro,svelte}").flatMap(
    (file) => readFileSync(file, "utf8").match(/@layer\s+[\w-]+\s*,[^;{]*;/g) ?? [],
  );
  expect(declarations).toEqual([layerOrder]);
});
