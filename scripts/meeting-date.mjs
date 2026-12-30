/*
 * Asks a deployed site for its meeting date and says where the date came from,
 * in the log and in the job summary. It warns and never fails: the City's page
 * is not ours to control.
 *   node scripts/meeting-date.mjs <address>
 */
import { appendFileSync } from "node:fs";

async function meetingDate(address) {
  const get = async (path) => {
    const response = await fetch(new URL(path, address), { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`${new URL(path, address).pathname} answered ${response.status}`);
    return response;
  };
  // The address the page's own script asks for.
  const path = (await (await get("/")).text()).match(/fetch\("(\/_server-islands\/[^"]+)"/)?.[1];
  if (!path) throw new Error("the home page asks for no meeting date");
  const header = (await get(path)).headers.get("x-meeting-date");
  if (!header) throw new Error("the answer has no X-Meeting-Date header");
  return header;
}

let result;
try {
  result = `X-Meeting-Date: ${await meetingDate(process.argv[2])}`;
} catch (error) {
  result = `No X-Meeting-Date: ${error.cause?.message ?? error.message}`;
}
const fromCity = result === "X-Meeting-Date: city";

console.log(result);
// GitHub shows this line on the run and on the pull request.
if (!fromCity) {
  console.log(`::warning title=Meeting date is not from the City::${result.replaceAll("%", "%25")}`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const verdict = fromCity
    ? "The Worker read the date from the City's page."
    : "> [!WARNING]\n> The preview is **not** showing the City's date. The job does not fail for this.";
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Meeting date\n\n\`${result}\`\n\n${verdict}\n`);
}
