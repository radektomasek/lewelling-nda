import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  calculatedDay,
  cityPage,
  longDay,
  nextMeeting,
  pacificDay,
  readCityDay,
  timeout,
} from "../../src/lib/meeting";

const saved = readFileSync("tests/fixtures/city-page.html", "utf8");

/** The saved page, announcing something else. */
const announcing = (date: string) => saved.replace("Wednesday, January 13, 2027", date);

/** Noon in Milwaukie. */
const noon = (day: string) => new Date(`${day}T12:00:00-08:00`);

const cityAnswers = (body: string, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(body, { status }));

let logged: ReturnType<typeof vi.fn<typeof console.warn>>;
beforeEach(() => {
  logged = vi.fn<typeof console.warn>();
  vi.spyOn(console, "warn").mockImplementation(logged);
});
afterEach(() => vi.restoreAllMocks());

describe("M1: the cases in spec section 5", () => {
  for (const [today, page, shown] of [
    ["2026-12-28", saved, "Wednesday, January 13"],
    ["2027-01-05", announcing("Wednesday, December 9, 2026"), "Wednesday, January 13"],
    ["2027-01-14", announcing("to be announced"), "Wednesday, February 10"],
    ["2027-06-10", announcing("to be announced"), "Wednesday, September 8"],
  ] as const) {
    test(`on ${today}: ${shown}`, async () => {
      const { day } = await nextMeeting({ now: noon(today), fetch: cityAnswers(page) });
      expect(longDay(day)).toBe(shown);
    });
  }
});

describe("M1: which City date is trusted", () => {
  const read = (date: string, today = "2026-12-29") => readCityDay(announcing(date), today);

  test("the meeting day itself", () => {
    expect(read("Wednesday, January 13, 2027", "2027-01-13")).toEqual({ day: "2027-01-13" });
  });

  test("not the day after", () => {
    expect(read("Wednesday, January 13, 2027", "2027-01-14")).toEqual({
      problem: "2027-01-13 is past",
    });
  });

  test("90 days away, but not 91", () => {
    // March 29 is 90 days after December 29, and 91 after December 28.
    expect(read("Monday, March 29, 2027")).toEqual({ day: "2027-03-29" });
    expect(read("Tuesday, March 30, 2027")).toHaveProperty("problem");
    expect(read("Monday, March 29, 2027", "2026-12-28")).toHaveProperty("problem");
  });

  test("the weekday must match the date", () => {
    expect(read("Tuesday, January 13, 2027")).toEqual({ problem: "2027-01-13 is not a Tuesday" });
  });

  test("a date that does not exist", () => {
    expect(read("Tuesday, February 30, 2027")).toEqual({ problem: "February 30 does not exist" });
  });

  test("other punctuation and markup", () => {
    for (const date of [
      "Wednesday,&nbsp;January 13, 2027",
      "<strong>Wednesday</strong>, <em>January 13</em>, 2027",
      "\n  Wednesday, January 13,\n  2027",
    ]) {
      expect(read(date), date).toEqual({ day: "2027-01-13" });
    }
  });

  test("not an old date left in a comment", () => {
    const page = `<!-- Next meeting is Wednesday, December 9, 2026 -->${saved}`;
    expect(readCityDay(page, "2026-12-01")).toEqual({ day: "2027-01-13" });
  });

  for (const hidden of [
    "<p hidden>#</p>",
    '<P class="x" HIDDEN="">#</P>',
    '<div style="color: red; display: none"><div>x</div>#</div>',
    "<template>#</template>",
  ]) {
    test(`not a date nobody sees: ${hidden}`, () => {
      const old = hidden.replace("#", "Next meeting is Wednesday, January 6, 2027");
      expect(readCityDay(old + saved, "2026-12-29")).toEqual({ day: "2027-01-13" });
    });
  }

  test("a date is not lost to what only looks hidden", () => {
    for (const before of [
      '<input type="hidden">',
      "<input hidden>",
      '<p class="not hidden">',
      '<i aria-hidden="true"></i>',
      "1 < 2 ",
    ]) {
      expect(readCityDay(before + saved, "2026-12-29"), before).toEqual({ day: "2027-01-13" });
    }
  });

  test("a year has four digits", () => {
    expect(read("Wednesday, January 13, 20271")).toEqual({ problem: "no date found on the page" });
  });

  // Each took from 2 seconds to over 6 when an unclosed tag was searched for its
  // end again and again. Now they take a few milliseconds.
  for (const open of ["<!--", "<script ", "<a ", "<", "<p hidden>"]) {
    test(`80 KB of unclosed ${open} is read quickly`, () => {
      const page = saved + open.repeat(80_000 / open.length);
      const start = performance.now();
      expect(readCityDay(page, "2026-12-29")).toEqual({ day: "2027-01-13" });
      expect(performance.now() - start).toBeLessThan(250);
    });
  }
});

describe("M1: days in Milwaukie", () => {
  test("just before and after midnight Pacific", () => {
    expect(pacificDay(new Date("2027-01-14T07:59:59Z"))).toBe("2027-01-13");
    expect(pacificDay(new Date("2027-01-14T08:00:00Z"))).toBe("2027-01-14");
    // In summer the clocks are an hour ahead.
    expect(pacificDay(new Date("2027-09-09T06:59:59Z"))).toBe("2027-09-08");
    expect(pacificDay(new Date("2027-09-09T07:00:00Z"))).toBe("2027-09-09");
  });

  test("the meeting stays until that midnight", async () => {
    const at = async (time: string) =>
      (await nextMeeting({ now: new Date(time), fetch: cityAnswers(saved) })).day;
    expect(await at("2027-01-14T07:59:59Z")).toBe("2027-01-13");
    expect(await at("2027-01-14T08:00:00Z")).toBe("2027-02-10");
  });

  test("the worked-out date: today, December into January, and summer", () => {
    expect(calculatedDay("2027-01-13")).toBe("2027-01-13");
    expect(calculatedDay("2026-12-10")).toBe("2027-01-13");
    expect(calculatedDay("2027-07-01")).toBe("2027-09-08");
    expect(calculatedDay("2027-08-31")).toBe("2027-09-08");
  });
});

describe("M1: asking the City", () => {
  const now = noon("2026-12-29");

  test("once, with the site's User-Agent, no cache and a 3 second limit", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    const city = cityAnswers(saved);
    expect(await nextMeeting({ now, fetch: city })).toEqual({ day: "2027-01-13" });
    expect(city).toHaveBeenCalledExactlyOnceWith(cityPage, {
      headers: { "User-Agent": "lewellingmilwaukie.org meeting date check" },
      cache: "no-store",
      signal: expect.any(AbortSignal),
    });
    expect(limit).toHaveBeenCalledExactlyOnceWith(3000);
    expect(timeout).toBe(3000);
    expect(logged).not.toHaveBeenCalled();
  });

  test("reads only the start of a page that is far too long", async () => {
    const chunk = new TextEncoder().encode(" ".repeat(100_000));
    let sent = 0;
    const stopped = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(stream) {
        if (sent++ < 30) return stream.enqueue(chunk);
        stream.enqueue(new TextEncoder().encode(saved));
        stream.close();
      },
      cancel: stopped,
    });
    const city = vi.fn<typeof fetch>(async () => new Response(body));
    expect((await nextMeeting({ now, fetch: city })).problem).toBe("no date found on the page");
    expect(stopped).toHaveBeenCalledOnce();
    expect(sent).toBeLessThan(10);
  });

  for (const [trouble, city, why] of [
    ["an error page", cityAnswers(saved, 500), "the City answered 500"],
    ["a refusal", cityAnswers("", 403), "the City answered 403"],
    ["a failed request", vi.fn<typeof fetch>().mockRejectedValue(new Error("no route")), "no route"],
    [
      "no answer in time",
      vi.fn<typeof fetch>(
        (_, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      ),
      "timeout",
    ],
  ] as const) {
    test(`${trouble}: the worked-out date, logged, with no retry`, async () => {
      const meeting = await nextMeeting({ now, fetch: city, wait: 20 });
      expect(meeting.day).toBe("2027-01-13");
      expect(meeting.problem).toContain(why);
      expect(city).toHaveBeenCalledTimes(1);
      expect(logged).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(why));
    });
  }
});

/**
 * An email address, a phone number, or a Zoom link, meeting ID or passcode. The last
 * two by name alone, so the saved page may not even mention them.
 */
const contactDetails = 
  /mailto:|@[\w-]+\.\w|\d{3}\)?[-.\s]*\d{3,4}[-.\s]*\d{4}|zoom\.us|passcode|meeting id/i;

test("the saved City page holds no contact details", () => {
  expect(saved).not.toMatch(contactDetails);
});

test("contact details are recognized however they are written", () => {
  for (const detail of [
    "someone@example.com",
    "503-555-0100",
    "(503) 555-0100",
    "(503)555-0100",
    "503.555.0100",
    "5035550100",
    "https://example.zoom.us/j/1",
    "Meeting ID: 812 3456 7890",
    "812 345 6789",
    "81234567890",
    "Meeting ID 5",
    "Passcode: 123456",
    "Passcode 123456",
    "passcode abcdef",
  ]) {
    expect.soft(detail).toMatch(contactDetails);
  }
});
