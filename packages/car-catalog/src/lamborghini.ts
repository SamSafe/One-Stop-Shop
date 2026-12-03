import { metricDefinitions, validateCatalog } from './schema';
import type { Car, Catalog, Fact, Source } from './schema';
import {
  lamborghiniIntroUrl,
  lamborghiniModelUrl,
  lamborghiniProfiles,
} from './lamborghini-import';
import type { LamborghiniSnapshot } from './lamborghini-import';

const contextSource = 'lamborghini-ca-configurator-build-context';
export const lamborghiniRecordId = (carlineKey: string) =>
  `lamborghini-ca-${carlineKey.toLowerCase()}`;

export function addLamborghiniRetail(base: Catalog, snapshot: LamborghiniSnapshot): Catalog {
  const on = snapshot.retrievedAt.slice(0, 10);
  const sources: Source[] = [
    {
      id: contextSource,
      publisher: 'Automobili Lamborghini',
      title: 'Lamborghini Canadian configurator model hierarchy',
      url: lamborghiniIntroUrl,
      reviewedAt: on,
      publishedAt: null,
      locator:
        'Opening the Canada (English) configurator loads its build context (country ca, part GZCAZCA). Its model hierarchy lists each carline with an explicit modelYear property, model code and model id. The Canadian price list is configured, but the public configurator shows no price; price summaries are documents for dealers.',
    },
  ];
  const cars: Car[] = lamborghiniProfiles(snapshot).map((p) => {
    const facts = Object.fromEntries(
      Object.keys(metricDefinitions).map((key) => [
        key,
        {
          value: null,
          source: null,
          note: 'Not verified for this Canadian carline and model year. Configurator highlight figures (power, top speed, acceleration) and US EPA estimates are not Canadian-rated facts and are not substituted.',
        } satisfies Fact,
      ]),
    ) as Car['facts'];
    facts.msrpCad.note =
      'The public Canadian configurator shows no price. Lamborghini sends price summaries only to dealers, describing them as suggested retail prices that exclude transport and delivery and other fees. Request a quote from a Lamborghini dealer.';
    return {
      id: lamborghiniRecordId(p.carlineKey),
      make: 'Lamborghini',
      model: p.model,
      trim: p.trim,
      year: p.modelYear,
      market: 'CA',
      recordKind: 'retail-trim',
      bodyStyle: p.bodyStyle,
      fuel: p.fuel,
      drivetrain: 'Not verified',
      variant: `Canadian configurator carline ${p.carlineKey} · equipment and price unverified`,
      manufacturerConfiguration: {
        id: p.modelId,
        code: [p.modelCode, ...p.modelExtensions].join('/'),
        transmission: 'Not verified',
        specificationsUrl: lamborghiniModelUrl(p.groupKey, p.carlineKey),
      },
      availability: p.notYetOffered
        ? {
            status: 'announced',
            checkedAt: on,
            source: contextSource,
            note: `In the Canadian configurator as a ${p.modelYear} carline, but its consumption note reads “The vehicle is not yet offered for sale”. That note cites a European directive, so Canadian order acceptance and delivery timing are unconfirmed. Ask a Lamborghini dealer.`,
          }
        : {
            status: 'manufacturer-listed',
            checkedAt: on,
            source: contextSource,
            note: `Listed in the public Canadian configurator as a ${p.modelYear} carline. Dealer stock, allocation and order acceptance remain unverified.`,
          },
      sourceIds: [contextSource],
      facts,
    };
  });
  return validateCatalog({
    ...base,
    reviewedAt: on > base.reviewedAt ? on : base.reviewedAt,
    sources: [...base.sources, ...sources],
    cars: [...base.cars, ...cars],
  });
}

export function lamborghiniReviewGaps(snapshot: LamborghiniSnapshot) {
  const announced = snapshot.carlines.filter((c) => c.notYetOffered).map((c) => c.name);
  return [
    {
      brand: 'Lamborghini',
      field: 'scope',
      reason: `${snapshot.carlines.length} carlines in the Canadian configurator are represented with their stated model years.${announced.length ? ` ${announced.join(', ')} are marked not yet offered for sale and are recorded as announced.` : ''}${snapshot.consumptionOnlyCarlines.length ? ` ${snapshot.consumptionOnlyCarlines.join(', ')} appears only as a consumption note with no carline and is not represented.` : ''} Dealer stock, older new inventory and Ad Personam equipment remain open.`,
    },
    {
      brand: 'Lamborghini',
      field: 'price',
      reason:
        'The public Canadian configurator shows no price. A Canadian retail price list exists, but its summaries go only to dealers, so no base MSRP is recorded.',
    },
    {
      brand: 'Lamborghini',
      field: 'government-rating',
      reason:
        'NRCan rates a 2027 Urus SE and a 2027 Temerario Coupe. No Canadian engine, transmission or drivetrain evidence was captured to confirm those joins, so no rating is attached to these carlines.',
    },
    {
      brand: 'Lamborghini',
      field: 'technical-specifications',
      reason:
        'Drivetrain, seating, dimensions and cargo are not captured per Canadian carline. Plug-in hybrid fuel follows the NRCan ratings for each family. Body style is recorded only for the Urus, which NRCan classes as a sport utility vehicle.',
    },
  ];
}
