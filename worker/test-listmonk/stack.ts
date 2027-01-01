/* What the tests ask of the real listmonk: infra/local/stack.mjs, over HTTP. */
import { inject } from "vitest";

declare module "vitest" {
  interface ProvidedContext {
    controlUrl: string;
    controlToken: string;
  }
}

export const listmonkUrl = "http://127.0.0.1:9010";

async function ask<T>(method: string, ...args: unknown[]): Promise<T> {
  const response = await fetch(inject("controlUrl"), {
    method: "POST",
    headers: { Authorization: `Bearer ${inject("controlToken")}` },
    body: JSON.stringify({ method, args }),
  });
  if (!response.ok) throw new Error(`${method}: ${await response.text()}`);
  return (await response.json<{ result: T }>()).result;
}

interface Email {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string[]>;
  links: string[];
}

export const stack = {
  clear: () => ask<null>("clear"),
  clearEmails: () => ask<null>("clearEmails"),
  list: () => ask<string>("list"),
  useList: () => ask<null>("useList"),
  changeList: (changes: object) => ask<null>("changeList", changes),
  deleteList: () => ask<null>("deleteList"),
  changeSettings: (changes: object) => ask<null>("changeSettings", changes),
  changeSmtp: (changes: object) => ask<null>("changeSmtp", changes),
  subscriber: (email: string) =>
    ask<{ uuid: string; name: string; status: string } | null>("subscriber", email),
  emails: (to?: string) => ask<{ ID: string }[]>("emails", to),
  email: (id: string) => ask<Email>("email", id),
  mail: (what: "stop" | "start" | "pause" | "unpause") => ask<null>("mail", what),
  blockMail: (blocked: boolean) => ask<null>("blockMail", blocked),
};

/** The newest confirmation email to an address. */
export async function confirmation(to: string): Promise<Email> {
  const [newest] = await stack.emails(to);
  if (!newest) throw new Error(`no email to ${to}`);
  return stack.email(newest.ID);
}

const press = (link: string, fields: Record<string, string>) =>
  fetch(link, { method: "POST", body: new URLSearchParams(fields) });

/** Presses the button behind the link in the newest confirmation email. */
export async function confirm(to: string) {
  const link = (await confirmation(to)).links.find((one) => one.includes("/optin/"));
  if (!link) throw new Error("no confirm link");
  await press(link, { confirm: "true" });
}

/** Leaves the list as the Unsubscribe page does. */
export async function leave(to: string) {
  const link = (await confirmation(to)).links.find((one) => one.includes("manage=true"));
  if (!link) throw new Error("no unsubscribe link");
  await press(link, { manage: "true", name: "Test Neighbor" });
}
