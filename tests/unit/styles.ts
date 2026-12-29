/** Returns the rules a piece of component CSS breaks. */
export function styleProblems(css: string): string[] {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: [string, RegExp][] = [
    ["palette variable", /--clr-/],
    // A hex colour in a value, so that selectors such as #add are not flagged.
    ["hex colour", /:[^;{}]*#(?:[0-9a-f]{3,4}){1,2}\b(?=[^{}]*(?:;|\}|$))/i],
    ["px font size", /\bfont(?:-?size)?["']?\s*:[^;{}]*\dpx/i],
  ];
  return rules.filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
}

/** The contents of every <style> block in an .astro or .svelte file. */
export function styleBlocks(source: string): string[] {
  return [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(
    (match) => match[1] ?? "",
  );
}

/**
 * The contents of every inline style in an .astro or .svelte file: style="...",
 * style={...} and Svelte's style:property="..." (returned as a declaration).
 */
export function inlineStyles(source: string): string[] {
  const attribute =
    /\sstyle(?::([\w-]+)(?:\|important)?)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\})/g;
  return [...source.matchAll(attribute)].map((match) => {
    const [, property, double, single, braces] = match;
    const value = double ?? single ?? braces ?? "";
    return property ? `${property}: ${value}` : value;
  });
}
