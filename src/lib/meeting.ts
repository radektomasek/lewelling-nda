/*
 * The date of the next meeting: the City's, or else the usual one worked out.
 * Days are written "2027-01-13" and are days in Milwaukie (Pacific time).
 */

export const cityPage =
  "https://www.milwaukieoregon.gov/government/neighborhood_district_association/lewelling.php";

/** The City answers 403 to a request with none, and a Worker sends none by default. */
export const userAgent = "lewellingmilwaukie.org meeting date check";

export const timeout = 3000;

/** In bytes. The City's page is about 113,000; the rest of a longer one is not read. */
const longest = 500_000;

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
/** July and August. */
const summer = [7, 8];

const day = (year: number, month: number, date: number) =>
  new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10);

const asTime = (iso: string) => new Date(`${iso}T00:00:00Z`);

export function pacificDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The next second Wednesday on or after today, outside July and August. */
export function calculatedDay(today: string): string {
  const year = Number(today.slice(0, 4));
  for (let month = Number(today.slice(5, 7)); ; month++) {
    const first = asTime(day(year, month, 1));
    // Counted past December, so that the year turns over by itself.
    if (summer.includes(first.getUTCMonth() + 1)) continue;
    const second = day(year, month, 1 + ((3 - first.getUTCDay() + 7) % 7) + 7);
    if (second >= today) return second;
  }
}

/**
 * A comment, a script, style or template, a tag, or text. Something left open runs
 * to the end of the page, so no part is searched twice however broken the page is.
 */
const parts =
  /<!--[\s\S]*?(?:-->|$)|<(script|style|template)\b[\s\S]*?(?:<\/\1\s*>|$)|<(\/?)([a-z][^\s/>]*)([^>]*)(?:>|$)|[^<]+|</gi;

/** Tags with no end tag, so nothing is inside them to hide. */
const empty = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;

/** By its own attributes only; the page's style sheets are not read. */
const isHidden = (attributes: string) =>
  /display\s*:\s*none/i.test(attributes) ||
  /\shidden(?![^\s=/])/i.test(attributes.replace(/"[^"]*"|'[^']*'/g, '"" '));

/** The words of a page, without its tags and whatever it does not show. */
function words(html: string): string {
  let text = "";
  // The hidden element being skipped, and how many of its kind are open.
  let hidden = "";
  let open = 0;
  for (const [part, , slash, name = "", attributes = ""] of html.matchAll(parts)) {
    const tag = name.toLowerCase();
    if (hidden) {
      if (tag === hidden) open += slash ? -1 : 1;
      if (open === 0) hidden = "";
    } else if (tag && !slash && !empty.test(tag) && isHidden(attributes)) {
      hidden = tag;
      open = 1;
    } else {
      text += part.startsWith("<") && part !== "<" ? " " : part;
    }
  }
  return text.replace(/&nbsp;|&#160;|&#xa0;/gi, " ").replace(/\s+/g, " ");
}

const announced = new RegExp(
  `Next meeting is ?:? ?(${weekdays.join("|")}) ?,? ?(${months.join("|")}) (\\d{1,2}) ?, ?(\\d{4})(?!\\d)`,
  "i",
);

/** The City page's date if it can be trusted, and otherwise why not. */
export function readCityDay(
  html: string,
  today: string,
): { day: string } | { problem: string } {
  const found = announced.exec(words(html));
  if (!found) return { problem: "no date found on the page" };
  const [, weekday = "", monthName = "", date = "", year = ""] = found;
  const month = months.findIndex((name) => name.toLowerCase() === monthName.toLowerCase()) + 1;
  const read = day(Number(year), month, Number(date));
  // February 30 would otherwise turn into a day in March.
  if (Number(read.slice(8)) !== Number(date)) return { problem: `${monthName} ${date} does not exist` };
  if (weekdays[asTime(read).getUTCDay()]?.toLowerCase() !== weekday.toLowerCase()) {
    return { problem: `${read} is not a ${weekday}` };
  }
  const ahead = (asTime(read).getTime() - asTime(today).getTime()) / 86_400_000;
  if (ahead < 0) return { problem: `${read} is past` };
  if (ahead > 90) return { problem: `${read} is more than 90 days away` };
  return { day: read };
}

/** The text of an answer, up to the longest we read. */
async function start(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (let left = longest; reader && left > 0; ) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value.subarray(0, left), { stream: true });
    left -= value.length;
  }
  // Not waited for: the City has nothing more to tell.
  reader?.cancel().catch(() => {});
  return text;
}

interface Options {
  now?: Date;
  url?: string;
  wait?: number;
  fetch?: typeof globalThis.fetch;
}

export interface Meeting {
  day: string;
  /** Why the City's date is not the one shown. Left out when it is. */
  problem?: string;
}

/** Asks the City once, with no cache and no retries. Never fails. */
export async function nextMeeting({
  now = new Date(),
  url = cityPage,
  wait = timeout,
  fetch = globalThis.fetch,
}: Options = {}): Promise<Meeting> {
  const today = pacificDay(now);
  let problem: string;
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": userAgent },
      cache: "no-store",
      // Covers the whole page as well as the first answer.
      signal: AbortSignal.timeout(wait),
    });
    if (response.ok) {
      const read = readCityDay(await start(response), today);
      if ("day" in read) return { day: read.day };
      problem = read.problem;
    } else {
      problem = `the City answered ${response.status}`;
    }
  } catch (error) {
    problem = String(error);
  }
  console.warn(`Meeting date calculated: ${problem}`);
  return { day: calculatedDay(today), problem };
}

/** "Wednesday, January 13" */
export function longDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(asTime(iso));
}
