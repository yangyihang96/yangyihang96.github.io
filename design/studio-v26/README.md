# Portfolio v26 — small fixes

Release version: `portfolio-v26-20261229`. Base revision: `9b07c40`. The layout, career facts, résumé files, portrait and equipment illustrations are unchanged.

- **Manufacturer links.** Philips removed the V60 quick reference guide and the Affiniti brochure from their old addresses. The Affiniti link now opens the same brochure in the Philips document library; the V60 link opens the V60 product overview there.
- **Name.** The Chinese page now shows the Chinese name in the header, the hero and the footer (`brandName` and `fullName` in `content/profile.json`). The hero name is sized to its own column, so it stays on one line at every width.
- **Equipment panels.** The heading is the device type and the maker is the line below it. Four panels used to share the heading "Philips Healthcare".
- **Language switch.** The first visible line of the main content stays where it is on screen, and switching back returns to the same spot. At the very end of the page the shorter language still ends sooner.
- **Menu.** "Digital tools" has no menu entry, so nothing is marked while it is being read. "Education" used to stay marked.
- **Icons and share card.** `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` and `assets/studio-v26/social-card.jpg` follow the v25 palette. The icon is the amber key of the main button. The card reuses the portrait and the equipment cut-outs. `assets/studio-v20/social-card.jpg` stays in place for links that were shared earlier.
