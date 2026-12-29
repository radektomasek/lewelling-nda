# Spec: lewellingmilwaukie.org, phase 1

Status: **draft for co-chair review** · Date: 2026-12-28 · Source: `intent.md`

**Design:** <https://claude.ai/artifact/33Ei866cBUm937yaVa7aCK>
The design decides how things look. This spec decides how they behave. Values marked *(proposed)* are my suggestions; change or approve them in review.

## 1. Context and future

This is phase 1 of a wider NDA platform. To leave room for it:

- Subscriber data lives in Postgres, managed by listmonk. Nothing else stores it.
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

**Footer:**

> Lewelling Neighborhood District Association
> 10501 SE Main St., Milwaukie, OR 97222
> hello@lewellingmilwaukie.org

Plus links to Privacy Policy, Terms of Use and City of Milwaukie, and the line "Run by neighborhood volunteers. Not an official City of Milwaukie website." *(proposed; not in the design)*

Page text comes from the design, except the legal pages, which come from `privacy.md` and `terms.md` (effective 2026-12-28, approved). There are seven neighborhood associations (confirmed).

## 3. Signup form

### Fields

| Field | Rule |
| --- | --- |
| Email address | Required, trimmed, at most 254 characters |
| Full name (optional) | Trimmed, at most 100 characters |
| Hidden honeypot `website` | Must stay empty; hidden from screen readers and keyboard |

### States and exact wording

| State | When | What the visitor sees |
| --- | --- | --- |
| Idle | On load | Form with "Subscribe" |
| Sending | After submit | Button disabled |
| Empty email | No email | "Enter your email address." |
| Incomplete address | Invalid format | "Enter a complete email address, like name@example.com." |
| Could not send | Network or server failure | "We couldn't sign you up. Check your connection and try again. What you typed is still here." Button: "Try again" |
| Too many tries | Rate limit hit | "Too many attempts. Please wait a few minutes, then try again." |
| Success | Accepted | "Check your inbox", the address, and "Use a different email" |

Errors are announced to screen readers, and focus moves to the first problem.

### Request

`POST /api/subscribe` with `email`, `name`, `website` and the time the form was shown. Accepts JSON, or a plain form post when JavaScript is off.

| Result | Response |
| --- | --- |
| Accepted, or address already known | `200` (plain post: `303` to `/check-inbox`) |
| Invalid input | `400` |
| Rate limit | `429` |
| listmonk unavailable | `502` |

The browser and the Worker share `validation.ts`.

### Protections

- Honeypot filled, or submitted in under 2 seconds *(proposed)*: show success, send nothing.
- At most 5 attempts per IP address in 10 minutes *(proposed)*.
- Requests from other websites are refused.
- A new and an already known address get the same response.
- listmonk's signup API accepts only the Worker.
- Turnstile is added only if spam gets through.

## 4. Email

- From: `Lewelling NDA <hello@lewellingmilwaukie.org>`; replies reach the shared Gmail.
- **Confirmation** *(proposed wording)*
  - Subject: "Confirm your Lewelling newsletter signup"
  - Body: "Someone, hopefully you, asked to get the Lewelling NDA newsletter at this address." Button: "Confirm my subscription". "If it wasn't you, ignore this email and you won't get the newsletter."
  - Footer: unsubscribe link, association name and address.
- Logo in email is PNG. A plain-text version is included.
- Confirm and unsubscribe pages are styled like the site.
- Double opt-in: nobody receives a newsletter before confirming.
- Newsletters carry a one-click unsubscribe header.
- Open and click tracking are off.
- Sending stays within 200 a day and 1,000 a month (SMTP2GO free plan).

## 5. Next meeting

- An Astro server island reads <https://www.milwaukieoregon.gov/government/neighborhood_district_association/lewelling.php>.
- It looks for text such as "Next meeting is Wednesday, January 13, 2027".
- A date is shown only if it parses, the weekday matches, and it is today or later (Pacific time) and within 90 days.
- A good result is kept for 1 hour. The City request times out after 3 seconds *(proposed)*.
- While loading, or on any failure: "Second Wednesday, check the City page".
- Time and place are fixed text: 6:30 to 8:00 PM, Kairos-Milwaukie UCC, 4790 SE Logus Road, or Zoom.
- Failures are logged and raise an alert.

## 6. Look and code

- CSS layers, declared once: `reset, base, layout, components, utilities`. Component styles sit in `components`.
- Palette variables (`--clr-*`) feed meaning variables (`--text-main`); components use only the latter.
- Colors in HSL, sizes in `rem`, native nesting, main breakpoint 760px *(proposed, from the CSS sample)*.
- Colors, type and spacing come from the design system screen.
- Montserrat and Open Sans as `.woff2` files in the repo, with their licences.
- SVG for logo and art. PNG only for the home-screen icon, link preview and email.
- Browsers: the last two versions of Safari, Chrome, Firefox and Edge.

## 7. Privacy, analytics and operations

- Plausible page views plus one `Signup` event, with no email or name.
- The site sets no cookies of its own. The admin login does, for admins only.
- IP addresses are used for rate limiting; listmonk's "record opt-in IP" stays off *(proposed)*.
- Secrets live in Cloudflare, Fly.io and GitHub secret stores, never in the repo.
- The repo is public. Secret scanning with push protection is on. No subscriber data, database dumps or real addresses of neighbors are committed, and the saved City page used in tests has names, phone numbers and emails removed.
- Deploy jobs use a protected `production` environment; pull requests from forks get no secrets.
- Nightly encrypted database dump to Cloudflare R2, kept 30 days *(proposed)*.
- Admin access needs an approved email at Cloudflare and a listmonk login with two-factor.
- Uptime checks on the site and listmonk alert the shared email.
- Monthly: delete unconfirmed signups older than 30 days, and the names of people who unsubscribed more than 30 days ago.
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
| F2 | Known and unknown addresses get the same response | Automated test |
| F3 | Honeypot, timing and rate limit block abuse | Automated test |
| F4 | Every state in section 3 appears when it should | Automated test |
| M1 | A bad or past meeting date is never shown | Parser unit tests with a saved page |
| E1 | SPF, DKIM and DMARC pass | Headers from Gmail and Outlook |
| E2 | A test newsletter unsubscribes in one click | Manual test |
| L1 | No bracketed placeholders remain on any page | Automated search of the build |
| O1 | A backup restores into an empty database | Restore drill |
| O2 | A bad release can be rolled back | Rehearsal on preview |
| S1 | Admin refuses unapproved people; signup API refuses all but the Worker; database is private | Test from outside |

## 9. To settle in review

1. **Wording:** the design says "Every email has a one-click unsubscribe". The confirmation email's link opens a preferences page instead. I suggest "Every newsletter has a one-click unsubscribe."
2. **Facts to confirm:** meeting end time 8:00 PM and officer elections in May.
3. **To test early:** what listmonk does with an already subscribed address, and whether Cloudflare can fetch the City page.
