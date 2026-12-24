# PDG history

> In Particle Playground this app's data is built from the site's databases:
> `uv run python -m playground.build apps pdg-history`. Where the text below speaks of downloading
> or of `tools/raw/`, it describes the copy in the exhibition, where the app was first made.
>
> The app has no data file of its own here. The page asks the site for the list of identifiers and the report
> card's statistics as it starts (`/api/pdg-history/index`, `/api/pdg-history/stats`), and for what stands under a
> particle or section when it is first shown (`/api/pdg-history/entry/<root>`, read straight from the PDG's file).
> So this copy needs the site running and does not work opened as a file from disk; the exhibition's copy still does.

Every value in the Particle Data Group's *Review of Particle Physics*, edition by edition
(1958 to 2026), drawn on a blackboard: the value and error each edition printed, the
measurements of the 2026 Listings at their year of publication, and a report card on how
often the old error bars held. Two more ways in: "ideogram" lays the measurements used for
the 2026 value side by side (with a list of the 174 values printed with a scale factor of 2
or more on the report card), and "searches" lists the 158 entries with ten or more
published limits.

It asks the site for the list of 21,572 identifiers and the statistics, and on demand for what stands
under one particle or section (460 of them).

## Files

- `core.js`: the engine, free of drawing. Series across editions, unit conversion, stored
  powers of ten, breaks, pulls, names, search, the report card, the ideogram's numbers,
  and the test of a printed text against its stored number.
- `app.js`, `style.css`, `index.html`: the board. It has two looks, chalkboard (the default) and plain type on paper;
  the tray button switches, and the choice is kept in the browser's local storage as `pdg-history-look`.
- `tools/bake.py`: packs the PDG's SQLite file. `python3 -I tools/bake.py /path/to/pdgall-2026.0.sqlite /path/to/apps.sqlite`.
  It writes the list of identifiers as the tables `pdg_history_node` and `_info` in the site's `data/apps.sqlite`,
  and for the tools below the list and every particle and section into the site's work folder
  (`data/work/pdg-history-index.json` and `pdg-history-entries.json`, not served), the entries made by the
  function the site answers the page with (`playground/history.py`).
- `tools/stats.mjs`: runs the engine over everything and writes `data/work/pdg-history-stats.json`. `node tools/stats.mjs`
- `tools/tables.py`: stores those statistics as the tables `pdg_history_*` in the site's `data/apps.sqlite`.
- `tools/check.mjs`: checks the engine against values read off the database. `node tools/check.mjs`
- `tools/load.mjs`: loads data and engine into Node for the scripts above.

To rebuild for a new edition: download `pdgall-<year>.0.sqlite` from
https://pdg.lbl.gov/2026/api/index.html (the "all" file is the one with earlier editions),
then run `bake.py`, `stats.mjs`, `tables.py` and `check.mjs` in that order (`uv run python -m playground.build apps pdg-history` runs the first three). `check.mjs` has the 2026
values written in, so its expectations need the new numbers.

## What is done to the numbers

Nothing is fitted or averaged. Five things are decided by rule in `core.js`, and the page
says so wherever they apply:

1. Rows of one identifier become series: Summary Table, Listings average, Listings fit.
   When an edition has two rows of one kind (normal and inverted ordering of Δm²32), each
   goes to the series it continues best, by value and by the words of its comment.
2. Units are converted to the latest one (GeV to MeV and the like). Where the stored
   number and its error jump together by a clean power of ten, the earlier editions are
   rescaled.
3. A step counts as a change of meaning, not a move, when each value lies more than 20 of
   the other's error bars away, or when the value leaves its old error bar by more than 8
   while its own error grows more than fivefold. Such steps are left out of the report card.
4. The ideogram view takes the measurements marked as used in an average or fit that carry
   a value and an error, draws one Gaussian each with area in proportion to 1/error (the
   upper error above the value, the lower below), and sums (x − book)²/error² with the
   error on the side facing the book's value. No correlations and none of the Review's
   cuts, so √(χ²/(N−1)) need not equal the printed S. Where an entry prints several values
   in one edition, a measurement whose comment names a word of another value's comment
   (four letters or more) and none of this one's is left out.
5. A printed text is compared with its stored number. Where they differ by a clean power of
   ten the page says so and draws the stored number. In the 2026 Summary Tables this
   happens four times: the electric dipole moments of e, p and n, and the ν magnetic moment.

## Source and licence

F. Takahashi et al. (Particle Data Group), Int. J. Mod. Phys. A 41, 2630011 (2026), data
file `pdgall-2026.0.sqlite` (release of 2026-05-30), CC BY 4.0. Not a PDG product. The PDG
asks that items taken from its database be checked against the Review before use in a
publication.
