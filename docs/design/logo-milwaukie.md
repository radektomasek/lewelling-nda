# Task: add Milwaukie to the wordmark

Reference picture: `docs/design/logo-d1.png`. It shows proportions and spacing. Where it differs from this text, the text wins. Use the existing icon file and color variables; the picture's icon and colors are approximate.

## Wordmark
- "Lewelling" (Montserrat 700), a short 2px gold divider, then "Milwaukie" (Montserrat 400, smaller), with "Neighborhood District Association" underneath.
- Lewelling / Milwaukie sizes: 28/21px desktop, 22/16px phones, about 19/14px at 320px. Write them in rem.
- Divider height is about 0.8 of the Lewelling size, with about 9px each side on desktop and 6px on phones.
- The subtitle is never smaller than 9px. Let it wrap onto two lines at 320px.

## Where
- Header: keep the icon and its current sizes. On desktop the menu stays on the same row as the logo. If it can't fit at some width, show the hamburger there instead of wrapping, and report the breakpoint.
- Footer: the same wordmark without the icon, in the footer's light text color, with the gold divider.

## Rules
- Build the wordmark once and use it in both places. Follow the CSS rules in CLAUDE.md. No SVG markup in components.
- Screen readers hear "Lewelling Milwaukie Neighborhood District Association".
- Record the change in docs/spec.md as a difference from the design.
- Check the link preview image and legal pages, and report anything else showing the old wordmark.

## Checks
- Test the header at 320, 390, 760, 900 and 1280px, with no wrapping or sideways scrolling.
- Update only the reference screenshots this change affects, and list them.
- Show before and after screenshots, run all checks and stop. Don't commit.
