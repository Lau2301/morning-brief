# Morning Brief

A small mobile-first demo that turns five months of greenhouse data into a
2019/20 cherry-tomato "morning brief": pick a team and a day, and a handful
of rules flag what changed versus the previous three days. Up to three cards
per day, each with the real numbers, a small chart, and Act / Dismiss /
Not useful buttons. No AI, no API calls — everything runs in the browser from
precomputed JSON.

## Data credit

Greenhouse data from the **Autonomous Greenhouse Challenge, 2nd edition
(2019/20)**:

> Hemming, S.; de Zwart, H.F.; Elings, A.; Petropoulou, A.; Righini, I. (2020).
> 3rd Autonomous Greenhouse Challenge: Online Challenge Lettuce Images.
> 4TU.ResearchData. DOI: [10.4121/uuid:88d22c60-21b3-4ea8-90db-20249a5be2a7](https://doi.org/10.4121/uuid:88d22c60-21b3-4ea8-90db-20249a5be2a7).
> Licence CC0.

The raw CSVs are not included in this repo. To regenerate the per-team JSON:

1. Download the archive from the DOI above.
2. Unzip into `./data/` so that the structure is
   `data/AICU/`, `data/Automatoes/`, `data/Digilog/`, `data/IUACAAS/`,
   `data/TheAutomators/`, `data/Reference/`, `data/Weather/Weather.csv`,
   `data/ReadMe.pdf`.
3. Run `npm run aggregate` to write `public/aggregates/{team}.json`.

See `DATA.md` for a cross-check of the archive against the ReadMe.pdf and
notes on quirks (header spacing, missing-data rates, GrodanSens 26-May
cutoff, no timezone in the source docs).

## Local dev

```sh
npm install
npm run dev     # http://localhost:5173/morning-brief/
```

Rules and their thresholds live in `src/rules.js` — one config object at the
top plus one small function per rule.

## Deploy

`npm run build` writes a static site to `dist/`. The repo ships with a
GitHub Actions workflow that publishes `dist/` to GitHub Pages under
`/morning-brief/`.
