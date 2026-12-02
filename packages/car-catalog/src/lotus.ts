import { metricDefinitions, validateCatalog } from './schema';
import type { Car, Catalog, Fact, Source } from './schema';
import { lotusProfiles } from './lotus-import';
import type { LotusSnapshot } from './lotus-import';

const sources = {
  feed: 'lotus-ca-configurator-products',
  pricing: 'lotus-ca-configurator-pricing',
  footnote: 'lotus-ca-eletre-lineup-price-footnote',
} as const;
export const lotusRecordId = (versionCode: string) =>
  `lotus-ca-${versionCode.replace(/^MHP_/, '').toLowerCase().replaceAll('_', '-')}`;

const cad = (n: number) => `$${n.toLocaleString('en-CA')}`;
const yearNote =
  'The Canadian configurator feed and pricing responses carry no model year, and no reviewed Lotus page names one for this version. Confirm the model year and exact vehicle with a Lotus retailer.';

export function addLotusOffers(base: Catalog, snapshot: LotusSnapshot): Catalog {
  const on = snapshot.retrievedAt.slice(0, 10);
  const added: Source[] = [
    {
      id: sources.feed,
      publisher: 'Lotus Cars',
      title: 'Lotus Canadian configurator product feed',
      url: snapshot.productsFeed.url,
      reviewedAt: on,
      publishedAt: null,
      locator:
        'The public feed the Canadian configurator loads. Each Canadian version is a product alternative tagged MHP_CA_MARKET with one MHP version code and its listed name (meta.filterName).',
    },
    {
      id: sources.pricing,
      publisher: 'Lotus Cars',
      title: 'Lotus Canadian configurator version pricing',
      url: snapshot.versions[0]!.pricing.url,
      reviewedAt: on,
      publishedAt: null,
      locator:
        'GET /ruler/pricing/<product>/CA/<version code>, the request the Canadian configurator makes for each version card. The configurator shows the CAD amount as "From $…" without saying whether it is MSRP or which fees it includes.',
    },
    {
      id: sources.footnote,
      publisher: 'Lotus Cars',
      title: 'Lotus Eletre Canadian lineup price footnote',
      url: snapshot.priceNotePage.url,
      reviewedAt: on,
      publishedAt: null,
      locator: `Footnote (1) on the "From … CAD" prices: "${snapshot.priceFootnote}"`.slice(
        0,
        1000,
      ),
    },
  ];
  const cars: Car[] = lotusProfiles(snapshot).map((p) => {
    const facts = Object.fromEntries(
      Object.keys(metricDefinitions).map((key) => [
        key,
        {
          value: null,
          source: null,
          note: 'Not verified for this Canadian version and an exact model year. Configurator highlight figures (power, acceleration, range) are not year-qualified and are not substituted.',
        } satisfies Fact,
      ]),
    ) as Car['facts'];
    facts.msrpCad = {
      value: null,
      source: null,
      note:
        p.fromPriceCad === null
          ? 'The Canadian configurator publishes no price for this version (its pricing request returned an error). Request a base MSRP from a Lotus retailer.'
          : `The Canadian configurator shows this version “From ${cad(p.fromPriceCad)}” (CAD). Lotus does not say whether that is MSRP or whether it includes freight, PDI or other fees, so it is not recorded as base MSRP. Confirm the price basis with a Lotus retailer.`,
    };
    return {
      id: lotusRecordId(p.versionCode),
      make: 'Lotus',
      model: p.model,
      trim: p.trim,
      year: null,
      modelYearNote: yearNote,
      market: 'CA',
      bodyStyle: p.bodyStyle,
      fuel: p.fuel,
      drivetrain: 'Not verified',
      recordKind: 'manufacturer-offer',
      variant: `Configurator version ${p.versionCode} (listed as “${p.listedName}”)`,
      availability: {
        status: 'manufacturer-listed',
        checkedAt: on,
        source: sources.feed,
        note: 'Listed for the Canadian market in the public configurator feed. Current dealer stock, model year and order acceptance remain unverified.',
      },
      sourceIds: [sources.feed, sources.pricing, sources.footnote],
      facts,
    };
  });
  return validateCatalog({
    ...base,
    reviewedAt: on > base.reviewedAt ? on : base.reviewedAt,
    cars: [...base.cars, ...cars],
    sources: [...base.sources, ...added],
  });
}

export function lotusReviewGaps(snapshot: LotusSnapshot) {
  const priced = snapshot.versions.filter((v) => v.fromPriceCad !== null).length;
  return [
    {
      brand: 'Lotus',
      field: 'scope',
      reason: `${snapshot.versions.length} versions listed by the Canadian configurator are represented as manufacturer offers. ${snapshot.unlistedProducts.length ? `${snapshot.unlistedProducts.join(', ')} appears in the feed without a Canadian version and is not represented. ` : ''}Optional equipment, dealer stock and older new inventory remain unreconciled.`,
    },
    {
      brand: 'Lotus',
      field: 'price-basis',
      reason: `The configurator shows a “From” CAD price for ${priced} of ${snapshot.versions.length} versions, but Lotus does not say whether it is MSRP or what fees it includes, so no base MSRP is recorded. A Lotus statement of the Canadian price basis would allow these prices to be used.`,
    },
    {
      brand: 'Lotus',
      field: 'model-year',
      reason:
        'No reviewed Lotus source names a model year for the Canadian versions. NRCan rates 2026 and 2027 Eletre S and R variants, whose names do not match the Canadian Eletre, Touring and Sport versions, so no rating is joined.',
    },
    {
      brand: 'Lotus',
      field: 'technical-specifications',
      reason:
        'Drivetrain, seating, dimensions and cargo are not published per Canadian version in the reviewed sources. Configurator highlight figures are not year-qualified and are not substituted. Emira and Emeya body styles are not stated in these sources.',
    },
  ];
}
