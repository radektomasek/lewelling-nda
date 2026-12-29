import { globSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { describe, expect, test } from "vitest";
import { inlineSvg, ownStyles, relativeMediaQueries, styleProblems } from "./styles";

const read = (file: string) => readFileSync(file, "utf8");
const sources = globSync("src/**/*.{astro,svelte}");
const stylesheets = globSync("src/styles/**/*.css");
const componentSheets = globSync("src/styles/components/*.css");
const layerOrder = "@layer reset, base, layout, components, utilities;";

describe("style check", () => {
  test.each([
    "<style>a { color: red }</style>",
    "<style is:inline></style>",
    `<a style="color: red">`,
    `<a style='margin: 0'>`,
    `<a style={{ margin: 0 }}>`,
    `<a style:color="red">`,
    `<a style:color>`,
    `<a {style}>`,
  ])("fails on %s in a component", (markup) => {
    expect(ownStyles(markup)).not.toEqual([]);
  });

  test("passes markup with classes only", () => {
    expect(ownStyles(`<a class="lifestyle" data-style="x">In style</a>`)).toEqual([]);
  });

  test("no component has a <style> block or a style attribute", () => {
    expect(sources.length).toBeGreaterThan(0);
    for (const file of sources) expect(ownStyles(read(file)), file).toEqual([]);
  });

  test("no component has SVG markup", () => {
    expect(inlineSvg('<svg viewBox="0 0 24 24">')).not.toEqual([]);
    expect(inlineSvg('<img src="logo.svg" alt="" />')).toEqual([]);
    for (const file of sources) expect(inlineSvg(read(file)), file).toEqual([]);
  });

  test.each([
    "@media (width >= 47.5rem) {}",
    "@media (min-width: 40em) {}",
    "@media screen and (width < .5rem) {}",
  ])("fails on %s", (css) => {
    expect(relativeMediaQueries(css)).toHaveLength(1);
  });

  test("passes px media queries, with rem inside them", () => {
    const css = "@media (width >= 760px) { a { min-height: 2rem } }";
    expect(relativeMediaQueries(css)).toEqual([]);
  });

  test("every media query is in px", () => {
    for (const file of stylesheets) {
      expect(relativeMediaQueries(read(file)), file).toEqual([]);
    }
  });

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

  test("stylesheets use meaning variables only, except the palette itself", () => {
    for (const file of stylesheets.filter((file) => basename(file) !== "tokens.css")) {
      expect(styleProblems(read(file)), file).toEqual([]);
    }
  });

  test("each component stylesheet is in the components layer and imported", () => {
    const global = read("src/styles/global.css");
    expect(componentSheets.length).toBeGreaterThan(0);
    for (const file of componentSheets) {
      expect(read(file).trim(), file).toMatch(/^@layer components\s*\{/);
      expect(global, file).toContain(`@import "./components/${basename(file)}";`);
    }
  });
});

test("the ground beside the skyline is the artwork's own color", () => {
  const token = read("src/styles/tokens.css").match(/--clr-leaf:\s*hsl\(([^)]+)\)/)?.[1];
  for (const size of ["wide", "phone"]) {
    const art = read(`src/assets/art/skyline-${size}.svg`);
    const ground = art.match(/y="200" width="\d+" height="14" fill="hsl\(([^)]+)\)"/)?.[1];
    expect(ground?.replaceAll(",", ""), size).toBe(token);
  }
});

test("the layer order is declared exactly once", () => {
  const declarations = [...stylesheets, ...sources].flatMap(
    (file) => read(file).match(/@layer\s+[\w-]+\s*,[^;{]*;/g) ?? [],
  );
  expect(declarations).toEqual([layerOrder]);
});
