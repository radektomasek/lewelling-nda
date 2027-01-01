# listmonk's settings

`settings.json` holds every setting we chose. The others keep listmonk's defaults.
`infra/local/stack.mjs` applies it on your machine, and `infra/fly/prepare.sql` at every
start on Fly.io, with what is different there from `infra/fly/live.json`. No password or key belongs in this folder.

## Why each one

| Setting | Value | Why |
| --- | --- | --- |
| `app.lang` | `lnda` | Our wording, in `i18n/lnda.json`. It is loaded over listmonk's English, so it holds only what we changed. |
| `app.enable_public_subscription_page` | on | In 6.2 this also turns on the signup API, which the Worker needs. The tunnel blocks listmonk's own signup page. |
| `app.send_optin_confirmation` | on | Without it nobody gets a confirmation email, and nothing says so. |
| `app.show_optin_page` | on | The link opens a page with a button. Otherwise mail scanners, which open every link, would confirm for people. |
| `app.enable_public_archive` | off | Not in scope, and CVE-2026-138261 shows drafts there. |
| `app.check_updates` | off | listmonk asks nobody else anything. Look for updates by hand: `docs/runbook.md`. |
| `privacy.disable_tracking` | on | No opens or clicks, as the Privacy Policy says. |
| `privacy.record_optin_ip` | off | Spec section 7. |
| `privacy.unsubscribe_header` | on | One-click unsubscribe in newsletters. |
| `privacy.allow_preferences` | **on** | The Unsubscribe page needs it: see below. |
| `privacy.allow_blocklist` | off | "Never email me again" would keep someone from rejoining. |
| `privacy.allow_export`, `allow_wipe` | off | Anyone with a forwarded newsletter could use them. The Privacy Policy offers both by email. |
| `bounce.*` | off | Not in scope, and CVE-2026-128334 needs the webhooks. |

**The list** is public, with double opt-in. The signup Worker asks for it by its UUID.
It is found by its name, "Lewelling NDA newsletter": if somebody renames it, the next
start makes a new one, and the Worker still uses the old one.

**No other list is ever deleted**, but for the two samples that listmonk's installer
makes, "Default list" and "Opt-in list". They go only from a new install: when there is no
other list, and nobody but the two made-up subscribers. Fly.io keeps to this too, since
deleting a list deletes who was on it.

## Unsubscribing

The Unsubscribe page sends listmonk's preferences form with no list ticked. With
`allow_preferences` off, the page would say "unsubscribed" to someone who came from the
confirmation email, and change nothing. The one-click **header** of the confirmation
email has that fault in 6.2 whatever we set: see the known limitations in the spec.
Newsletters are fine both ways.

## Sending

These four belong together. They are in `infra/local/stack.mjs`; set the same for
SMTP2GO in P11, in `infra/fly/live.json`.

| Setting | Value | listmonk's own |
| --- | --- | --- |
| `max_conns` | 8 | 10 |
| `max_msg_retries` (all tries, with the first) | 9 | 2 |
| `wait_timeout` | 1s | 5s |
| `idle_timeout` | 1s | 15s |

- **More tries than connections.** If the mail server drops its connections, listmonk
  finds out only by failing, one connection at a time. With fewer tries a signup fails
  while the mail server is fine.
- **All tries within 9 seconds.** The signup Worker stops waiting after 10. Anything
  listmonk sends later is an email the visitor was told had failed, and every "Try again"
  would add one. Ending sooner is also a clear failure, which gives the place back.
- **Idle connections close at once**, within about 3 seconds. listmonk waits without any
  limit on one that is already open, so a blocked network would again mean late emails.

**What they cost:** a signup that gets no connection within a second is refused, and the
visitor sees "Could not send". Signups at the same moment that got through, when every
email takes the mail server this long:

| | 10 at once | 20 at once | 50 at once |
| --- | --- | --- | --- |
| 100 ms | 10 | 20 | 50 |
| 250 ms | 10 | 20 | 40 |
| 500 ms | 10 | 20 | 24 |

**What they cannot prevent:** a mail server that accepts connections and then says
nothing. listmonk waits for it without a limit, so each try of a visitor sends its email
once the server wakes up. Three tries gave three emails, with these and with listmonk's
own values.

## Times

Measured on 2026-12-31 with `pnpm time:listmonk`, on a Mac, with a mail catcher on the
same machine. In milliseconds, for the list check and the signup together:

| | n | median | slowest |
| --- | --- | --- | --- |
| new address | 60 | 7 | 14 |
| known address | 60 | 7 | 12 |
| list missing | 60 | 6 | 14 |
| 50 new at once, three times | 150 | 419 to 458 | 518 |

So `MIN_ANSWER_MS` stays at 3000. A mail server on the internet is much slower, and **its
times are the ones that count: measure again in P11.** Nobody waits more than a second for
a connection, so 3 seconds are enough while connecting and sending take less than 2.

## The pages and the email

`static/` replaces listmonk's confirm, unsubscribe and message pages, and the
confirmation email. `build.mjs` adds the site's own stylesheet, fonts and logo, so the
pages follow the site. The sign-in pages use the same frame.

The email has inline styles and hex colors, because email apps support little else. A
unit test compares the colors with the palette. Its logo is made by
`node scripts/images.mjs email`.
