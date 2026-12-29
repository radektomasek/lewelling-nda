# lewellingmilwaukie.org

Website and newsletter signup for the Lewelling Neighborhood District Association. Phase 1 of a later NDA platform; build nothing for later phases.

## Read first
- @docs/intent.md: why, scope
- @docs/spec.md: behavior and acceptance criteria
- docs/plan.md: current build plan (write it before any code)
- docs/design/: design source (`*.dc.html`), how it looks. Where design and spec differ, the spec wins. Footer and legal text in the design are old placeholders.

## Stack
Astro (static, server island for the meeting date), Svelte + TypeScript for the form and mobile menu, Cloudflare (hosting, signup Worker), listmonk on Fly.io with Fly Managed Postgres, SMTP2GO, Plausible.

## Layout
`src/` site, `worker/` signup API, `infra/` Fly and listmonk config, `src/content/legal/` policy text, `docs/`.

## Rules
- Modern plain CSS in layers `reset, base, layout, components, utilities`; component styles go in `components`. Meaning variables only, HSL, `rem`, native nesting. No CSS framework.
- Fonts self-hosted as woff2. Art in SVG.
- This repo is public: no secrets, subscriber data, database dumps or personal names, emails or phones (anonymize test fixtures).
- Ask before anything that costs money, changes DNS, deploys to production or sends email to real people.

## How we work
1. One phase at a time, from the approved plan. One branch and pull request per phase.
2. Write the test for an acceptance criterion with the code that meets it.
3. Before saying a phase is done, run its checks and report the results against the criterion IDs.
4. If reality disagrees with the spec, stop and propose a spec change.
