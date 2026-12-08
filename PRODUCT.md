# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Extension: plain Manifest V3 JavaScript, HTML and CSS, no build step.
Landing page: one static HTML file with inline CSS at `docs/index.html`, so GitHub Pages can serve the `docs/` folder.

## Users

Everyday Chrome users who are bothered by a glaring white page at night, or a dark site they find hard to read, and want each site to stay the way they like it without thinking about it again.

## Product Purpose

Light Switch remembers Original, Light or Dark for each website and applies it on every visit. Success: a person sets a site once and never sees it in the wrong mode again.

## Positioning

Per-site memory rather than one global dark mode. For each site it first does nothing if the page already matches, then tries the site's own theme switch, and only inverts colors when the site has no theme to switch to.

## Operating Context

- Picked from the toolbar popup (Original, Light, Dark) or cycled with Alt+Shift+L (changeable at `chrome://extensions/shortcuts`).
- The toolbar icon shows L or D on sites with a saved mode. Saved sites can be reviewed and forgotten in the popup.
- Saved modes sync to Chrome on other computers signed in with the same Google Account.
- Installed today with Developer mode and Load unpacked; there is no Chrome Web Store listing.

## Capabilities and Constraints

- One mode per host name: `www.` and the port are ignored; other subdomains are separate.
- Inverted mode does not flip CSS background images, shows `<canvas>` content as it is, and only changes the top page, not embedded frames.
- Chrome's own pages and the Web Store can't be changed.
- Up to 512 saved sites (Chrome sync storage limit).
- Undecided: the public GitHub repository URL. The landing page uses a placeholder until it exists.

## Brand Commitments

- Name: Light Switch.
- Existing icons in `icons/` (16, 32, 48, 128 px PNG).
- Popup voice: short, plain sentences ("Showing the site as it is.").

## Evidence on Hand

- Icons in `icons/`, README.md, the extension itself.
- No users, ratings, reviews, testimonials, press, download counts or store listing. Do not invent any.

## Product Principles

1. Do the least that works: leave a page alone when it already matches.
2. Respect the site: prefer its own theme over a filter.
3. Set once, forget it: the choice belongs to the site and comes back every visit.
4. Stay out of the way: no account, no settings page, a three-way choice.
