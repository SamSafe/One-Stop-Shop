# Lotus Canadian configurator offers

The December 2, 2026 capture adds every version the public Canadian Lotus
configurator lists: five Emira versions, the Emeya and three Eletre versions.
Before this import Lotus had only NRCan rating variants (2026 and 2027 Eletre S
and R).

## Sources

All are anonymous public GET requests the Canadian configurator and model pages
make themselves. No account, test-drive form, reservation or quote is used.

- [Canadian product feed](https://configurator.prd.configurator.eu.lotuscars.com/products/products/CA).
  A Canadian version is a product alternative tagged `MHP_CA_MARKET` with one
  MHP version code (such as `MHP_EMIRA_TURBO_SE`) and a listed name
  (`meta.filterName`). The Evija appears without a Canadian version and is not
  represented.
- Version pricing, `GET /ruler/pricing/<product>/CA/<version code>` on the same
  host, the request behind each "From $…" version card. It returns one CAD amount
  in three identical fields. The Emeya request returns HTTP 500, so the Emeya has
  no price.
- The [Canadian Eletre lineup page](https://www.lotuscars.com/en-CA/eletre/models).
  It shows the Eletre prices as "From … CAD" with footnote (1): “Lotus Cars
  reserves the right to revise prices in the future due to, but not limited to
  availability of materials, delivery costs, inflation and changes in (local)
  taxes. The final price of the vehicle depends on the chosen model, options,
  specifications and taxes.” Its Eletre prices must match the configurator's.

| Model  | Version              | Version code                  | Configurator “From” CAD |
| ------ | -------------------- | ----------------------------- | ----------------------: |
| Emira  | 420 Sport            | `MHP_EMIRA_420SPORT`          |                 168,500 |
| Emira  | Turbo SE             | `MHP_EMIRA_TURBO_SE`          |                 146,900 |
| Emira  | Turbo SE Racing Line | `MHP_EMIRA_LINE`              |                 150,900 |
| Emira  | V6 SE                | `MHP_EMIRA_V6SE`              |                 154,900 |
| Emira  | V6 SE Racing Line    | `MHP_EMIRA_V6LINE`            |                 158,900 |
| Emeya  | Emeya                | `MHP_EMEYA_R_PACK`            |                    none |
| Eletre | Eletre               | `MHP_ELETRE_BASE_NEW_CA`      |                 119,900 |
| Eletre | Sport                | `MHP_ELETRE_600_SPORT_NEW_CA` |                 139,900 |
| Eletre | Touring              | `MHP_ELETRE_600_TOUR_NEW_CA`  |                 129,900 |

The feed lists the Emeya as “EMEYA”; its configurator card reads “EMEYA R” and its
code names an R pack. The catalog keeps the listed name and records the code.

## What stays unknown

- **Price basis.** Lotus never says whether the “From” prices are MSRP or whether
  they include freight, PDI or other fees. The catalog's price field is base MSRP
  before destination, so these amounts are kept in each version's price note and
  `msrpCad` stays null. The importer stops for review if footnote (1) starts to
  mention MSRP, destination, freight or PDI. A Canadian Eletre launch release on
  Lotus Tech's investor site was refused (HTTP 403) and was not retried.
- **Model year.** No reviewed source names one, so every version is a
  `manufacturer-offer` with `year: null`. The NRCan Eletre S and R names do not
  match the Canadian Eletre, Touring and Sport versions, so no rating is joined.
- **Body style and specifications.** The Eletre is an SUV per its page metadata,
  and the Eletre and Emeya pages say “all-electric” and “fully electric”. The Emira
  is a “sports car” and the Emeya a “Hyper-GT”, so their body styles stay “Not
  verified”. The Emira's fuel is recorded as gasoline from the configurator's
  turbocharged four-cylinder and supercharged V6 highlights. Drivetrain, seating,
  dimensions and cargo are not published per Canadian version. The configurator's
  highlight figures (power, acceleration, range) are not year-qualified and are
  not copied.
- **Options and stock.** Equipment, dealer stock and order acceptance are not
  reconciled.

## Refresh

Run `npm run catalog:sync:lotus`. It captures the feed, one pricing request per
version and the Eletre lineup page. It requires HTTP 200 for the feed and page,
reviewed product types, one Canadian version code per version, consistent CAD
price fields and matching Eletre prices. It refuses a refresh that is older than
the snapshot or that loses a listed version or a price, and it stops on HTTP 403
or 429 rather than working around them. `-- --offline` rebuilds the snapshot
exactly from the checksummed raw captures in the ignored `data/raw/lotus`.
Ordinary builds use the tracked snapshot and never contact Lotus.
