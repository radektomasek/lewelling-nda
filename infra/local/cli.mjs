/*
 * A listmonk to look at, on this machine: docs/runbook.md, "listmonk on your machine".
 *   pnpm listmonk up       start it, and apply infra/listmonk/
 *   pnpm listmonk down     stop it; its data stays
 *   pnpm listmonk erase    stop it and delete its data
 */
import { homedir } from "node:os";
import { join } from "node:path";
import { Stack } from "./stack.mjs";

const secrets = join(homedir(), ".config", "lewelling-local");
const stack = new Stack({
  project: "lewelling-listmonk",
  port: 9000,
  mailPort: 8025,
  secrets,
});

switch (process.argv[2]) {
  case "up":
    await stack.up();
    console.log(`listmonk  ${stack.url}/admin   user "admin", password in ${secrets}/admin-password
emails    ${stack.mailUrl}
list      ${stack.list}`);
    break;
  case "down":
    await stack.down();
    break;
  case "erase":
    await stack.down({ erase: true });
    break;
  default:
    console.error("Use: pnpm listmonk up | down | erase");
    process.exit(1);
}
