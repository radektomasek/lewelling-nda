/*
 * Does things to the stack for tests in Cloudflare's runtime, which has no Docker.
 *
 * Whoever can ask for anything here can run Docker, and so read this computer's files.
 * So it does only what the tests need, for those who know this run's token, and
 * nothing for a page in a browser: any website can send requests to this machine.
 */
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

const allowed = new Set([
  "list",
  "clear",
  "clearEmails",
  "useList",
  "changeList",
  "deleteList",
  "changeSettings",
  "changeSmtp",
  "subscriber",
  "emails",
  "email",
  "mail",
  "blockMail",
]);

export async function serveControl(stack) {
  const token = randomBytes(32).toString("hex");
  const server = createServer(async (request, response) => {
    const refuse = () => response.writeHead(403).end("refused");
    // Browsers add these themselves, and a page cannot leave them out.
    if (request.headers.origin !== undefined || request.headers["sec-fetch-site"] !== undefined) {
      return refuse();
    }
    if (request.headers.authorization !== `Bearer ${token}`) return refuse();
    let body = "";
    for await (const chunk of request) body += chunk;
    try {
      const { method, args } = JSON.parse(body);
      if (!allowed.has(method)) return refuse();
      const result = method === "list" ? stack.list : await stack[method](...args);
      response.end(JSON.stringify({ result: result ?? null }));
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { url: `http://127.0.0.1:${server.address().port}`, token, close: () => server.close() };
}
