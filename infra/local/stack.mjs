/*
 * Starts and controls listmonk, its database and Mailpit in Docker: compose.yml.
 * Used by cli.mjs for a copy to look at, and by tests/listmonk for copies that are
 * thrown away.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPages } from "../listmonk/build.mjs";

const composeFile = fileURLToPath(new URL("compose.yml", import.meta.url));
const settingsFile = new URL("../listmonk/settings.json", import.meta.url);

/** The one list. Its type and opt-in are what the signup Worker relies on. */
export const newsletter = {
  name: "Lewelling NDA newsletter",
  type: "public",
  optin: "double",
  status: "active",
  tags: [],
};

/** What a new listmonk holds, made up by its installer: lists by id, and people. */
const samples = {
  lists: { 1: "Default list", 2: "Opt-in list" },
  people: ["john@example.com", "anon@example.com"],
};

/**
 * Mailpit, the only mail server there is. Connections, tries and times are chosen
 * together: see "Sending" in infra/listmonk/settings.md.
 */
export const smtp = {
  enabled: true,
  host: "mail",
  port: 1025,
  auth_protocol: "none",
  username: "",
  hello_hostname: "",
  max_conns: 8,
  idle_timeout: "1s",
  wait_timeout: "1s",
  max_msg_retries: 9,
  msg_retry_delay: "10ms",
  tls_type: "none",
  tls_skip_verify: false,
  email_headers: [],
  from_addresses: [],
};

export class Stack {
  /** Set by up(), connect() and useList(). */
  list = "";
  listId = 0;
  #cookie = "";

  /** Passwords are made in `secrets`, a folder outside the repo, if it has none. */
  constructor({ project, port, mailPort, secrets }) {
    this.project = project;
    this.secrets = secrets;
    this.url = `http://127.0.0.1:${port}`;
    this.mailUrl = `http://127.0.0.1:${mailPort}`;
    this.env = {
      ...process.env,
      LISTMONK_PORT: String(port),
      MAIL_PORT: String(mailPort),
      SECRETS_DIR: secrets,
    };
  }

  /** Starts everything, applies the settings and makes sure the list is there. */
  async up() {
    this.#makeSecrets();
    await buildPages();
    await this.compose("up", "--detach", "--wait", "--quiet-pull");
    await this.#signIn();
    await this.changeSettings({
      ...JSON.parse(readFileSync(settingsFile, "utf8")),
      "app.root_url": this.url,
      smtp: [smtp],
    });
    await this.useList();
  }

  /** For a stack that is up already, started by another process. */
  async connect() {
    await this.#signIn();
    await this.useList();
  }

  /** Stops everything. With `erase`, its data goes too. */
  async down({ erase = false } = {}) {
    await this.compose("down", ...(erase ? ["--volumes"] : []));
  }

  /** Runs docker compose, and gives what it printed. */
  compose(...args) {
    const all = ["compose", "--file", composeFile, "--project-name", this.project, ...args];
    return new Promise((resolve, reject) => {
      const child = spawn("docker", all, { env: this.env });
      let printed = "";
      child.stdout.on("data", (part) => (printed += part));
      child.stderr.on("data", (part) => (printed += part));
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve(printed);
        else reject(new Error(`docker compose ${args.join(" ")} failed:\n${printed}`));
      });
    });
  }

  /** Asks listmonk's admin API, and gives the "data" of its answer. */
  async api(method, path, body) {
    const response = await fetch(`${this.url}/api/${path}`, {
      method,
      headers: { Cookie: this.#cookie, "Content-Type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    }
    return (await response.json()).data;
  }

  /** Changes these settings only, and waits until listmonk runs with them. */
  async changeSettings(changes) {
    const { smtp: servers, ...now } = await this.api("GET", "settings");
    // It shows passwords as dots. Left out, it keeps the ones it has.
    for (const server of servers) delete server.password;
    await this.api("PUT", "settings", { smtp: servers, ...now, ...changes });
    // It would restart itself in a moment, without saying when it is done.
    await this.restart();
  }

  /** Changes how listmonk sends, from the values above. */
  async changeSmtp(changes) {
    await this.changeSettings({ smtp: [{ ...smtp, ...changes }] });
  }

  async restart() {
    await this.compose("restart", "listmonk");
    await this.#ready();
  }

  /** Does "stop", "start", "pause" or "unpause" to the mail server. */
  async mail(what) {
    if (!["stop", "start", "pause", "unpause"].includes(what)) throw new Error(`mail: ${what}`);
    // Stopped at once: it has nothing to finish.
    await this.compose(what, ...(what === "stop" ? ["--timeout", "0"] : []), "mail");
    if (what === "start" || what === "unpause") await this.#ready();
  }

  /** Drops all that the mail server sends listmonk, as a broken network would. */
  async blockMail(blocked) {
    const found = await this.compose("exec", "-T", "mail", "getent", "hosts", "listmonk");
    const route = ["ip", "route", blocked ? "add" : "del", "blackhole", `${found.split(/\s/)[0]}/32`];
    await this.compose("exec", "-T", "--privileged", "mail", ...route);
  }

  /** Waits until everything answers again. */
  async #ready() {
    for (let tries = 20; ; tries--) {
      try {
        // Gives up at once on what has been called unhealthy, as after a pause.
        await this.compose("up", "--detach", "--wait");
        return;
      } catch (error) {
        if (tries === 0) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }

  /**
   * Makes sure our list is there, as it should be. A new one has a new UUID. No other
   * list is touched, but for listmonk's samples on a new install.
   */
  async useList() {
    const { results } = await this.api("GET", "lists?per_page=all");
    if (await this.#isNew(results)) {
      for (const { id } of results) await this.api("DELETE", `lists/${id}`);
    }
    let ours = results.find(({ name }) => name === newsletter.name);
    ours = ours
      ? await this.api("PUT", `lists/${ours.id}`, { ...ours, ...newsletter })
      : await this.api("POST", "lists", newsletter);
    this.list = ours.uuid;
    this.listId = ours.id;
  }

  /** Whether nobody has used this listmonk: it holds samples only, and no one else. */
  async #isNew(lists) {
    if (!lists.every(({ id, name }) => samples.lists[id] === name)) return false;
    const { results, total } = await this.api("GET", "subscribers?per_page=10");
    return total === results.length && results.every(({ email }) => samples.people.includes(email));
  }

  async changeList(changes) {
    await this.api("PUT", `lists/${this.listId}`, { ...newsletter, ...changes });
  }

  async deleteList() {
    await this.api("DELETE", `lists/${this.listId}`);
  }

  /** Forgets all subscribers, which on a new listmonk are two made-up ones. */
  async clear() {
    await this.api("POST", "subscribers/query/delete", { query: "", all: true });
    await this.clearEmails();
  }

  async clearEmails() {
    await fetch(`${this.mailUrl}/api/v1/messages`, { method: "DELETE" });
  }

  /** Someone's name, and how they stand with our list. Nothing if unknown. */
  async subscriber(email) {
    const query = new URLSearchParams({ query: `subscribers.email = '${email}'` });
    const { results } = await this.api("GET", `subscribers?${query}`);
    if (!results[0]) return null;
    const { uuid, name, lists } = results[0];
    return { uuid, name, status: lists[0]?.subscription_status ?? "none" };
  }

  /** The emails Mailpit caught for an address, or all of them, newest first. */
  async emails(address) {
    const { messages } = await (
      await fetch(`${this.mailUrl}/api/v1/messages?limit=500`)
    ).json();
    return messages.filter(({ To }) => !address || To.some((to) => to.Address === address));
  }

  /** One email as listmonk sent it: its texts, its headers and its links. */
  async email(id) {
    const get = async (path) => (await fetch(`${this.mailUrl}/api/v1/message/${path}`)).json();
    const [{ Subject, From, HTML, Text }, headers] = await Promise.all([
      get(id),
      get(`${id}/headers`),
    ]);
    const links = [...HTML.matchAll(/href="([^"]+)"/g)].map(([, link]) =>
      link.replaceAll("&amp;", "&"),
    );
    return { subject: Subject, from: From, html: HTML, text: Text, headers, links };
  }

  async #signIn() {
    const response = await fetch(`${this.url}/admin/login`, {
      method: "POST",
      body: new URLSearchParams({
        username: "admin",
        password: readFileSync(join(this.secrets, "admin-password"), "utf8"),
      }),
      redirect: "manual",
    });
    this.#cookie = response.headers.get("Set-Cookie")?.split(";")[0] ?? "";
    if (response.status !== 302 || !this.#cookie) {
      throw new Error(
        "listmonk refused the admin password. If the password folder was deleted, " +
          "or the password was changed, start again with: pnpm listmonk erase",
      );
    }
  }

  #makeSecrets() {
    // Only its owner can open the folder. The files are not limited further, because
    // the database reads its password as a user of its own.
    mkdirSync(this.secrets, { recursive: true, mode: 0o700 });
    for (const name of ["db-password", "admin-password"]) {
      const file = join(this.secrets, name);
      if (!existsSync(file)) writeFileSync(file, randomBytes(24).toString("hex"));
    }
  }
}
