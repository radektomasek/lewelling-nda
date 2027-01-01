import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { newsletter, smtp, Stack } from "../../infra/local/stack.mjs";
import { inlineSvg, ownStyles } from "./styles";

const read = (file: string) => readFileSync(file, "utf8");
const compose = read("infra/local/compose.yml");
const settings = JSON.parse(read("infra/listmonk/settings.json")) as Record<string, unknown>;
const email = read("infra/listmonk/static/email-templates/subscriber-optin.html");
const pages = globSync("infra/listmonk/static/public/templates/*.html");

/** hsl(155.2 42.6% 21.2%) as #1f4d3a. */
function hex(h: number, s: number, l: number): string {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const value = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

test("the confirmation email uses the site's colors only", () => {
  const palette = [
    ...read("src/styles/tokens.css").matchAll(/--clr-[\w-]+: hsl\(([\d.]+) ([\d.]+)% ([\d.]+)%\)/g),
  ].map(([, h, s, l]) => hex(Number(h), Number(s), Number(l)));
  expect(palette).toContain("#1f4d3a");
  const used = email.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
  expect(used.length).toBeGreaterThan(0);
  for (const color of used) expect(palette).toContain(color);
});

test("listmonk's pages have no styles or SVG of their own", () => {
  expect(pages.length).toBeGreaterThan(0);
  for (const file of pages) {
    expect(ownStyles(read(file)), file).toEqual([]);
    expect(inlineSvg(read(file)), file).toEqual([]);
  }
});

test("the local images are pinned, and only this machine can reach them", () => {
  const images = [...compose.matchAll(/^ +image: (.+)$/gm)].map(([, image]) => image);
  expect(images).toHaveLength(4);
  for (const image of images) expect(image).toMatch(/:[^@]+@sha256:[0-9a-f]{64}$/);
  const ports = compose.match(/^ +- ".*:\d+"$/gm) ?? [];
  expect(ports).toHaveLength(2);
  for (const port of ports) expect(port).toContain('"127.0.0.1:');
  expect(compose).toContain("inside: { internal: true }");
});

test("the settings that protect people are as decided, and hold no secret", () => {
  expect(settings).toMatchObject({
    "app.send_optin_confirmation": true,
    "app.show_optin_page": true,
    "app.enable_public_archive": false,
    "privacy.disable_tracking": true,
    "privacy.record_optin_ip": false,
    "privacy.unsubscribe_header": true,
    "privacy.allow_preferences": true,
    "privacy.allow_blocklist": false,
    "bounce.enabled": false,
    "bounce.webhooks_enabled": false,
  });
  for (const key of Object.keys(settings)) expect(key).not.toMatch(/smtp|password|secret|key/);
});

test("listmonk gives up on an email before the signup Worker stops waiting", () => {
  // Otherwise it may still send one that the visitor was told had failed.
  const wait = Number(/^(\d+)s$/.exec(smtp.wait_timeout)?.[1]) * 1000;
  const patience = Number(
    /patience = ([\d_]+);/.exec(read("worker/src/listmonk.ts"))?.[1]?.replaceAll("_", ""),
  );
  expect(patience).toBeGreaterThan(0);
  // A second is left for the list check and the delays between tries.
  expect(smtp.max_msg_retries * wait).toBeLessThanOrEqual(patience - 1000);
});

test("listmonk tries more often than it has mail connections", () => {
  // All of them may turn out to be dropped, and then it needs a new one.
  expect(smtp.max_msg_retries).toBeGreaterThan(smtp.max_conns);
});

const live = JSON.parse(read("infra/fly/live.json")) as Record<string, unknown>;

// P11 replaces this with SMTP2GO.
test("the live listmonk can email nobody, and is otherwise set to send as tested", () => {
  const { password, ...server } = (live["smtp"] as Record<string, unknown>[])[0] ?? {};
  expect(live["smtp"]).toHaveLength(1);
  expect(password).toBe("");
  expect(server).toEqual({ ...smtp, host: "127.0.0.1", port: 1 });
});

test("the live listmonk is the version we test, and keeps our settings", () => {
  const image = /listmonk\/listmonk:\S+/;
  expect(image.exec(read("infra/fly/Dockerfile"))?.[0]).toBe(image.exec(compose)?.[0]);
  for (const key of Object.keys(live)) expect(settings).not.toHaveProperty(key);
  for (const from of read("infra/fly/Dockerfile").match(/^FROM .+/gm) ?? []) {
    expect(from).toMatch(/@sha256:[0-9a-f]{64}( AS \w+)?$/);
  }
  expect(read("infra/fly/prepare.sql")).toContain(`'${newsletter.name}'`);
});

const samples = [
  { id: 1, name: "Default list" },
  { id: 2, name: "Opt-in list" },
];
const ours = { id: 3, name: newsletter.name };
const made = ["john@example.com", "anon@example.com"];
test.each([
  ["a new install loses both samples", samples, made, [1, 2]],
  ["an interrupted first start loses the other one", samples.slice(1), made, [2]],
  ["samples that somebody signed up to stay", samples, [...made, "neighbor@example.com"], []],
  ["samples stay once our list is there", [...samples, ours], made, []],
  ["samples stay next to another list", [...samples, { id: 3, name: "Team" }], made, []],
  ["a list that only has a sample's name stays", [{ id: 4, name: "Default list" }], made, []],
])("starting listmonk: %s", async (_, lists, people, expected) => {
  const deleted: number[] = [];
  const stack = new Stack({ project: "none", port: 1, mailPort: 1, secrets: "" });
  stack.api = async (method: string, path: string) => {
    if (method === "DELETE") return void deleted.push(Number(path.replace("lists/", "")));
    if (method !== "GET") return ours;
    const results = path.startsWith("lists") ? lists : people.map((email) => ({ email }));
    return { results, total: results.length };
  };
  await stack.useList();
  expect(deleted).toEqual(expected);
});
