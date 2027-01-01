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
- CSS lives only in src/styles. No `<style>` blocks or style attributes in .astro or .svelte files.
- Layers, declared once: reset, base, layout, components, utilities.
- Before adding a rule, reuse an element default, shared pattern or utility. New component rules go in `src/styles/components/<name>.css`, in the components layer.
- Components use meaning variables only, never palette variables or raw colors. Colors in HSL, sizes in rem, native nesting.
- Media queries use px; the main breakpoint is 760px.
- No SVG markup in .astro or .svelte files. Artwork is an .svg file in `src/assets`: `<img>` with width, height and suitable alt text for the logo and skylines, a CSS mask (`.icon`) for small icons that follow the text color. Never use Astro's SVG component import; it puts the markup back into the HTML.
- No CSS framework.
- The style check in CI enforces these. Never weaken or skip it to make a change pass; ask first.
- Fonts self-hosted as woff2. Art in SVG.
- This repo is public: no secrets, subscriber data, database dumps or personal names, emails or phones (anonymize test fixtures).
- Ask before anything that costs money, changes DNS, deploys to production or sends email to real people.
- For scratch copies, use a new `mktemp -d` folder, and never `rm -rf` a path built from variables.

## How we work
1. One phase at a time, from the approved plan. One branch and pull request per phase.
2. Write the test for an acceptance criterion with the code that meets it.
3. Before saying a phase is done, run its checks and report the results against the criterion IDs.
4. If reality disagrees with the spec, stop and propose a spec change.
