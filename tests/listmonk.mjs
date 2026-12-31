/*
 * The tests' stand-in for listmonk, and what the signup Worker needs to reach it.
 * It sends no email: it keeps what it was asked, for the tests to read.
 */
import { createServer } from "node:http";

const port = 4333;

/** Build and run the signup Worker with these, and it uses the stand-in. */
export const signupEnv = {
  LISTMONK_URL: `http://localhost:${port}`,
  LISTMONK_LIST: "11111111-2222-4333-8444-555555555555",
  // For tests only. A real one is random: see docs/runbook.md.
  HASH_KEY: "0123456789abcdef".repeat(4),
};

/** GET this for everything the stand-in was asked to add. */
export const askedUrl = `${signupEnv.LISTMONK_URL}/asked`;

export function serveListmonk() {
  const asked = [];
  const server = createServer(async (request, response) => {
    const answer = (status, body) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.url === "/asked") return answer(200, asked);
    if (request.url === "/api/public/lists") {
      return answer(200, [{ uuid: signupEnv.LISTMONK_LIST, name: "Newsletter" }]);
    }
    if (request.method !== "POST" || request.url !== "/api/public/subscription") {
      return answer(404, {});
    }
    let body = "";
    for await (const chunk of request) body += chunk;
    const signup = JSON.parse(body);
    asked.push(signup);
    // An address that starts with "refused" gets the error listmonk really gives.
    if (signup.email.startsWith("refused")) return answer(400, { message: "Error" });
    answer(200, { data: { has_optin: true } });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => resolve(server));
  });
}
