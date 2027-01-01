# Spec: lewellingmilwaukie.org, phase 1

Status: **approved** · Date: 2026-12-28 · Source: `intent.md`

**Design:** <https://claude.ai/artifact/33Ei866cBUm937yaVa7aCK>
The design decides how things look. This spec decides how they behave. Values marked *(proposed)* began as suggestions and are approved with this version.

## 1. Context and future

This is phase 1 of a wider NDA platform. To leave room for it:

- Subscriber data lives in Postgres, managed by listmonk. Nothing else stores it; the signup Worker keeps only the short-lived counters in section 3.
- The site (`src/`), signup Worker (`worker/`) and infrastructure (`infra/`) stay separate.
- No tables, APIs or screens are built for later phases.
- The framework for the future app is decided when that phase starts.

## 2. Pages

| Path | Content | Design screen |
| --- | --- | --- |
| `/` | Hero with signup, What's in each issue, Next meeting, About us | Main, Success, Errors |
| `/privacy` | Privacy Policy from `privacy.md` | Privacy |
| `/terms` | Terms of Use from `terms.md` | Terms |
| `/404` | Short message and a link home | none yet |
| `/check-inbox`, `/signup-problem` | Results when JavaScript is off | reuse Success and Errors |

**Header:** logo and a link to <https://www.milwaukieoregon.gov>. Navigation: What's in each issue, Next meeting, About us. On phones this is a menu (design: Menu mobile). Legal pages show breadcrumbs.

**Wordmark:** the header and footer show one wordmark: "Lewelling", a short gold divider and a lighter, smaller "Milwaukie", with "Neighborhood District Association" underneath. The header puts the icon before it; the footer has no icon and uses its light text colors. Screen readers hear "Lewelling Milwaukie Neighborhood District Association". Its sizes are in `docs/design/logo-milwaukie.md`. *(differs from the design, which has "Lewelling" alone)*

Where the logo and the labeled Menu button don't fit on one row (under 400px), the button shows only its icon, on the same row as the logo. It is still called "Menu" for screen readers and is at least 44px. Everything fits at 320px, where the logo's subtitle wraps. *(differs from the design, which always shows the label)*

**Footer:**

> Lewelling Milwaukie Neighborhood District Association *(the wordmark)*
> 10501 SE Main St., Milwaukie, OR 97222
> hello@lewellingmilwaukie.org

Plus links to Privacy Policy, Terms of Use and City of Milwaukie, and the line "Run by neighborhood volunteers. Not an official City of Milwaukie website." *(proposed; not in the design)*

Page text comes from the design, except the legal pages, which come from `privacy.md` (effective 2027-01-01) and `terms.md` (effective 2026-12-28), both approved. There are seven neighborhood associations (confirmed).

The line above the main heading reads "Lewelling · Milwaukie · Oregon". *(differs from the design, which has "Lewelling · Milwaukie, Oregon")* The top bar keeps "Milwaukie, Oregon".

The Next meeting section says "Open to every Lewelling neighbor and curious guest." *(differs from the design, which has "Open to every Lewelling neighbor.")*

## 3. Signup form

### Fields

| Field | Rule |
| --- | --- |
| Email address | Required, trimmed, at most 254 characters. Only printable ASCII, and no dot first, last or doubled before the @, so that listmonk and the Worker read every address the same way |
| Full name (optional) | Trimmed, at most 100 characters |
| Hidden honeypot `website` | Must stay empty; hidden from screen readers and keyboard |

### States and exact wording

| State | When | What the visitor sees |
| --- | --- | --- |
| Idle | On load | Form with "Subscribe" |
| Sending | After submit | Button disabled |
| Empty email | No email | "Enter your email address." |
| Incomplete address | Invalid format, over 254 characters, or the Worker answers `400` | "Enter a complete email address, like name@example.com." |
| Name too long | Over 100 characters | "Enter a name of 100 characters or fewer." *(proposed)* |
| Could not send | Network or server failure | "We couldn't sign you up. Check your connection and try again. What you typed is still here." Button: "Try again" |
| Too many tries | Rate limit hit | "Too many attempts. Please wait a few minutes, then try again." |
| Daily limit | Confirmation email cap reached | "We've had a lot of signups today. Please try again tomorrow." *(proposed)* |
| Success | Accepted | "Check your inbox", the address, "Already subscribed? You won't get another email." and "Use a different email" |

The small print under the form says "Every newsletter has a one-click unsubscribe", not "Every email" as in the design.

Errors are announced to screen readers, and focus moves to the first problem.

### Request

`POST /api/subscribe` with `email`, `name`, `website` and the seconds since the page was opened. Accepts JSON, or a plain form post when JavaScript is off.

| Result | Response |
| --- | --- |
| Accepted, or address already known | `200` |
| Invalid input | `400` |
| Request from another website | `403` |
| The request does not arrive whole within 5 seconds | `408` |
| Rate limit | `429` |
| listmonk unavailable or refusing, its list missing, or no clear answer from it | `502` |
| Daily cap reached | `503` |

A plain post gets a `303`: to `/check-inbox` when accepted, otherwise to `/signup-problem`. Both pages use general wording and never show the address. Only a plain post from another website gets the `403` itself.

Every answer to a signup except the `403` takes at least 3 seconds, counted from when the whole request has arrived. Otherwise, holding back its last byte would use the time up. The 3 seconds are a setting. listmonk sends the email before it answers, so a quicker answer would show that an address is known.

The browser and the Worker share `validation.ts`.

### Protections

- Honeypot filled, or submitted in under 2 seconds after the page was opened *(proposed)*: show success, send nothing. If the time is missing (JavaScript off), the other protections apply.
- At most 20 attempts per IP address in 10 minutes, so neighbors can sign up together on the meeting's Wi-Fi. IPv6 addresses are counted by their /64 network, since one home has a whole one.
- At most 50 signups in any 24 hours *(proposed)*, so never more than 50 confirmation emails. Every signup that passes the checks counts, also from a known or repeated address. Otherwise, what is left of the cap would show which addresses are known. The shared email gets an alert at 40 and at 50. At the cap, every address gets the same answer. The cap also holds when many signups arrive at once.
- At most one confirmation email per address in 24 hours *(proposed)*. A repeat signup sees the normal success message and nothing is sent. The only exception is a retry after an unclear result, below. For this limit only, a `+tag` is ignored at gmail.com, googlemail.com, outlook.com, hotmail.com, live.com, icloud.com, me.com and mac.com, and so are dots at gmail.com and googlemail.com, which count as the same domain. Elsewhere, an address with a tag is an address of its own: it may belong to somebody else or to nobody, and must not keep a person from getting their email. The email goes to the address as typed.
- The cap is checked before listmonk is asked anything, so once it is reached nothing reaches listmonk. It is checked again when a place is taken, so it also holds for signups at the same moment.
- Below the cap, before each signup that passes the checks, whatever the address, the Worker checks that listmonk still has the newsletter list. If the list is missing or the check fails, the answer is `502`, and neither the cap nor the address limit counts it. listmonk itself would answer as for a known address and send nothing.
- If listmonk clearly refuses or fails, the signup is not counted and the address is not remembered, so a retry really sends.
- If it is unclear whether an email was sent (no answer in time, a lost connection, or the result could not be recorded), the signup stays counted but the address is forgotten, so a retry is treated as new. Each retry takes a place of its own, and the person may get more than one email. This happens when the mail server accepts connections but doesn't answer: once it does, every try sends its email. Remembering the address would keep them out for a day, and show others that they had tried. Unless listmonk confirmed the signup, the visitor sees "Could not send". So does a repeat that was waiting for that result. A result that was never recorded counts as unclear after 15 seconds.
- For these limits the Worker keeps counters and a keyed hash of the address, never the address itself. They expire after 24 hours, and IP counters after 10 minutes. The key is at least 32 random bytes. Without one, no signup is accepted.
- Requests from other websites are refused.
- A new and an already known address get the same response.
- listmonk's signup API accepts only the Worker.
- Turnstile is added only if spam gets through.

### Known limitations

- **Mail server down:** a new address gets `502`, because its confirmation email cannot be sent. An address that is subscribed, or signed up in the last 24 hours, needs no email and gets `200`. During such an outage, someone could tell them apart. Nothing is built against this.
- **Monthly email limit reached:** the same happens once SMTP2GO rejects email at its monthly limit (section 4), and lasts until its next cycle. New addresses get an error and known ones don't.
- **Using up the daily cap:** someone can take all 50 places without sending any email, for example with one subscribed address, from three networks. Signups are then closed for up to 24 hours. The alerts at 40 and 50 show it.
- **listmonk slower than the minimum time:** if sending an email takes more than the 3 seconds, a new address is answered later than a known one. The setting is adjusted to measured times.
- **Unsubscribe header in the confirmation email:** listmonk 6.2 adds the one-click header to this email too, and it does nothing there. Someone who confirms, and later uses their email app's own Unsubscribe button on the confirmation email, is told it worked but still gets newsletters. The link in that email works, and so do both ways in every newsletter. No setting changes this.
- **Wrong listmonk settings:** the list check does not see that the list was changed to single opt-in, or that confirmation emails were turned off. The runbook has a check for after every settings change.

## 4. Email

- From: `Lewelling NDA <hello@lewellingmilwaukie.org>`; replies reach the shared Gmail. The team answers as `hello@` with Gmail's "Send mail as", through SMTP2GO.
- **Confirmation** *(proposed wording)*
  - Subject: "Confirm your Lewelling newsletter signup"
  - Body: "Someone, hopefully you, asked to get the Lewelling NDA newsletter at this address." Button: "Confirm my subscription". "If it wasn't you, ignore this email and you won't get the newsletter."
  - Footer: unsubscribe link, association name and address.
- Logo in email is PNG. Newsletters include a plain-text version. The confirmation email is HTML only, because listmonk 6.2 cannot add one.
- Confirm and unsubscribe pages are styled like the site.
- Double opt-in: nobody receives a newsletter before confirming.
- Newsletters carry a one-click unsubscribe header. listmonk's "never email me again" option is off, because it would stop someone from rejoining.
- Open and click tracking are off.
- Sending stays within 200 a day and 1,000 a month (SMTP2GO free plan). In any 24 hours: at most 140 newsletters and 50 confirmations, leaving 10 for replies and tests *(proposed)*.
- The shared email gets an alert at 800 emails in SMTP2GO's monthly cycle. SMTP2GO counts every email it sends (confirmations, newsletters, replies and tests) and sends this alert itself. At 1,000 it rejects further email until the next cycle.

## 5. Next meeting

- An Astro server island reads <https://www.milwaukieoregon.gov/government/neighborhood_district_association/lewelling.php> once each time the page is opened, with a 3 second timeout, no cache and no retries.
- It looks for text such as "Next meeting is Wednesday, January 13, 2027".
- **City date:** shown if it parses, the weekday matches, and it is today or later (Pacific time) and within 90 days.
- **Calculated date:** otherwise, the next second Wednesday on or after today, skipping July and August.
- **While loading, or with JavaScript off:** "Second Wednesday of every month, except July and August · 6:30–8:00 PM".
- A link to the City page above always sits under the date. It reads "Check the City page for the date" with the loading text, and "Check the City page for changes" with a date.
- Time and place are fixed text: 6:30 to 8:00 PM Pacific (confirmed), Kairos-Milwaukie UCC, 4790 SE Logus Road, or Zoom.
- Failures are logged. There is no alert.

| Today | Date on the City page | Shown |
| --- | --- | --- |
| 2026-12-28 | 2027-01-13 | January 13 |
| 2027-01-05 | 2026-12-09 | January 13 |
| 2027-01-14 | unreadable | February 10 |
| 2027-06-10 | unreadable | September 8 |

## 6. Look and code

- CSS lives only in src/styles. No `<style>` blocks or style attributes in .astro or .svelte files.
- Layers, declared once: reset, base, layout, components, utilities.
- Before adding a rule, reuse an element default, shared pattern or utility. New component rules go in `src/styles/components/<name>.css`, in the components layer.
- Components use meaning variables only, never palette variables or raw colors. Colors in HSL, sizes in rem, native nesting.
- Media queries use px; the main breakpoint is 760px.
- No CSS framework.
- The style check in CI enforces these. Never weaken or skip it to make a change pass; ask first.
- Palette variables (`--clr-*`) feed meaning variables (`--text-main`).
- The focus ring is forest green on light and gold backgrounds, and gold only on dark green. Input borders are slightly darker than in the design. Both reach 3:1 contrast.
- Colors, type and spacing come from the design system screen.
- Spacing follows one scale, set as variables in `src/styles/tokens.css` and applied by element defaults and shared patterns: 1.5rem from a heading to its text, 1.25rem between paragraphs, and more between heading blocks, cards and sections. Phones are slightly tighter (1.25rem and 1rem). *(differs from the design, which is tighter)*
- The skyline artwork is at most 1440px (90rem) wide and centered. Its ground continues across the full width of the page, and narrower screens show the art edge to edge. *(differs from the design, which stretches the art to any width)*
- One page container, with the same maximum width and side padding, holds the top bar, header, page content and footer on every page, so they all start on the same left edge. Text on the legal and not-found pages is left-aligned in it, at about 70 characters a line. *(differs from the design, which centers the legal text in a narrower column)*
- The meeting line wraps to as many rows as it needs, but its time, "6:30–8:00 PM", always stays together on one row.
- Montserrat and Open Sans as `.woff2` files in the repo, with their licences.
- SVG for logo and art. PNG only for the home-screen icon, link preview and email.
- Browsers: the last two versions of Safari, Chrome, Firefox and Edge.

## 7. Privacy, analytics and operations

- Plausible page views plus one `Signup` event, with no email or name.
- The site sets no cookies of its own. The admin login does, for admins only.
- IP addresses are used for rate limiting; listmonk's "record opt-in IP" stays off *(proposed)*.
- Secrets live in Cloudflare, Fly.io and GitHub secret stores, never in the repo.
- The repo is public. Secret scanning with push protection is on. No subscriber data, database dumps or real addresses of neighbors are committed, and the saved City page used in tests has names, phone numbers, emails, and the Zoom link and passcode removed.
- Deploy jobs use a protected `production` environment; pull requests from forks get no secrets.
- Preview jobs use a separate `preview` environment, whose token can publish only to the preview Worker.
- Nightly encrypted database dump to Cloudflare R2, kept 30 days *(proposed)*.
- Admin access needs an approved email at Cloudflare and a listmonk login with two-factor.
- Uptime checks on the site and listmonk alert the shared email.
- Nightly: delete unconfirmed signups, and the names of people who unsubscribed, before they are 30 days old. This keeps the Privacy Policy's promise.
- Dependencies are pinned to exact versions, including the `cf` tool and the Cloudflare adapter.
- A runbook covers restore, rollback, this cleanup and adding an admin.

## 8. Acceptance criteria

| ID | Criterion | Proof |
| --- | --- | --- |
| A1 | Pages match the design at 390px and 1280px | Playwright screenshots |
| A2 | No serious accessibility issues (WCAG 2.2 AA); menu and form work by keyboard | axe and a manual pass |
| A3 | Lighthouse 95 or higher in all four scores on mobile | Lighthouse in CI |
| A4 | Fonts load from our domain; visitors get no cookies | Network and storage check |
| A5 | Signup works with JavaScript off | End-to-end test |
| F1 | A new address gets a confirmation and joins only after clicking it | End-to-end test with a test inbox |
| F2 | Known and unknown addresses get the same response, after the same minimum time, except in the known limitations of section 3 | Automated test |
| F3 | Honeypot, timing and rate limit block abuse | Automated test |
| F4 | Every state in section 3 appears when it should | Automated test |
| F5 | Signups stop at the daily cap with an alert, repeat signups of one address send only one email, and a retry after a clear failure or an unclear result really sends | Automated test |
| M1 | A bad or past meeting date is never shown | Unit tests with a saved page and the cases in section 5 |
| E1 | SPF, DKIM and DMARC pass | Headers from Gmail and Outlook |
| E2 | A test newsletter unsubscribes in one click | Manual test |
| L1 | No bracketed placeholders remain on any page | Automated search of the build |
| O1 | A backup restores into an empty database | Restore drill |
| O2 | A bad release can be rolled back | Rehearsal on preview |
| S1 | Admin refuses unapproved people; signup API refuses all but the Worker; database is private | Test from outside |

## 9. Still open

1. **Fact to confirm:** officer elections in May.
2. **To test early:** whether Cloudflare can fetch the City page.

Settled: the unsubscribe wording (section 3), the meeting time (section 5), and what listmonk does with a known address. It sends nothing to a confirmed address, and a new confirmation email to one that is unconfirmed or unsubscribed.
