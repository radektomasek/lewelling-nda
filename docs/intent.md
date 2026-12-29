# Intent: lewellingmilwaukie.org, phase 1

Status: **approved** · Date: 2026-12-28

## What we want

A public website for the Lewelling Neighborhood District Association (NDA) where a neighbor can learn what the association does, see the next meeting, and join the email newsletter.

## Why

- Neighbors have no single, friendly place to sign up for news.
- The association needs a list it owns and can manage.
- Volunteers need something that runs with very little upkeep.

## The bigger picture

**This is the first phase of an NDA platform.** Later phases may add admin tools, insights about the neighborhood and subscribers, events, volunteer sign-ups and other features. None of these are designed or committed yet. Earlier concepts: <https://claude.ai/artifact/5gmuETLD9eJLvNrJaAVW4G>.

Phase 1 should make later phases easier, without building anything for them in advance. Each later phase gets its own `intent.md` and `spec.md`.

## Who it is for

| Person | Needs |
| --- | --- |
| Neighbor | Understand the NDA quickly and subscribe from a phone or computer |
| Subscriber | Confirm, and unsubscribe whenever they like |
| Internal team | Write newsletters and manage subscribers in listmonk |
| Co-chairs and maintainer | Low cost, little upkeep, easy text changes |

## In scope

- Landing page, Privacy Policy, Terms of Use, not-found page
- Newsletter signup with double opt-in, confirmation email and unsubscribe
- Next meeting date taken from the City's page
- listmonk, Postgres and SMTP2GO set up and backed up
- Plausible analytics
- Email forwarding from the domain to the shared Gmail

## Not in scope

- Composing or designing newsletters (the internal team does this later)
- A custom admin screen, accounts for neighbors, or any platform feature
- Moving from SMTP2GO to AWS SES (next iteration)

## Constraints

- Domain: `lewellingmilwaukie.org`
- Astro static site; Svelte with TypeScript for interactive parts
- Plain modern CSS with cascade layers
- Fonts served from our own site; artwork in SVG
- Fly.io for listmonk and Postgres; SMTP2GO for sending
- Run by volunteers. It must not look like an official City site.
- Expected cost: about $17 a month plus the domain (estimate: Fly.io $7.70, Plausible $9)

## Success

- A neighbor can subscribe and confirm in under two minutes.
- The site passes the acceptance criteria in `spec.md`.
- Another volunteer can restore the service using the runbook.

## Open questions

1. Which members of the internal team get an admin login?
2. Has the City address been confirmed for use in the footer and emails?
