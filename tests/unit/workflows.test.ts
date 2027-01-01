import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");

test("a deploy is started by hand, from main, and waits for approval", () => {
  expect(/^on:\n {2}workflow_dispatch:/m.test(deploy)).toBe(true);
  expect(deploy).not.toMatch(/pull_request|^ {2}push:|schedule:/m);
  const jobs = deploy.slice(deploy.indexOf("\njobs:")).split(/\n {2}(?=[a-z]+:\n)/).slice(1);
  expect(jobs).toHaveLength(2);
  for (const job of jobs) {
    expect(job).toContain("environment: production");
    expect(job).toContain("github.ref == 'refs/heads/main'");
    // Each has the key to one provider only.
    const secrets = new Set([...job.matchAll(/secrets\.(FLY|CLOUDFLARE)_/g)].map(([, one]) => one));
    expect(secrets.size).toBe(1);
  }
});

test("listmonk is never given a public address", () => {
  const command = JSON.parse(readFileSync("package.json", "utf8")).scripts["deploy:listmonk"];
  expect(command).toContain("--no-public-ips");
  expect(command).toContain("--ha=false");
  const config = readFileSync("infra/fly/fly.toml", "utf8").replace(/^#.*$/gm, "");
  expect(config).not.toMatch(/services|DB_SSL_MODE/);
});

test("the deploy of listmonk finds its files", () => {
  const command = JSON.parse(readFileSync("package.json", "utf8")).scripts["deploy:listmonk"];
  // fly goes into the folder it is given first, and looks for the files from there.
  const folder = /fly deploy ([^-\s]\S*)/.exec(command)?.[1] ?? ".";
  for (const [option, file] of [["config", "infra/fly/fly.toml"], ["dockerfile", "infra/fly/Dockerfile"]]) {
    const given = new RegExp(`--${option} (\\S+)`).exec(command)?.[1] ?? "";
    expect(join(folder, given), option).toBe(file);
  }
  // The image is given what is in that folder.
  for (const [, files = ""] of readFileSync("infra/fly/Dockerfile", "utf8").matchAll(/^COPY (?!--from)(.+) \S+$/gm)) {
    for (const file of files.split(" ").filter((part) => !part.startsWith("--"))) {
      // Made by infra/listmonk/build.mjs, right before.
      if (!file.startsWith("listmonk/dist/")) expect(existsSync(join(folder, file)), file).toBe(true);
    }
  }
});

// CI cannot see this: a file that git ignores is never there.
test("git ignores nothing that the live listmonk is made from", () => {
  const ignored = execFileSync("git", ["ls-files", "--others", "--ignored", "--exclude-standard", "infra", "tests/fly"]);
  const files = ignored.toString().split("\n").filter((file) => file && !file.startsWith("infra/listmonk/dist/"));
  expect(files).toEqual([]);
});

test("CI is given no secrets", () => {
  expect(readFileSync(".github/workflows/ci.yml", "utf8")).not.toMatch(/\$\{\{\s*secrets\b/);
});
