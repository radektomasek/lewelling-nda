/*
 * The image for Fly.io, as it will run there but for the tunnel, which has no way out
 * here: a database made from nothing, the settings, who can reach listmonk, the
 * tunnel's rules, and a lost two-factor device. Needs Docker.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildPages } from "../../infra/listmonk/build.mjs";
import { admin, closed, forPeople, forTheWorker, news, noCampaign, open } from "./addresses";

const name = "lewelling-fly-test";
const [image, db, app] = [name, `${name}-db`, `${name}-app`];
const postgres = /^FROM (postgres:\S+)/m.exec(readFileSync("infra/fly/Dockerfile", "utf8"))?.[1] ?? "";
const settings = JSON.parse(readFileSync("infra/listmonk/settings.json", "utf8")) as object;
const live = JSON.parse(readFileSync("infra/fly/live.json", "utf8")) as object;

/** Runs docker, and gives what it printed on both outputs. */
function docker(...args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile("docker", args, { maxBuffer: 50_000_000 }, (error, stdout, stderr) =>
      resolve({ code: error ? Number(error.code) || 1 : 0, out: stdout + stderr }),
    );
  });
}
async function must(...args: string[]): Promise<string> {
  const { code, out } = await docker(...args);
  if (code !== 0) throw new Error(`docker ${args[0]} ${args[1]}: ${out}`);
  return out.trim();
}

// Made for this run. With what a URL writes as %2F, %40, %25 and %3A.
const password = `${randomBytes(12).toString("hex")}/@%:`;
const adminPassword = randomBytes(16).toString("hex");
const tunnelToken = Buffer.from(
  JSON.stringify({ a: "0".repeat(32), t: noCampaign, s: randomBytes(32).toString("base64") }),
).toString("base64");
const url = (database: string) =>
  `postgres://fly-user:${encodeURIComponent(password)}@${db}:5432/${database}?sslmode=ignored`;
const machine = (database: string) => ({
  DATABASE_URL: url(database),
  TUNNEL_TOKEN: tunnelToken,
  ACCESS_TEAM: "test-team",
  ACCESS_ADMIN_AUD: "a".repeat(64),
  ACCESS_SIGNUP_AUD: "b".repeat(64),
  LISTMONK_ADMIN_USER: "admin",
  LISTMONK_ADMIN_PASSWORD: adminPassword,
  // The test database has no certificate. fly.toml may not set this: see workflows.test.ts.
  DB_SSL_MODE: "disable",
  // Where nothing answers. Otherwise cloudflared, which cannot look up Cloudflare's
  // address here, stops after half a minute.
  TUNNEL_EDGE: "127.0.0.1:1",
  TUNNEL_RETRIES: "1000",
});
const flags = (env: Record<string, string>) =>
  Object.entries(env).flatMap(([key, value]) => ["--env", `${key}=${value}`]);

/** As much memory as the machine has: fly.toml. */
const size = ["--memory", "512m", "--memory-swap", "512m"];

/** Starts a machine that should stop by itself, and gives its exit code and log. */
const tryStart = (env: Record<string, string>) =>
  docker("run", "--rm", "--network", name, ...flags(env), image);
const sql = (query: string, database = "fly-db") =>
  must("exec", db, "psql", "-U", "fly-user", "-d", database, "-Atc", query);
const inside = (...command: string[]) => docker("exec", app, ...command);
const logs = async () => (await docker("logs", app)).out;

async function clean() {
  await docker("rm", "--force", "--volumes", app, db);
  await docker("network", "rm", name);
}
/** Waits until something is so. Unlike expect.poll(), it also works in beforeAll(). */
async function until(what: string, is: () => Promise<boolean>) {
  for (const begun = Date.now(); !(await is()); ) {
    if (Date.now() - begun > 50_000) throw new Error(`${what}: waited 50 seconds\n${await logs()}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
const running = () =>
  until("the start", async () => (await logs()).includes("listmonk and the tunnel are running"));

beforeAll(async () => {
  // Left over if an earlier run was killed.
  await clean();
  await buildPages();
  await Promise.all([
    must("build", "--tag", image, "--file", "infra/fly/Dockerfile", "infra"),
    must("network", "create", "--internal", name).then(() =>
      must("run", "--detach", "--name", db, "--network", name, ...flags({
        POSTGRES_USER: "fly-user", POSTGRES_DB: "fly-db", POSTGRES_PASSWORD: password,
      }), postgres),
    ),
  ]);
  // Over the network, because the server that sets up the database is not on it.
  await until("the database", async () => (await docker("exec", db, "pg_isready", "-h", "127.0.0.1")).code === 0);
  await must("run", "--detach", "--name", app, "--network", name, ...size, ...flags(machine("fly-db")), image);
  await running();
});
afterAll(clean);

test("our settings are in place, and the live ones", async () => {
  const stored = JSON.parse(await sql("SELECT jsonb_object_agg(key, value) FROM settings"));
  expect(stored).toMatchObject({ ...settings, ...live });
});

test("there is one public list with double opt-in, and the log names it for the Worker", async () => {
  const [uuid, ...rest] = (await sql("SELECT uuid, name, type, optin, status FROM lists")).split("|");
  expect(rest).toEqual(["Lewelling NDA newsletter", "public", "double", "active"]);
  expect(await logs()).toContain(`LISTMONK_LIST=${uuid}`);
});

test("listmonk answers inside the machine only, not even on the private network", async () => {
  expect((await inside("wget", "-q", "-O", "-", "http://127.0.0.1:9000/health")).out).toContain("true");
  const from = (port: number) =>
    docker("run", "--rm", "--network", name, "--entrypoint", "nc", postgres, "-z", "-w", "3", app, String(port));
  for (const port of [9000, 20241, 5432]) expect((await from(port)).code, String(port)).not.toBe(0);
  // Shows that the command works.
  const open = await docker("run", "--rm", "--network", name, "--entrypoint", "nc", postgres, "-z", "-w", "3", db, "5432");
  expect(open.code).toBe(0);
});

test("there is an admin already, so a visitor cannot become one", async () => {
  const { out } = await inside("wget", "-q", "-O", "-", "http://127.0.0.1:9000/admin/login");
  expect(out).toContain('name="password"');
  expect(out).not.toContain('name="password2"');
  expect(await sql("SELECT username, status, twofa_type FROM users")).toBe("admin|enabled|none");
});

test("the confirmation email's logo and the pages' styles are there", async () => {
  for (const [file, type] of [["email-logo.png", "image/png"], ["site.css", "text/css"]] as const) {
    const { out } = await inside("wget", "-S", "-O", "/dev/null", `http://127.0.0.1:9000/public/static/${file}`);
    expect(out).toContain(`Content-Type: ${type}`);
  }
});

test("a signup sends nothing and fails, as no mail server is set", async () => {
  const uuid = await sql("SELECT uuid FROM lists");
  const { code, out } = await inside(
    "wget", "-S", "-O", "-", "--header", "Content-Type: application/json",
    "--post-data", JSON.stringify({ email: "name@example.com", list_uuids: [uuid] }),
    "http://127.0.0.1:9000/api/public/subscription",
  );
  expect(code).not.toBe(0);
  expect(out).toMatch(/HTTP\/1\.1 (400|500)/);
});

test("one click unsubscribes, as an email app does it", async () => {
  const [list, person] = [await sql("SELECT id FROM lists"), await sql("SELECT id FROM subscribers WHERE email = 'john@example.com'")];
  await sql(`INSERT INTO subscriber_lists (subscriber_id, list_id, status) VALUES (${person}, ${list}, 'confirmed')`);
  await sql(`INSERT INTO campaign_lists (campaign_id, list_id, list_name) SELECT id, ${list}, 'x' FROM campaigns`);
  const [campaign, who] = [await sql("SELECT uuid FROM campaigns LIMIT 1"), await sql(`SELECT uuid FROM subscribers WHERE id = ${person}`)];
  const { out } = await inside(
    "wget", "-S", "-O", "/dev/null", "--post-data", "List-Unsubscribe=One-Click",
    `http://127.0.0.1:9000/subscription/${campaign}/${who}`,
  );
  expect(out).toContain("200 OK");
  expect(await sql(`SELECT status FROM subscriber_lists WHERE subscriber_id = ${person}`)).toBe("unsubscribed");
});

test("each program has only its own secrets, and neither runs as root", async () => {
  /** The names in a program's environment, which only its own user can read. */
  const names = (user: string, program: string) =>
    must("exec", "--user", user, app, "sh", "-c", `tr '\\0' '\\n' < /proc/$(pidof ${program})/environ | cut -d= -f1`);
  const listmonk = await names("listmonk", "listmonk");
  expect(listmonk).toContain("LISTMONK_db__password");
  expect(listmonk).not.toMatch(/TUNNEL_TOKEN|DATABASE_URL|ADMIN_PASSWORD|PGPASSWORD/);
  const tunnel = await names("tunnel", "cloudflared");
  expect(tunnel).toContain("TUNNEL_TOKEN");
  expect(tunnel).not.toMatch(/password|DATABASE_URL|ADMIN_PASSWORD|PGPASSWORD/);
  expect(await names("tunnel", "listmonk")).toMatch(/Permission denied$/);
});

test("no secret is in the log", async () => {
  const text = await logs();
  for (const secret of [password, encodeURIComponent(password), adminPassword, tunnelToken]) {
    expect(text.includes(secret)).toBe(false);
  }
});

test("the tunnel lets through what is open, and nothing else", async () => {
  const wanted: [string, number][] = [
    ...open.map((path): [string, number] => [news + path, path.startsWith("/sub") ? 0 : path.startsWith("/pub") ? 1 : 2]),
    ...closed.map((path): [string, number] => [news + path, 5]),
    ...forTheWorker.map((path): [string, number] => [admin + path, 3]),
    ...forPeople.map((path): [string, number] => [admin + path, 4]),
    ["https://lewellingmilwaukie.org/admin", 5],
    ["https://other.example/subscription/form", 5],
  ];
  // All in one go, in the order above.
  const { out } = await docker(
    "exec", app, "sh", "-c",
    'for url; do cloudflared tunnel --config /tmp/tunnel.yml ingress rule "$url" 2>&1 | grep "^Matched"; done',
    "sh", ...wanted.map(([address]) => address),
  );
  const matched = [...out.matchAll(/^Matched rule #(\d+)$/gm)].map(([, rule]) => Number(rule));
  expect(wanted.map(([address], i) => [address, matched[i]])).toEqual(wanted);
});

test("the admin's two rules want Cloudflare Access, each its own application", async () => {
  const { out } = await inside("cat", "/tmp/tunnel.yml");
  const rules = out.split("\n  - ").slice(1);
  expect(rules).toHaveLength(6);
  const wants = rules.map((rule) => [/required: true/.test(rule), /teamName: test-team/.test(rule), /audTag: \[(.)/.exec(rule)?.[1]]);
  const everyone = [false, false, undefined];
  expect(wants).toEqual([everyone, everyone, everyone, [true, true, "b"], [true, true, "a"], everyone]);
});

test("a lost two-factor device: it is turned off for that admin, and everybody is signed out", async () => {
  await sql("UPDATE users SET twofa_type = 'totp', twofa_key = 'LOST'");
  await sql("INSERT INTO sessions (id) VALUES ('on-the-lost-phone')");
  const wrong = await inside("twofa-off", "nobody");
  expect(wrong.code).not.toBe(0);
  expect(await sql("SELECT twofa_type FROM users")).toBe("totp");
  expect((await inside("twofa-off", "admin")).out).toContain("Two-factor is off for admin");
  expect(await sql("SELECT twofa_type, twofa_key IS NULL FROM users")).toBe("none|t");
  expect(await sql("SELECT count(*) FROM sessions")).toBe("0");
});

test("it does not start without what protects it", async () => {
  await sql("CREATE DATABASE empty");
  const all = machine("empty");
  const { LISTMONK_ADMIN_PASSWORD: _, ...noAdmin } = all;
  const results = await Promise.all([
    tryStart(noAdmin),
    tryStart({ ...all, LISTMONK_ADMIN_PASSWORD: "short" }),
    tryStart({ ...all, ACCESS_ADMIN_AUD: "" }),
    tryStart({ ...all, TUNNEL_TOKEN: "" }),
    // As on Fly.io, where it may never go without encryption.
    tryStart({ ...all, DB_SSL_MODE: "" }),
  ]);
  expect(results.map(({ code }) => code)).toEqual([1, 1, 1, 1, 1]);
  const said = ["ADMIN_PASSWORD is missing", "ADMIN_PASSWORD is missing", "ACCESS_ADMIN_AUD is missing", "TUNNEL_TOKEN is missing", "does not support SSL"];
  results.forEach(({ out }, i) => expect(out).toContain(said[i]));
  // None of them got as far as making listmonk's tables.
  expect(await sql("SELECT to_regclass('public.settings') IS NULL", "empty")).toBe("t");
});

// Last, because it stops and starts the machine.
test("started again without the admin's password, it keeps the people and lists", async () => {
  await sql("INSERT INTO lists (uuid, name, type) VALUES (gen_random_uuid(), 'Team', 'private')");
  await sql(`UPDATE settings SET value = 'false' WHERE key = 'app.send_optin_confirmation'`);
  const before = await sql("SELECT uuid, name FROM lists ORDER BY id");
  const begun = Date.now();
  await must("stop", "--time", "25", app);
  expect(Date.now() - begun).toBeLessThan(20_000);
  expect(await must("inspect", "--format", "{{.State.ExitCode}}", app)).toBe("0");
  await must("rm", app);
  const { LISTMONK_ADMIN_USER: _, LISTMONK_ADMIN_PASSWORD: __, ...env } = machine("fly-db");
  await must("run", "--detach", "--name", app, "--network", name, ...size, ...flags(env), image);
  await running();
  expect(await sql("SELECT uuid, name FROM lists ORDER BY id")).toBe(before);
  expect(await sql("SELECT count(*) FROM users")).toBe("1");
  expect(await sql("SELECT value FROM settings WHERE key = 'app.send_optin_confirmation'")).toBe("true");

  // If one of the two stops, so does the machine, and Fly.io starts it again.
  await inside("pkill", "cloudflared");
  await until("the stop", async () => (await must("inspect", "--format", "{{.State.Running}}", app)) === "false");
  expect(await must("inspect", "--format", "{{.State.ExitCode}}", app)).toBe("1");
});
