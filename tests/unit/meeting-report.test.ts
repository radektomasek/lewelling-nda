import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";

/** Runs the preview workflow's report against a stand-in for the deployed site. */
async function report(header: string | undefined, status = 200) {
  const site = createServer((request, response) => {
    if (request.url === "/") {
      response.end('<script>await fetch("/_server-islands/MeetingDate?e=a&p=&s=", {})</script>');
    } else {
      response.writeHead(status, header ? { "X-Meeting-Date": header } : {}).end();
    }
  });
  await new Promise<void>((ready) => site.listen(0, ready));
  const folder = mkdtempSync(join(tmpdir(), "report-"));
  const summary = join(folder, "summary.md");
  try {
    // Rejects, and so fails the test, if the script exits with an error.
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["scripts/meeting-date.mjs", `http://localhost:${(site.address() as AddressInfo).port}`],
      { env: { ...process.env, GITHUB_STEP_SUMMARY: summary } },
    );
    return { log: stdout, summary: readFileSync(summary, "utf8") };
  } finally {
    site.close();
    rmSync(folder, { recursive: true });
  }
}

test("the City's date: printed, with no warning", async () => {
  const { log, summary } = await report("city");
  expect(log).toBe("X-Meeting-Date: city\n");
  expect(summary).toContain("`X-Meeting-Date: city`");
  expect(summary).not.toContain("WARNING");
});

for (const [name, header, status, reason] of [
  ["a worked-out date", "calculated: the City answered 403", 200, "the City answered 403"],
  ["no header", undefined, 200, "no X-Meeting-Date header"],
  ["a failed request", undefined, 500, "answered 500"],
] as const) {
  test(`${name}: a warning with the reason, and no failure`, async () => {
    const { log, summary } = await report(header, status);
    expect(log).toMatch(new RegExp(`^::warning title=.*${reason}`, "m"));
    expect(summary).toContain("[!WARNING]");
    expect(summary).toContain(reason);
  });
}
