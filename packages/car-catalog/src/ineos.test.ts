import { describe, expect, it } from 'vitest';
import data from '../data/manufacturers/ineos.json';
import { catalog, retailCatalog } from './index';
import {
  ineosDictionaryValue,
  ineosMsrpBasis,
  ineosNoRegression,
  ineosProducts,
  ineosProfiles,
  ineosTrimName,
  validateIneosSnapshot,
} from './ineos-import';
import { addIneosOffers, ineosReviewGaps } from './ineos';

const snapshot = validateIneosSnapshot(data);
const cars = catalog.cars.filter((c) => c.make === 'INEOS' && c.recordKind !== 'government-rating');

const alternative = (id: string, trim: string, price: number, year = 'OMH') => ({
  id,
  config: ['Z_CLASSIFICATION>GAA', `Z_MODEL_YEAR>${year}`, `Z_TRIM_LEVELS>${trim}`],
  sortOrder: 1,
  meta: { vehicleImage: 'trim.png' },
  pricing: { currency: 'CAD', wholeSalePrice: price },
});
function feed(
  overrides: Record<string, unknown> = {},
  alternatives = [alternative('BASE', '_X_', 97490), alternative('PPV', 'PPV', 107995)],
) {
  return JSON.stringify([
    {
      id: 'G01E',
      modelCode: 'SW-27',
      defaultConfig: [],
      productAlternatives: alternatives,
      isAuthorizedOnly: false,
      sortOrder: 1,
      meta: {},
      pricing: { currency: 'CAD', wholeSalePrice: 97490 },
      ...overrides,
    },
  ]);
}
const dictionary = (content: string) =>
  JSON.stringify({
    data: {
      search: {
        results: [
          {
            key: { value: 'Grenadier.Checkout.CarConfigurator.Landing.Disclaimer' },
            content: { value: content },
          },
        ],
      },
    },
  });
const footnote =
  '<p>&sect; Figures vary.</p><p>&dagger; The price shown is the Manufacturer&rsquo;s Suggested Retail Price (MSRP). MSRP listed excludes destination fee, license, insurance, registration, sales tax and any optional selected features that require a separate cost for dealer ordering plus the cost of labor to install. The retailing dealer sets the actual price.</p>';

describe('INEOS Canadian configurator offers', () => {
  it('represents every listed Canadian version with its configurator MSRP', () => {
    expect(snapshot.models.map((m) => [m.productId, m.name])).toEqual([
      ['G01E', 'Station Wagon'],
      ['G09E', 'Quartermaster'],
    ]);
    expect(ineosProfiles(snapshot)).toHaveLength(6);
    expect(cars.map((c) => [c.id, c.model, c.trim, c.facts.msrpCad.value])).toEqual([
      ['ineos-ca-g01e-base', 'Grenadier Station Wagon', 'Grenadier', 97490],
      ['ineos-ca-g01e-ppv', 'Grenadier Station Wagon', 'Trialmaster Edition', 107995],
      ['ineos-ca-g01e-pps', 'Grenadier Station Wagon', 'Fieldmaster Edition', 107995],
      ['ineos-ca-g09e-base', 'Grenadier Quartermaster', 'Quartermaster', 97490],
      ['ineos-ca-g09e-ppv', 'Grenadier Quartermaster', 'Trialmaster Edition', 107995],
      ['ineos-ca-g09e-pps', 'Grenadier Quartermaster', 'Fieldmaster Edition', 107995],
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(/"(?:vin|headers|cookie|email|account)"/i);
  });

  it('keeps model year, drivetrain and unpublished specifications unknown', () => {
    expect(retailCatalog.cars.filter((c) => c.make === 'INEOS')).toHaveLength(0);
    for (const car of cars) {
      expect(car.year).toBeNull();
      expect(car.recordKind).toBe('manufacturer-offer');
      expect(car.modelYearNote).toContain('no published text names the model year');
      expect(car.drivetrain).toBe('Not verified');
      expect(car.governmentRating).toBeUndefined();
      expect(car.publishedPrice).toBeUndefined();
      expect(car.availability.status).toBe('manufacturer-listed');
      expect(car.facts.msrpCad.note).toContain('Excludes destination');
      const known = car.model.endsWith('Station Wagon') ? ['msrpCad', 'seats'] : ['msrpCad'];
      for (const [key, fact] of Object.entries(car.facts))
        expect(fact.value === null).toBe(!known.includes(key));
    }
    expect(cars.filter((c) => c.bodyStyle === 'Pickup').map((c) => c.model)).toEqual(
      Array(3).fill('Grenadier Quartermaster'),
    );
    expect(cars.find((c) => c.id === 'ineos-ca-g01e-base')!.facts.seats.value).toBe(5);
    expect(ineosReviewGaps(snapshot).map((g) => g.field)).toEqual([
      'scope',
      'model-year',
      'technical-specifications',
    ]);
  });

  it('parses versions and rejects authorization, other currencies and mixed year codes', () => {
    expect(ineosProducts(feed())).toEqual([
      {
        productId: 'G01E',
        modelCode: 'SW-27',
        modelYearCode: 'OMH',
        alternatives: [
          { alternativeId: 'BASE', trimCode: '_X_', modelYearCode: 'OMH', msrpCad: 97490 },
          { alternativeId: 'PPV', trimCode: 'PPV', modelYearCode: 'OMH', msrpCad: 107995 },
        ],
      },
    ]);
    expect(() => ineosProducts(feed({ isAuthorizedOnly: true }))).toThrow(/authorization/);
    expect(() =>
      ineosProducts(feed({ pricing: { currency: 'USD', wholeSalePrice: 97490 } })),
    ).toThrow(/CAD/);
    expect(() =>
      ineosProducts(
        feed({}, [alternative('BASE', '_X_', 97490), alternative('PPV', 'PPV', 107995, 'OMG')]),
      ),
    ).toThrow(/model-year codes/);
    expect(() =>
      ineosProducts(feed({ pricing: { currency: 'CAD', wholeSalePrice: 90000 } })),
    ).toThrow(/starting price/);
    expect(() =>
      ineosProducts(
        feed({}, [alternative('BASE', '_X_', 97490), alternative('BASE', 'PPV', 107995)]),
      ),
    ).toThrow(/repeats/);
  });

  it('reads names from the page dictionary and requires exactly one value', () => {
    const html =
      '<script>{"Grenadier.Checkout.CarConfigurator.Option.Name.G01E.Z_TRIM_LEVELS.PPV":"Trialmaster \\u0022Edition\\u0022"}</script>';
    expect(ineosTrimName(html, 'G01E', 'PPV')).toBe('Trialmaster "Edition"');
    expect(() => ineosTrimName(html, 'G01E', 'PPS')).toThrow(/missing or ambiguous/);
    const twice =
      '"Grenadier.Checkout.CarConfigurator.Model.Name.G01E":"A" "Grenadier.Checkout.CarConfigurator.Model.Name.G01E":"B"';
    expect(() =>
      ineosDictionaryValue(twice, 'Grenadier.Checkout.CarConfigurator.Model.Name.G01E'),
    ).toThrow(/ambiguous/);
  });

  it('requires the footnote that defines the price as MSRP before destination', () => {
    expect(ineosMsrpBasis(dictionary(footnote))).toMatch(
      /^† The price shown is the Manufacturer’s Suggested Retail Price \(MSRP\)\. MSRP listed excludes destination fee.*install\.$/,
    );
    expect(() =>
      ineosMsrpBasis(
        dictionary(footnote.replace('excludes destination fee', 'includes destination')),
      ),
    ).toThrow(/MSRP basis changed/);
    expect(() => ineosMsrpBasis(dictionary('<p>No footnote</p>'))).toThrow(/MSRP basis changed/);
  });

  it('rejects changed sources and refreshes that lose a version', () => {
    expect(() =>
      validateIneosSnapshot({ ...data, productsFeed: { ...data.productsFeed, status: 403 } }),
    ).toThrow(/HTTP\/URL\/method/);
    expect(() =>
      validateIneosSnapshot({ ...data, retrievedAt: data.configuratorPage.capturedAt }),
    ).toThrow(/capture window/);
    const fewer = validateIneosSnapshot({
      ...data,
      retrievedAt: '2027-01-01T00:00:02.000Z',
      configuratorPage: { ...data.configuratorPage, capturedAt: '2027-01-01T00:00:00.000Z' },
      productsFeed: { ...data.productsFeed, capturedAt: '2027-01-01T00:00:01.000Z' },
      dictionary: { ...data.dictionary, capturedAt: '2027-01-01T00:00:02.000Z' },
      models: data.models.map((m) => ({ ...m, trims: m.trims.slice(0, 2) })),
    });
    expect(() => ineosNoRegression(snapshot, fewer)).toThrow(/lose a listed version/);
    expect(() => ineosNoRegression(fewer, snapshot)).toThrow(/older captures/);
    expect(() =>
      addIneosOffers(
        {
          schemaVersion: 1,
          reviewedAt: '2026-01-01',
          scope: 'test',
          pricingNote: 'test',
          cars: [],
          sources: [],
        },
        snapshot,
      ),
    ).not.toThrow();
  });
});
