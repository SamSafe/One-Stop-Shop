# Canadian Land Rover sources

Last captured 2 January 2027 (UTC); first captured 26 October 2026.

42 visible factory derivatives across Defender, Discovery, Discovery Sport, Range Rover, Range Rover Sport, Velar and Evoque. Each product was resolved in the ordinary Canadian LIVE/CDA configurator, with no account, order or saved configuration. The Canadian build menu supplies the seven family roots. The reviewed production normalizer applies `HideRegisterCompatibility.PRODUCT`; raw compatibility alone incorrectly includes retired/hidden products.

16 records have literal manufacturer years: 14 Defender profiles for 2027, Discovery Sport and Evoque for 2026. The 13 Range Rover, 2 Discovery, 10 Sport and 1 Velar profiles are explicitly year-unverified offers. In October the Range Rover year came from its Canadian overview title, "Range Rover 2027"; by January the title no longer stated a year and no other Canadian page checked did, so those 13 years were withdrawn. Internal program codes are not model years.

All 42 prices are CAD PRODUCT.GROSS=NET base amounts. Configured summary totals, optional equipment, freight/delivery, luxury tax and RETAIL totals are excluded. Technical metrics remain unknown pending exact equipment and units reconciliation; OCTA descriptions and technical tables conflict on horsepower. Cargo and seating maxima do not establish standard equipment.

## Reproduction

`npm run catalog:sync:landrover -- --from-captures` consumes a reviewed `data/raw/landrover/derivative-review-manifest.json` and `research-manifest.json`. `--offline` reconstructs the committed DTO exactly. All consumed responses are checked against their SHA-256 receipts before parsing. Raw data is ignored. JSONP is parsed as bounded JSON, never executed. The builder moved from client 2.60.0 to 2.65.0 between captures. Its visibility rules (`HideRegister`, `HideRegisterCompatibility.PRODUCT`) were compared and are unchanged, but now live in `featureLists.js`, which is the pinned normalizer. The new client also supports a `ComingSoon` flag; no current product carries it. The importer verifies body/product coverage, exact selected identities, the reviewed normalizer hash, market, visible compatibility, one-day cohort and no disappearance of a previously accepted product or change to a different year. A year the source stops stating becomes unverified.

A live refresh intentionally requires a new reviewed capture cohort from the current Canadian build menu. Replaying old URLs is not a fresh lineup check. Raw capture helpers in the research cache are not a supported automated refresh API. If current roots or normalizer semantics change, review before accepting new data.

These are current factory offerings, not confirmed order acceptance or stock. National inventory, older new model years and additional equipment combinations remain open. This increment does not establish complete Canadian market coverage.
