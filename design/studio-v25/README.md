# Portfolio v25 — the equipment is the interface

Release version: `portfolio-v25-20261226`. Base revision: `b362523`. Career facts, résumé files, the portrait and the original equipment illustrations are unchanged.

## Changes

- The equipment section is the centrepiece. Seven devices, cut out of the existing illustrations, stand on the line between a blue wall and the page and act as the category tabs. The selected device grows and its name is marked in amber. The scope marks and their legend are unchanged in meaning.
- One flat palette taken from the equipment: panel blue, charcoal and key amber. Gradients, glows, frosted panels, the ECG trace, the "YH" tile and the 01/02/03 numbers are gone.
- Headings, names and dates use the narrow plate lettering already installed on the visitor's device (DIN Alternate or Bahnschrift, with system fallbacks). No web fonts are loaded.
- The three service projects share one comparison table on wide screens (CSS subgrid), with the outcome row tinted. They stack on small screens.
- Five section titles lost their full stop, and "Equipment" + "& training." became the single title "Equipment & training". The contact section is titled "Contact". The small labels above the headings and the hero's separate location line are no longer shown, because they repeated nearby text; they remain in `content/profile.json`. No other copy changed.
- The browser theme colour follows the header: `#94b5ca` in light mode and `#47667c` in dark mode. The contract tests hold the new values.

## Equipment cut-outs

`assets/studio-v25/*.webp` are the `assets/studio-v20/*-1536.webp` illustrations with the background removed: subject mask from Apple's Vision framework, holes filled, edge refined against the original pixels, then cropped and scaled. The devices themselves were not redrawn. The enlarged view still opens the original illustration, and the page still states that the illustrations are AI-generated and are not photographs or evidence of service visits.

## Vendored library

`assets/vendor/embla-carousel-8.6.0.umd.js` (MIT, licence alongside) drives the swipe row at 1120 px and below; it is inactive on wider screens, where all seven devices fit. It is served from this repository, needs no CSP change and is pinned by an SRI hash in `index.html`. The hash is static: when updating the file, update the hash as well, and the contract test will confirm that they match. If the file is missing, the row falls back to native horizontal scrolling.

## Checks

Run `python3 tools/sync_site_content.py` after every edit, because the browser refuses `styles.css` and `script.js` when their SRI hash is stale. Then run `node --test tests/site-contract.test.mjs`.

The four `tests/browser-*.cjs` tools were written for the earlier layout and have not been run against this version.
