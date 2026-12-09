# One Stop Shop (OSS)

Canadian new-vehicle comparison tool (search, fit ranking, side-by-side comparison, energy costs,
test-drive journal) plus a Garage at `/garage` for owned vehicles and maintenance. Static React +
TypeScript + Vite app (`apps/oss`) with a validated, versioned catalog package (`packages/car-catalog`),
served by a dependency-free Node server. No database, accounts, analytics or secrets. External
publication is awaiting the user's approval (`docs/RELEASE-REPORT.md`). README is the overview.

## Run and test (Windows)

- Node 22 (`.nvmrc`; engines `>=22.12 <25`, so Node 25 is refused; with fnm set up, `cd` here switches).
  `npm ci`, then `npm run dev` → http://127.0.0.1:5173 (`/garage` for the Garage).
- Checks before calling a change done: `npm run check` (boundaries, Vitest, catalog validation, types, build)
  and `npm run format:check`. For UI changes also `npm run test:e2e` (Playwright, desktop and mobile on
  Chromium, Firefox, WebKit; heavy, so run one project with `--project` while iterating).
- Production server: `npm start` (port 8080) verifies `dist` against its checksum manifest first.

## Data rules (the point of the product)

- **Every number has an official source** (manufacturer Canadian configurators, NRCan fuel ratings), linked
  from the fact. Never estimate, interpolate or copy a figure from a review site.
- **Unknown stays unknown:** missing or conflicting facts are shown with their reason; a configuration missing
  data for an active priority stays unscored.
- Prices are CAD base MSRP before freight/PDI, fees and taxes; all-inclusive prices (e.g. Genesis) are
  labelled separately and never used as base MSRP. Metric Canadian units only.
- Catalog updates go through the importers: `npm run catalog:sync:<make>`, then `npm run validate:catalog`,
  `npm run catalog:coverage` and `npm run catalog:health`. Each make's quirks are in
  `docs/<MAKE>-CONFIGURATOR.md`; sources and refresh in `docs/CATALOG-SOURCES.md`.
- Some configurators (Stellantis brands) reject automated requests: respect that, don't work around it.

## Conventions

- `packages/car-catalog` never imports an application; `npm run check:boundaries` enforces it.
- Shortlists, reviews and Garage data stay in browser storage; reviews and the shortlist filter never go
  in share links. Search state lives in the URL.
- UI follows `docs/DESIGN-SYSTEM.md`; open questions in `docs/INTERFACE-REVIEW.md`.
- Deploying, publishing or packaging a release (`npm run package:release`, `docs/OPERATIONS.md`) needs the
  user's OK.
