const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Returns the rules a stylesheet breaks. */
export function styleProblems(css: string): string[] {
  const code = withoutComments(css);
  const rules: [string, RegExp][] = [
    ["palette variable", /--clr-/],
    // A hex colour in a value, so that selectors such as #add are not flagged.
    ["hex colour", /:[^;{}]*#(?:[0-9a-f]{3,4}){1,2}\b(?=[^{}]*(?:;|\}|$))/i],
    // Every way of writing a colour out; color-mix() of variables is fine.
    ["raw colour function", /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i],
    ["px font size", /\bfont(?:-?size)?\s*:[^;{}]*\dpx/i],
  ];
  return rules.filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
}

/** The media queries in a stylesheet that are sized in rem or em. */
export function relativeMediaQueries(css: string): string[] {
  const queries = withoutComments(css).match(/@(?:media|custom-media)[^{;]*/g) ?? [];
  return queries.map((query) => query.trim()).filter((query) => /[\d.]r?em\b/i.test(query));
}

/** SVG markup in an .astro or .svelte file. Artwork belongs in src/assets. */
export function inlineSvg(source: string): string[] {
  return source.match(/<svg\b/gi) ?? [];
}

/**
 * The styling an .astro or .svelte file holds itself: <style> blocks, style
 * attributes and Svelte's style: directives. All CSS belongs in src/styles.
 */
export function ownStyles(source: string): string[] {
  return (
    source.match(/<style\b|\sstyle\s*=|\sstyle:[\w-]+|\{\s*style\s*\}/gi) ?? []
  ).map((found) => found.trim());
}
