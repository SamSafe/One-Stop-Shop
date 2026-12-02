import { metricDefinitions, validateCatalog } from './schema';
import type { Car, Catalog, Fact, Source } from './schema';
import { ineosProfiles } from './ineos-import';
import type { IneosSnapshot } from './ineos-import';

const sources = {
  configurator: 'ineos-ca-configurator-names',
  feed: 'ineos-ca-configurator-products',
  basis: 'ineos-ca-configurator-msrp-basis',
} as const;
export const ineosRecordId = (productId: string, alternativeId: string) =>
  `ineos-ca-${productId.toLowerCase()}-${alternativeId.toLowerCase()}`;

const yearNote = (code: string) =>
  `The Canadian configurator feed codes this version Z_MODEL_YEAR>${code}; no published text names the model year. Product codes and image names are not treated as a model year. Confirm the year and exact vehicle with an INEOS retailer.`;

export function addIneosOffers(base: Catalog, snapshot: IneosSnapshot): Catalog {
  const on = snapshot.retrievedAt.slice(0, 10);
  const added: Source[] = [
    {
      id: sources.configurator,
      publisher: 'INEOS Automotive',
      title: 'INEOS Grenadier Canadian vehicle configurator (model and version names)',
      url: snapshot.configuratorPage.url,
      reviewedAt: on,
      publishedAt: null,
      locator:
        'Delivery country Canada. Model names and version names come from the page dictionary keys Grenadier.Checkout.CarConfigurator.Model.Name.<product> and Option.Name.<product>.Z_TRIM_LEVELS.<code>.',
    },
    {
      id: sources.feed,
      publisher: 'INEOS Automotive',
      title: 'INEOS Grenadier Canadian configurator product feed',
      url: snapshot.productsFeed.url,
      reviewedAt: on,
      publishedAt: null,
      locator:
        'The public feed the Canadian configurator loads. Each product lists its versions (productAlternatives) with their trim-level code and CAD price; the configurator shows that price as MSRP with the † footnote.',
    },
    {
      id: sources.basis,
      publisher: 'INEOS Automotive',
      title: 'INEOS Grenadier Canadian configurator price footnote (en-CA dictionary)',
      url: snapshot.dictionary.url,
      reviewedAt: on,
      publishedAt: null,
      locator:
        `The site's anonymous GetHtmlDictionary query for en-CA, entry Grenadier.Checkout.CarConfigurator.Landing.Disclaimer: "${snapshot.msrpBasis}"`.slice(
          0,
          1000,
        ),
    },
  ];
  const cars: Car[] = ineosProfiles(snapshot).map((p) => {
    const facts = Object.fromEntries(
      Object.keys(metricDefinitions).map((key) => [
        key,
        {
          value: null,
          source: null,
          note: 'Not published for this exact Canadian version and model year in the reviewed sources. Combined consumption on the configurator page is given per vehicle name without a model year and is not substituted.',
        } satisfies Fact,
      ]),
    ) as Car['facts'];
    facts.msrpCad = {
      value: p.msrpCad,
      source: sources.feed,
      note: 'Canadian configurator MSRP for this version. Excludes destination, licence, insurance, registration, sales tax, optional features and dealer-installed accessories (per the configurator’s † footnote). Not assigned to a particular model year.',
    };
    const seats = /\b(\d+)-seater\b/.exec(p.description);
    if (seats)
      facts.seats = {
        value: Number(seats[1]),
        source: sources.configurator,
        note: `The Canadian configurator describes the ${p.model} as a ${seats[1]}-seater passenger vehicle.`,
      };
    const pickup = /pick-?ups?\b/i.test(p.description);
    return {
      id: ineosRecordId(p.productId, p.alternativeId),
      make: 'INEOS',
      model: `Grenadier ${p.model}`,
      trim: p.trim,
      year: null,
      modelYearNote: yearNote(p.modelYearCode),
      market: 'CA',
      bodyStyle: pickup ? 'Pickup' : 'SUV',
      fuel: 'Gasoline',
      drivetrain: 'Not verified',
      recordKind: 'manufacturer-offer',
      variant: `Factory product ${p.productId} (${p.modelCode}), version ${p.alternativeId}, trim code ${p.trimCode}`,
      availability: {
        status: 'manufacturer-listed',
        checkedAt: on,
        source: sources.feed,
        note: 'Listed for delivery country Canada in the public configurator, which says pre-configured vehicles are available at retailers and special orders take about 3–4 months. Current dealer stock, model year and order acceptance remain unverified.',
      },
      sourceIds: [sources.feed, sources.configurator, sources.basis],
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

export function ineosReviewGaps(snapshot: IneosSnapshot) {
  return [
    {
      brand: 'INEOS',
      field: 'scope',
      reason: `${ineosProfiles(snapshot).length} versions listed by the Canadian configurator are represented as manufacturer offers. Optional packs and equipment, dealer stock, and the 2026 Black Edition and other model-year 2026 variants in the NRCan ratings remain unreconciled.`,
    },
    {
      brand: 'INEOS',
      field: 'model-year',
      reason:
        'The configurator feed carries only a model-year code (Z_MODEL_YEAR>OMH) and product codes such as SW-27; no published text names the year. All current NRCan INEOS ratings are 2026, so these offers are not joined to a government rating.',
    },
    {
      brand: 'INEOS',
      field: 'technical-specifications',
      reason:
        'Drivetrain, engine, power, dimensions and cargo are not published per Canadian version in the reviewed sources. Combined consumption and CO₂ on the configurator page are per vehicle name without a model year and are not substituted.',
    },
  ];
}
