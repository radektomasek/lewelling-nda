import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const lines = readFileSync("docs/runbook.md", "utf8").split("\n");

// zsh, the shell on a Mac, takes "# ..." in a pasted command as more words for it.
test("no command in the runbook has a comment", () => {
  const comments: string[] = [];
  let commands = 0;
  let block: string | undefined;
  for (const [index, line] of lines.entries()) {
    const fence = /^\s*```\s*(\w*)/.exec(line);
    if (fence) block = block === undefined ? fence[1] : undefined;
    else if (block !== undefined && /^(sh|bash|zsh|shell|console)$/.test(block)) {
      commands++;
      if (/(^|\s)#/.test(line)) comments.push(`${index + 1}: ${line.trim()}`);
    }
  }
  expect(commands).toBeGreaterThan(0);
  expect(comments).toEqual([]);
});
