import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles/tokens.css", "utf8");

/** Follows a variable down to its hsl() value and returns relative luminance. */
function luminance(name: string): number {
  const value = css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1];
  if (!value) throw new Error(`${name} is not defined`);
  const alias = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (alias) return luminance(alias);

  const [h = 0, s = 0, l = 0] = value.match(/[\d.]+/g)?.map(Number) ?? [];
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

test.each([
  ["--focus-ring", "--surface-page"],
  ["--focus-ring", "--surface-card"],
  ["--focus-ring", "--surface-highlight"],
  ["--focus-ring-on-dark", "--surface-dark"],
  ["--border-input", "--surface-page"],
  ["--border-input", "--surface-card"],
])("%s reaches 3:1 on %s", (line, surface) => {
  expect(contrast(line, surface)).toBeGreaterThanOrEqual(3);
});
