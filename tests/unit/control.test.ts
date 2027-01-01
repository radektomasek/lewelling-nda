import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { serveControl } from "../listmonk/control.mjs";

// What the tests against a real listmonk use to control it. It can reach Docker, so
// nobody else may: not a website open in a browser, nor another program.
const stack = {
  list: "the-list",
  compose: vi.fn(async () => "ran"),
  api: vi.fn(async () => "ran"),
  subscriber: vi.fn(async (email: string) => ({ email })),
};
let control: Awaited<ReturnType<typeof serveControl>>;
beforeEach(async () => {
  vi.clearAllMocks();
  control = await serveControl(stack);
});
afterEach(() => control.close());

const ask = (method: string, args: unknown[] = [], headers: Record<string, string> = {}) =>
  fetch(control.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${control.token}`, ...headers },
    body: JSON.stringify({ method, args }),
  });

test("the tests get what they ask for", async () => {
  expect(await (await ask("subscriber", ["a@example.com"])).json()).toEqual({
    result: { email: "a@example.com" },
  });
  expect(await (await ask("list")).json()).toEqual({ result: "the-list" });
});

test("only what the tests need can be asked for", async () => {
  for (const method of ["compose", "api", "up", "down", "constructor", "toString", "__proto__"]) {
    expect.soft((await ask(method, ["version"])).status, method).toBe(403);
  }
  expect(stack.compose).not.toHaveBeenCalled();
  expect(stack.api).not.toHaveBeenCalled();
});

test("without this run's token nothing is done", async () => {
  const other = await serveControl(stack);
  other.close();
  for (const Authorization of ["", "Bearer ", "Bearer undefined", `Bearer ${other.token}`]) {
    expect.soft((await ask("subscriber", ["a@example.com"], { Authorization })).status).toBe(403);
  }
  expect(stack.subscriber).not.toHaveBeenCalled();
  expect(control.token).toMatch(/^[0-9a-f]{64}$/);
  expect(other.token).not.toBe(control.token);
});

const fromPages: Record<string, string>[] = [
  { Origin: "https://other-site.example" },
  { Origin: "null" },
  { "Sec-Fetch-Site": "cross-site" },
  { "Sec-Fetch-Site": "same-origin" },
];
test.each(fromPages)("a page in a browser is refused, even with the token: %o", async (headers) => {
  const response = await ask("subscriber", ["a@example.com"], headers);
  expect(response.status).toBe(403);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  expect(stack.subscriber).not.toHaveBeenCalled();
});

test("only this machine can reach it", () => {
  expect(new URL(control.url).hostname).toBe("127.0.0.1");
});
