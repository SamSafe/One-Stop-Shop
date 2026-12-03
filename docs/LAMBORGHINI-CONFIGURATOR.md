# Lamborghini Canadian configurator carlines

The capture on 3 December 2026 (UTC) adds every carline in the public Canadian
Lamborghini configurator, each with the model year the configurator states.
Before this import Lamborghini had only NRCan rating variants.

## Source

The importer opens the public
[Canada (English) configurator](https://configurator.lamborghini.com/configurator/intro?loungeMode=false&lang=eng&country=ca)
in a browser and records the Canadian build context that the page loads
(`/rest/1/LIVE/lcc/default/ca/buildcountrycontext`). It does not call that
address itself, and it records the address without the run-time query
parameters the page adds. No account, contact form or dealer request is used.

The build context names country `ca`, build country `GZCAZCA` and price list
`Canada-CAD-retail`. Its model hierarchy lists three families. Each carline has
an explicit `modelYear` property, which must agree with the year at the end of
its carline key and model id.

| Model     | Trim                 | Carline          | Model code       | Year | Status              |
| --------- | -------------------- | ---------------- | ---------------- | ---: | ------------------- |
| Temerario | Spyder               | `MBV-23127-2027` | `ZC70L1`         | 2027 | announced           |
| Temerario | Temerario            | `MBV-20007-2027` | `ZC30L1`         | 2027 | manufacturer-listed |
| Revuelto  | SV                   | `MBV-21717-2027` | `ZM3JK1`         | 2027 | announced           |
| Revuelto  | Revuelto             | `MBV-21707-2027` | `ZM30K1`         | 2027 | announced           |
| Urus      | SE Performante       | `MBV-24727-2027` | `ZL20MA`         | 2027 | announced           |
| Urus      | SE                   | `MBV-24717-2027` | `ZL30MA`         | 2027 | manufacturer-listed |
| Urus      | SE Tettonero Capsule | `MBV-24817-2027` | `ZL30MA/MAGS04U` | 2027 | manufacturer-listed |

Four carlines carry the consumption note “The vehicle is not yet offered for
sale and is therefore not subject to Directive 1999/94/EC”. That note cites a
European directive, so it does not settle Canadian order timing, but the
catalog records those carlines as `announced` rather than listed. The other
three carry US EPA estimates instead.

A 2026 Revuelto (`MBV-21706-2026`) appears only as a consumption note with no
carline, so it is not represented.

## What stays unknown

- **Price.** The configurator shows no price. A Canadian retail price list is
  configured, but its price summaries are sent only to dealers. Their disclaimer
  calls them suggested retail prices that exclude transport and delivery and
  other fees. `msrpCad` stays null.
- **Government ratings.** NRCan rates a 2027 Urus SE and a 2027 Temerario
  Coupe. No Canadian engine, transmission or drivetrain evidence was captured to
  confirm those joins, so none is attached.
- **Specifications.** Fuel is plug-in hybrid for all three families, following
  their NRCan ratings. Body style is recorded only for the Urus, which NRCan
  classes as a sport utility vehicle. Drivetrain, seating, dimensions and cargo
  are not captured. The configurator's power and acceleration highlights and US
  EPA estimates are not copied.
- **Stock.** Dealer stock, allocation, older new inventory and Ad Personam
  equipment are not reconciled.

## Refresh

Run `npm run catalog:sync:lamborghini`. It runs
`scripts/capture-lamborghini.mjs` (Playwright Chromium), then rebuilds the
snapshot. It requires the Canadian build country and price list, reviewed
families, agreeing model years and no dealer-only carlines. It refuses a
refresh that is older than the snapshot or that loses a carline without a newer
model year of it. It stops if the page is refused with HTTP 403 or 429 rather
than working around it. `node --import tsx scripts/sync-lamborghini.ts --offline` rebuilds the snapshot exactly from the
checksummed capture in the ignored `data/raw/lamborghini`. Ordinary builds use
the tracked snapshot and never contact Lamborghini.
