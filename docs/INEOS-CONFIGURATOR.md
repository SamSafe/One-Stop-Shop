# INEOS Canadian configurator offers

The December 2, 2026 UTC capture (December 1 in Edmonton) adds every version the
public Canadian INEOS Grenadier configurator lists: the Station Wagon and the
Quartermaster pickup, each as the standard version, Trialmaster Edition and
Fieldmaster Edition. Before this import INEOS had only NRCan rating variants.

## Sources

All three are anonymous public requests the configurator itself makes. No
account, lead form, quotation or reservation is used.

- [Canadian configurator page](https://ineosgrenadier.com/en/ca/the-vehicle/vehicle-configurator)
  (delivery country Canada). Its page dictionary names each product
  (`Grenadier.Checkout.CarConfigurator.Model.Name.<product>`) and each trim-level
  code (`Option.Name.<product>.Z_TRIM_LEVELS.<code>`).
- [Canadian product feed](https://configurator.ineosgrenadier.net/products/products/CA).
  Each product lists its versions (`productAlternatives`) with one trim-level
  code, one model-year code and a CAD price.
- The site's `GetHtmlDictionary` GraphQL query for `en-CA`
  (`https://ineosgrenadier.com/api/graphql/v1`). Its
  `Grenadier.Checkout.CarConfigurator.Landing.Disclaimer` entry defines the
  configurator's † prices: “The price shown is the Manufacturer’s Suggested Retail
  Price (MSRP). MSRP listed excludes destination fee, license, insurance,
  registration, sales tax and any optional selected features…”

The feed's price field is named `wholeSalePrice`, but the configurator shows it
as “FROM $97,490.00†” and the model pages show “From $107,995.00†” for the two
editions, both under the MSRP footnote above. The importer requires that
footnote. If it stops saying MSRP excludes destination, the refresh fails for
review.

| Product | Version                           | Trim code | MSRP CAD |
| ------- | --------------------------------- | --------- | -------: |
| G01E    | Station Wagon                     | `_X_`     |   97,490 |
| G01E    | Station Wagon Trialmaster Edition | `PPV`     |  107,995 |
| G01E    | Station Wagon Fieldmaster Edition | `PPS`     |  107,995 |
| G09E    | Quartermaster                     | `_X_`     |   97,490 |
| G09E    | Quartermaster Trialmaster Edition | `PPV`     |  107,995 |
| G09E    | Quartermaster Fieldmaster Edition | `PPS`     |  107,995 |

## What stays unknown

- **Model year.** Every version carries the code `Z_MODEL_YEAR>OMH`. The product
  codes are SW-27 and Q-27 and the images are named `…_my27.png`, but no
  published text names the year. Under this catalog's rules a product code or
  image name is not a model year, so these are `manufacturer-offer` records with
  `year: null`. All current NRCan INEOS ratings are 2026, so no rating is joined.
- **Older 2026 stock.** NRCan rates 2026 Black Edition and Quartermaster Black
  variants, and the finance page advertises a 2026 Black Edition Station Wagon
  lease (“MSRP $108,190 including destination”). The configurator does not list
  a Black Edition. That price includes destination, so it is not used as base
  MSRP, and the 2026 variants remain an inventory gap.
- **Specifications.** Drivetrain, engine, power, dimensions and cargo are not
  published per Canadian version in these sources. The configurator page gives
  combined consumption and CO₂ per vehicle name without a model year; those are
  not copied. The Station Wagon's seat count (5) comes from its configurator
  description. Fuel is recorded as gasoline, matching every Canadian INEOS NRCan
  rating.
- **Options and stock.** Packs, optional equipment, dealer stock and order
  acceptance are not reconciled.

## Refresh

Run `npm run catalog:sync:ineos`. It captures the three sources, checks HTTP
status, URL and method, reconciles every version's trim and model-year code and
the product's starting price, requires a name for every product and trim code,
and refuses a refresh that loses a listed version or is older than the snapshot.
`-- --offline` rebuilds the snapshot exactly from the checksummed raw captures in
the ignored `data/raw/ineos`, keeping the original dates. Ordinary builds use the
tracked snapshot and never contact INEOS.
