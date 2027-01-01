# Plan: lewellingmilwaukie.org, phase 1

Status: **approved** · Date: 2026-12-28 · Sources: `intent.md`, `spec.md`, `docs/design/`

The work is split into 13 small steps, numbered P1 to P13. Each is one branch and one pull request, and ends with a report against its criterion IDs. P1 to P4 build the static site and need no accounts. Nothing costs money before P10.

| Step | Result | Criteria |
| --- | --- | --- |
| P1 | Project, styles, fonts, CI | A4 (fonts) |
| P2 | Header, menu, footer, 404 | A2 (menu) |
| P3 | Landing page | A1 (home) |
| P4 | Legal pages and quality checks | A1, A2, A3, A4, L1 |
| P5 | Preview on Cloudflare | O2 (site) |
| P6 | Next meeting date | M1 |
| P7 | Signup form in the browser | F4, A2 (form) |
| P8 | Signup Worker | A5, F2, F3, F4, F5 |
| P9 | listmonk on a local machine | F1, F2, F5 |
| P10 | listmonk and Postgres on Fly.io | S1 |
| P11 | Real email | E1, E2 |
| P12 | Backups, cleanup, alerts, runbook | O1, O2 |
| P13 | Analytics and launch | All, on the live site |

## 1. Decisions

### Accepted spec changes

These are now in `spec.md`. C3 was dropped: the meeting date no longer raises alerts.

| # | Change | Step |
| --- | --- | --- |
| C1 | Focus ring is forest green on light and gold backgrounds, gold only on dark green. Input borders slightly darker. | P1 |
| C2 | Meeting fallback is "Second Wednesday of every month, except July and August · 6:30–8:00 PM", with the City link below. | P3 |
| C4 | The saved City page also loses its Zoom link and passcode. | P6 |
| C5 | The success message adds "Already subscribed? You won't get another email." | P7 |
| C6 | The form sends seconds elapsed, not a clock time. A missing value is accepted. | P8 |
| C7 | 20 attempts per IP address in 10 minutes. | P8 |
| C8 | With JavaScript off, the answer is always a `303` to `/check-inbox` or `/signup-problem`. | P8 |
| C9 | Plain text is required for newsletters only. | P9 |
| C10 | "Every newsletter has a one-click unsubscribe." | P7 |
| C11 | listmonk's "never email me again" option is off. | P9 |
| C12 | Cleanup runs nightly. | P12 |
| C13 | Email addresses are printable ASCII only. For the one-per-address limit, `+tags` are ignored at Gmail, Outlook, Hotmail, Live and iCloud, dots are ignored at Gmail, and googlemail.com counts as gmail.com. | P8 |
| C14 | IPv6 addresses are rate limited by /64. | P8 |
| C15 | Every signup answer takes at least 3 seconds from when the whole request has arrived, for which it has 5 seconds, and every signup that passes the checks counts toward the cap. | P8 |
| C16 | The Worker checks that the newsletter list exists before each signup, unless the cap is reached. | P8 |
| C17 | A signup with an unclear result stays counted, but its address is forgotten, so a retry is treated as new. | P8 |

### Approved numbers and wording

- **Sending in any 24 hours:** 50 confirmations, 140 newsletters, and 10 left for replies and tests. That adds up to SMTP2GO's 200. The newsletter limit was 180 before.
- **Daily alert** to the shared email at 40 signups, and again at 50. Known and repeated addresses count too.
- **Monthly alert** at 800 emails. SMTP2GO counts everything it sends and emails the account at 80% of the 1,000 allowance. It uses its own monthly cycle, which is also what the limit follows, so this can differ from the calendar month.
- **At the cap** visitors see: "We've had a lot of signups today. Please try again tomorrow."
- **Repeat signups:** one confirmation email per address in 24 hours, except for a retry after an unclear result.

### Open questions

- **Q2, before the first pull request:** `gh` is not signed in on this machine. Please run `gh auth login`, or open the pull requests yourself.
- **Q6, before P11:** how many subscribers do you expect? At 140 a day, a newsletter to 300 people takes three days.
- **Q7, before P11:** has the City confirmed 10501 SE Main St. as the address for the footer and emails?
- **Q8, before launch:** are officer elections in May?

Closed: **Q1**, the domain is registered with Cloudflare and you own the account. **Q3**, analytics is Plausible, so running costs are about $18 a month: $8.56 for Fly.io and $9 for Plausible. Fly.io is a 512 MB machine in San José $4.41, the database $4.00 and a 1 GB volume $0.15, for 30 days, checked on 2027-01-01. **Q4**, the $4 Postgres plan is fine, and our own backups (P12) must work before launch. **Q5**, only the maintainer gets an admin login for now; P13 adds a second admin.

### Gaps in the design, and what I will do

- **No design** for the 404 page, `/signup-problem`, the confirmation email, listmonk's pages, the home-screen icon or the link preview. I will build them from existing parts and show them in the pull request.
- **Legal page navigation.** The design has none on desktop, and Home, Privacy and Terms in the phone menu. The spec does not say. I will follow the design.
- **Phone menu** has a fourth link, "Subscribe to the newsletter", which the spec omits. I will keep it.
- **Design files do not open fully** because `support.js` is not in the repo. A small test script will fill in their placeholders to make reference images.
- **Eyebrow text** is 0.8125rem in the design system but 0.75rem on every screen. I will follow the screens.
- **Copyright year** will be the year of the build, not a fixed 2026.

## 2. Technical choices

- **CSS:** follow the CSS rules in `spec.md` section 6.
- **Exact versions**, with no ranges, a committed lockfile and a CI install that fails if they differ: `astro` 7.5.4, `@astrojs/cloudflare` 15.0.1, `cf` 1.4.0, `@astrojs/svelte` 9.1.7, `svelte` 5.63.0, `typescript` 6.0.3, `vitest` 5.1.2, `@playwright/test` 1.66.1, `@axe-core/playwright` 4.14.1, `@lhci/cli` 0.18.0. These are today's latest, except TypeScript: Astro's Svelte integration does not accept 7 yet. Node, pnpm, Docker images and GitHub Actions are pinned too.
- **Hosting:** Cloudflare Workers. Astro's adapter no longer supports Pages, and now uses the `cf` tool and `cloudflare.config.ts` instead of Wrangler.
- **Two Workers:** the site passes `/api/*` to the signup Worker over a private binding. The signup Worker has no public address, and previews work like production.
- **Signup limits:** a small Durable Object holds the rate limit, the daily cap and the repeat check. Cloudflare's built-in limiter allows only 10 or 60 second windows.
- **listmonk 6.2.0**, the latest stable version (7.0 is in beta). It has two-factor login.
- **Private listmonk:** it runs on Fly.io without a public address and is reached through a Cloudflare Tunnel, with Cloudflare Access in front.

## 3. Steps

### P1. Project, styles, fonts, CI

- **Files:** `package.json`, `astro.config.mjs`, `tsconfig.json`, `src/styles/{reset,base,layout,utilities,tokens}.css`, `src/styles/components/`, `src/assets/fonts/`, `src/layouts/Base.astro`, a bare `src/pages/index.astro`, `.github/workflows/ci.yml`, test configs
- **Do:**
  1. Set up Astro, Svelte and TypeScript in strict mode, with the exact versions in section 2.
  2. Declare the layers once. Turn the design palette into `--clr-*` and meaning variables.
  3. Add Montserrat (600, 700) and Open Sans (400, 600, 700) as woff2, with licences.
  4. Run type check, tests and build on every pull request, with no secrets.
- **Tests:** fonts load only from our own address; the style check enforces the CSS rules in `spec.md` section 6.
- **Covers:** A4 (fonts)

### P2. Header, menu, footer, 404

- **Files:** `src/components/{TopBar,Header,Logo,Footer,Breadcrumb}.astro`, `src/components/MobileMenu.svelte`, `src/pages/404.astro`, `src/styles/components/` (one file per component)
- **Do:**
  1. Build the top bar, header and footer, with the spec's address and the "Not an official City" line.
  2. Build the phone menu below 760px. Escape closes it and returns focus to the button.
  3. With JavaScript off, show the links instead of a dead button.
- **Tests:** open, close and follow links by keyboard; links visible without JavaScript; footer text matches the spec.
- **Covers:** A2 (menu)

### P3. Landing page

- **Files:** `src/pages/index.astro`, `src/components/{Hero,IssueCards,NextMeeting,About,Skyline}.astro`, `src/styles/components/`, `src/assets/art/*.svg`, `tests/design/`, `tests/visual/`
- **Do:**
  1. Build all sections with the design's text. The form is markup only and the meeting shows its fallback.
  2. Add both skylines, wide and phone, as SVG.
  3. Make reference images from the design files at 390px and 1280px.
- **Tests:** screenshots at both widths. You compare the first set with the design; after that they catch unwanted changes. They are made in CI so fonts render the same each time.
- **Covers:** A1 (home)

### P4. Legal pages and quality checks

- **Files:** `src/pages/{privacy,terms}.astro`, `src/content.config.ts`, `src/layouts/Legal.astro`, `src/styles/`, `public/` icons and link preview, `lighthouserc.json`, `tests/{a11y,privacy,placeholders}.spec.ts`
- **Do:**
  1. Render `privacy.md` and `terms.md` without changing their text, with effective date and breadcrumbs.
  2. Add page titles, descriptions, icons and link preview.
  3. Turn on accessibility, Lighthouse, cookie and placeholder checks for every page.
- **Tests:** axe on all pages at both widths; Lighthouse 95 or higher on mobile; no cookies; no `[...]` or "Draft for review" in the build. Breadcrumbs and the legal header (no desktop links; Home, Privacy and Terms in the phone menu) need their own tests.
- **Covers:** A1, A2, A3, A4, L1 for the static pages. **The static site is complete here.**

### P5. Preview on Cloudflare

- **Files:** `cloudflare.config.ts`, `.github/workflows/preview.yml`, security headers, `docs/runbook.md` (started)
- **Do:**
  1. Deploy to a preview address that search engines ignore. No DNS change.
  2. Check early that Cloudflare can fetch the City page. A normal request from my machine works.
  3. Release a bad version, roll it back and write down the steps.
  4. Make page addresses, canonical tags and links agree on the trailing slash. Today links and canonical tags have none (`/privacy`), so serve pages that way, with no redirect to `/privacy/`.
- **Tests:** the P4 checks against the preview address.
- **Covers:** O2 (site)
- **Ask first:** Cloudflare access and the first deploy

### P6. Next meeting date

- **Files:** `src/lib/meeting.ts`, `src/components/MeetingDate.astro` (server island), `src/styles/components/`, `tests/fixtures/city-page.html`, `tests/unit/meeting.test.ts`
- **Do:**
  1. Write the parser. The City page puts the date inside a `<strong>` tag, so it reads text, not HTML.
  2. Fetch the page once per page open, with a 3 second limit, no cache and no retries. Tell browsers not to store the result.
     - Send `User-Agent: lewellingmilwaukie.org meeting date check`, which honestly names the site. The City answers 403 to a request without a `User-Agent`, and a Worker sends none by default (found in P5). P5 got a 200 from a Worker with a different one, `meeting-date-check/1.0`. This one has not been tried from a Worker yet, so test it on the preview before relying on it.
  3. If the City date is not usable, calculate the next second Wednesday, skipping July and August. Log why.
  4. Keep the City link under the date in every case.
- **Tests:** the four cases in spec section 5, plus: meeting day itself; just before and after midnight Pacific; exactly 90 and 91 days away; wrong weekday; timeout; City page error; December into January; one request per page open; the request carries that `User-Agent`; on the preview, the City answers 200 to it; fallback text with JavaScript off.
- **Covers:** M1
- **Status:** the Worker-to-City check is **pending** until the preview workflow runs with this step. Its "Report the meeting date" step prints `X-Meeting-Date`: `city` means a Worker got a 200 and a usable date. Anything else is a warning with the reason and does not fail the job. M1's other tests run locally and in CI.

### P7. Signup form in the browser

- **Files:** `src/components/SignupForm.svelte`, `src/styles/components/`, `src/lib/validation.ts`, `src/pages/{check-inbox,signup-problem}.astro`, unit and browser tests
- **Do:**
  1. Write the shared validation rules.
  2. Build all eight states with the spec's exact wording, against a fake API.
  3. Announce errors, move focus to the first problem and keep what was typed.
- **Tests:** one per state; length limits and trimming; axe in each state; keyboard only; the Errors and Success screenshots.
- **Covers:** F4 (browser), A1 (form states), A2 (form)

### P8. Signup Worker

- **Files:** `worker/src/{index,keys,listmonk,limits,alert}.ts`, `worker/cloudflare.config.ts`, `worker/test/`, `src/pages/api/[...path].ts`
- **Do:**
  1. Accept JSON and plain form posts. Refuse requests from other websites.
  2. Add the honeypot, timing check and rate limit. IP addresses expire after 10 minutes and are never logged. IPv6 is counted by /64.
  3. Add the daily cap of 50 and the 24 hour repeat check, with only a keyed hash of the address stored. The cap is a setting, not fixed in code.
     - Before asking listmonk to add an address, reserve one of the 50 places and the address in a single step, so signups arriving together cannot pass the cap.
     - Release the reservation only if listmonk clearly failed. Keep it when an email was sent, when none was needed, and when the result is unknown or was never recorded. In those last two cases, forget the address.
     - A repeat takes a place of its own, so that the cap does not show which addresses are known. A second request for the same address waits for the first one's result.
  4. For every signup that passes the checks, first check the cap, then ask listmonk for its public lists. If ours is missing or the check fails, answer `502` and count nothing.
  5. Call listmonk (a fake one here), with a 10 second limit for both requests. Treat every listmonk error as `502`: it answers `400` for some failed sends too. Use its `has_optin` answer only to know whether an email was sent, and never pass it on, since it would reveal who is subscribed.
  6. Give every answer the same minimum time, 3 seconds for now, as a setting. Count it from when the whole body has arrived, and answer `408` if that takes over 5 seconds.
  7. Accept no signup unless `HASH_KEY` is at least 32 bytes in hex.
  8. Write the alert against a fake sender. P11 connects it.
- **Tests:** every response code; new and known addresses give identical responses, below and at the cap; each protection sends nothing to listmonk; the same address five times, with different capitals and spaces, calls listmonk once; 100 signups at the same moment send exactly 50; after listmonk returns an error or refuses, nothing is counted and a retry sends; after a timeout or an unrecorded result, the place stays taken and a retry sends; at the cap nothing at all reaches listmonk; failures mixed into simultaneous signups never push the total over 50; with the list missing, every address gets the same `502` and nothing is counted; no answer is quicker than the minimum, also when the last byte is held back; a body that never ends is cut off; one alert at 40 and one at 50; limits clear after 24 hours; full signup with JavaScript off; no email or name in logs.
- **Covers:** A5, F2, F3, F4, F5

### P9. listmonk on a local machine

- **Files:** `infra/local/compose.yml`, `infra/listmonk/{config.toml,static/,i18n/}`, `infra/listmonk/settings.md`, `tests/e2e/`
- **Do:**
  1. Run listmonk, Postgres and a test inbox in Docker.
  2. Set one public list with double opt-in, tracking off, opt-in IP off and the unsubscribe header on.
  3. Style the confirmation email and the confirm and unsubscribe pages. The greeting leaves out the name, because listmonk fills a missing name from the email address.
  4. Measure how long listmonk takes to answer a new, a known and a missing-list signup, at least 50 times each, and set `MIN_ANSWER_MS` above the slowest new one. Also time 50 new signups at once: listmonk opens only 10 mail connections by default, so the others wait their turn, and may fail if that takes too long. Measure again in P11 with SMTP2GO, whose times are the real ones.
- **Tests:** sign up, receive the email, confirm, and only then be on the list; new, waiting, confirmed and unsubscribed addresses get the same response; submitting one address five times puts exactly one email in the test inbox; after 24 hours a new one is sent; with the mail server stopped the signup fails, and a retry once it is back sends one email; someone who left can rejoin after 24 hours; a new address gets an email and waits as unconfirmed, and the same test fails with the list on single opt-in and with confirmation emails turned off; with the list deleted, every address gets `502`; a test newsletter has a one-click unsubscribe header and a plain-text version.
- **Covers:** F1, F2, F5 (with real listmonk)

### P10. listmonk and Postgres on Fly.io

- **Files:** `infra/fly/`, `tests/fly/`, `docs/runbook.md`, `.github/workflows/deploy.yml`
- **Do:** the steps, and who does them, are in `docs/runbook.md` under "The live listmonk".
  1. Create the database and one machine in San José (`sjc`), in a Fly.io organization of their own. Keep listmonk to 10 connections, since the plan allows 20.
  2. Connect the tunnel, which runs on the same machine. `news.` is for everyone, `admin.` is behind Cloudflare Access. Admin needs an approved email at Cloudflare, then a listmonk login with two-factor.
  3. Give the signup Worker its own key to the signup API: `POST /api/public/subscription` and `GET /api/public/lists`, nothing else. Set its `HASH_KEY` as in the runbook.
  4. Open only the confirm, unsubscribe and image addresses. Block listmonk's own signup page, which would bypass our protections.
     - `/public/static/` must load without the Access login. It holds the logo in the confirmation email, and the stylesheet, fonts and logo of the confirm and unsubscribe pages.
  5. Set listmonk's `app.root_url` to its public `https://` address. The logo, confirm and unsubscribe links in the emails start with it.
  6. Deploy only through the protected `production` environment.
  7. Keep live signups closed: every one gets an error, until P11 sets `SIGNUPS_OPEN`. The live site has no public address until P13. The preview stays as it is.
- **Tests from outside:** admin, signup API, listmonk's signup page and database all refuse; the Worker and the confirm links work; without signing in, the logo loads as a PNG from the address in a confirmation email, and that address is `https://` and public.
- **Covers:** S1
- **Ask first:** starts the monthly cost, adds DNS records, first production deploy

### P11. Real email

- **Files:** `infra/email/dns.md`, `infra/listmonk/settings.md`
- **Do:**
  1. Verify the domain at SMTP2GO, with open and click tracking off there too.
  2. Add SPF, DKIM and DMARC, plus forwarding from `hello@` to the shared Gmail.
  3. Limit newsletters to 140 in any 24 hours, next to the 50 confirmations.
  4. Set up Gmail "Send mail as" for `hello@`, with its own SMTP2GO login. You enter the password in Gmail; it never goes in the repo. Google confirmed on December 16 that this feature stays.
     - Put SMTP2GO in `infra/fly/live.json` in place of the address where nothing answers, with its password as a Fly.io secret. Then, as the last thing, open live signups: `SIGNUPS_OPEN` in `worker/cloudflare.config.ts`, and its test.
  5. Connect the cap alert through Cloudflare's email service. It is free to a verified address and does not use the SMTP2GO quota.
  6. Set the SMTP2GO account's contact address to the shared Gmail, so its usage alerts at 80%, 90%, 95% and 100% arrive there. No code is needed.
  7. Recheck the four values under "Sending" in `infra/listmonk/settings.md` with SMTP2GO: `max_conns` 8, `max_msg_retries` 9, `wait_timeout` 1s and `idle_timeout` 1s. They were chosen with a mail catcher on the same machine.
     - Measure how long a new connection and one email take. Connecting must stay well under 1 second, or every signup fails.
     - From the time per email, work out how many people can sign up at the same moment, and compare it with the table there. A meeting with everyone on their phones is the case that matters. Don't send 50 emails to try it: they count toward the 200 a day.
     - If a value changes, keep more tries than connections, and all tries within 9 seconds. Run `pnpm test:listmonk` again.
- **Tests:** headers pass in Gmail and Outlook; a message to `hello@` reaches the shared inbox; an answer from Gmail shows `hello@` as sender and passes the same checks; the cap alert arrives; SMTP2GO's monthly count matches the confirmations, newsletters and replies we sent; a test newsletter to our own addresses unsubscribes in one click.
- **Covers:** E1, E2
- **Ask first:** DNS changes, and every address that gets a test email

### P12. Backups, cleanup, alerts, runbook

- **Files:** `infra/jobs/{backup.sh,cleanup.sql,Dockerfile}`, `infra/fly/jobs.toml`, `docs/runbook.md`
- **Do:**
  1. Nightly: encrypt a database dump, store it in R2 and delete it after 30 days. The key to open it stays outside Fly and Cloudflare.
  2. Nightly: delete unconfirmed signups and the names of people who unsubscribed, before day 30.
  3. Use our own cleanup query. listmonk's built-in one goes by the first signup date, so it would delete someone who has just rejoined.
  4. Add uptime checks for the site, listmonk and a missed backup. I will suggest a free service then.
  5. Finish the runbook: restore, rollback, cleanup, adding an admin, and a check before each newsletter that this month's SMTP2GO count plus the number of subscribers stays under 1,000.
- **Tests:** restore into an empty database and compare counts; cleanup with made-up people at 29, 30 and 31 days, including someone who rejoined; trigger each alert once.
- **Covers:** O1, O2 (listmonk)
- **Ask first:** R2 and the uptime service

### P13. Analytics and launch

- **Files:** `src/layouts/Base.astro`, `src/components/SignupForm.svelte`, `README.md`, `docs/launch-checklist.md`
- **Do:**
  1. Add Plausible and the `Signup` event, with no email or name.
  2. Run every criterion against the live site, including a manual keyboard and screen reader pass.
  3. Ask another volunteer to follow the runbook, as `intent.md` requires.
  4. Add a second admin, so that the association does not depend on one person: an approved email at Cloudflare, a listmonk login with two-factor, and access to the private list of account owners.
  5. Check that P12 is done and a backup has been restored. Without that, don't launch.
  6. Point the domain at the site.
  7. If you announce the launch widely, raise the confirmation cap for that week and send no newsletter.
- **Tests:** all of spec section 8 on the live site; a real signup and confirmation in under two minutes; the event carries no personal data; still no cookies.
- **Covers:** all criteria
- **Ask first:** the DNS change and going live

## 4. Main risks

| Risk | What we do |
| --- | --- |
| The City changes its page or blocks Cloudflare | The site shows the calculated date, which could be wrong if a meeting is moved or canceled. The City link stays under it. Nobody is alerted. Access is checked early, in P5. |
| A bot uses up the 50 confirmations and blocks real signups for a day | The alert at 40 gives early warning. Turnstile is the next step, as the spec says. |
| The list outgrows 140 newsletters a day | Sending slows down instead of failing. Moving to AWS SES is already the next iteration. |
| The month passes 1,000 emails | SMTP2GO rejects email instead of delaying it, so signups fail too. The alert at 800 and the check before each newsletter prevent this. |
| The Postgres plan keeps backups for only 1 day | Our own nightly backup, with a tested restore. |
| Personal data reaches the public repo | Made-up test data, secret scanning, and a check that saved pages contain no emails or phone numbers. |

## 5. What I checked for this plan

On 2026-12-28 I read the live City page, the listmonk 6.2.0 source code, and the current Astro, Cloudflare, Fly.io, SMTP2GO and Plausible documentation or prices. Contrast values are calculated from the design's colors. After your review I also checked Google's page on "Send mail as", Cloudflare's email pricing, SMTP2GO's limits and usage alerts, the exact versions on npm, and the four meeting dates. I have run none of these services yet; P5, P9 and P10 test them for real.
