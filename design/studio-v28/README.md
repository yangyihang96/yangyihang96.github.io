# Portfolio v28 — shorter project and tool notes

Release version: `portfolio-v28-20261229`. Base revision: `230f0c4`. The facts, dates and models, the résumé files, the images and the layout of the other sections are unchanged.

- **Service projects.** Each project now has two rows, "Work carried out" and "Outcome", as in the résumé. Context, responsibility and verification repeated the title or the work itself, so they are gone, and nothing is folded away any more.
- **Illustration note.** The note that the equipment pictures are AI-generated is given once, under the devices. The second sentence there and the copy in the footer are gone. The caption under the portrait stays, because it is about a different picture.
- **Digital tools.** Work tools come first and AI second, as in the résumé, with the same two sentences. One sentence and the source link replace the three rows about how this website is made.
- **Résumé wording.** The résumé used to be built from the website sentences, which have now become shorter. It keeps its own project text in `resume.projects` in `content/profile.json`, so a rebuild still gives the published résumé word for word, and a test checks that.
- **Clean-up.** The page has no disclosure widgets left, so their styles, script line and checks are removed.
