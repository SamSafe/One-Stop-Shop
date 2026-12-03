import { describe, expect, it } from 'vitest';
import data from '../data/manufacturers/lamborghini.json';
import { catalog, retailCatalog } from './index';
import {
  lamborghiniCarlines,
  lamborghiniNoRegression,
  lamborghiniNotForSale,
  validateLamborghiniSnapshot,
} from './lamborghini-import';
import { lamborghiniReviewGaps } from './lamborghini';

const snapshot = validateLamborghiniSnapshot(data);
const cars = catalog.cars.filter(
  (c) => c.make === 'Lamborghini' && c.recordKind !== 'government-rating',
);

const carline = (key: string, name: string, year = '2027', extra: object = {}) => ({
  key,
  type: 'CARLINE',
  texts: { name },
  properties: {
    modelId: `20111-ZC30L1_U_0-${year}`,
    modelCode: 'ZC30L1',
    modelVersion: '0',
    modelYear: year,
    modelExtensions: [],
    modelShowOnlyInDealerMode: false,
    ...extra,
  },
});
const context = (
  carlines: unknown[],
  {
    group = '32007-20111',
    name = 'Temerario',
    prices = 'Canada-CAD-retail',
    emissions = {} as Record<string, { text: string }>,
  } = {},
) =>
  JSON.stringify({
    countryKey: 'ca',
    partKey: 'GZCAZCA',
    lastModifiedDate: '02.12.2026 15:28:16 UTC',
    carlineEmissions: emissions,
    context: {
      priceSettings: [{ key: 'Canada-CAD-retail' }],
      modelHierarchy: [{ key: group, type: 'CARLINE_GROUP', texts: { name }, children: carlines }],
      globalDynamicFields: {
        complexValues: {
          buildCountries: [{ strings: { isoCodes: 'ca', partKey: 'GZCAZCA', prices } }],
        },
      },
    },
  });

describe('Lamborghini Canadian configurator carlines', () => {
  it('represents every Canadian carline with its stated model year', () => {
    expect(cars.map((c) => [c.id, c.year, c.model, c.trim, c.availability.status])).toEqual([
      ['lamborghini-ca-mbv-23127-2027', 2027, 'Temerario', 'Spyder', 'announced'],
      ['lamborghini-ca-mbv-20007-2027', 2027, 'Temerario', 'Temerario', 'manufacturer-listed'],
      ['lamborghini-ca-mbv-21717-2027', 2027, 'Revuelto', 'SV', 'announced'],
      ['lamborghini-ca-mbv-21707-2027', 2027, 'Revuelto', 'Revuelto', 'announced'],
      ['lamborghini-ca-mbv-24727-2027', 2027, 'Urus', 'SE Performante', 'announced'],
      ['lamborghini-ca-mbv-24717-2027', 2027, 'Urus', 'SE', 'manufacturer-listed'],
      [
        'lamborghini-ca-mbv-24817-2027',
        2027,
        'Urus',
        'SE Tettonero Capsule',
        'manufacturer-listed',
      ],
    ]);
    expect(snapshot.consumptionOnlyCarlines).toEqual(['MBV-21706-2026']);
    expect(JSON.stringify(snapshot)).not.toMatch(/erak|"(?:vin|headers|cookie|email)"/i);
  });

  it('records no price, rating or unverified technical fact', () => {
    expect(retailCatalog.cars.filter((c) => c.make === 'Lamborghini')).toHaveLength(7);
    for (const car of cars) {
      expect(car.recordKind).toBe('retail-trim');
      expect(car.fuel).toBe('Plug-in hybrid');
      expect(car.drivetrain).toBe('Not verified');
      expect(car.governmentRating).toBeUndefined();
      for (const fact of Object.values(car.facts)) expect(fact.value).toBeNull();
      expect(car.facts.msrpCad.note).toContain('shows no price');
    }
    expect(cars.filter((c) => c.bodyStyle === 'SUV').map((c) => c.model)).toEqual([
      'Urus',
      'Urus',
      'Urus',
    ]);
    expect(lamborghiniReviewGaps(snapshot).map((g) => g.field)).toEqual([
      'scope',
      'price',
      'government-rating',
      'technical-specifications',
    ]);
  });

  it('parses carlines and stops on unreviewed or inconsistent ones', () => {
    const parsed = lamborghiniCarlines(
      context(
        [
          carline('MBV-20007-2027', 'Temerario'),
          carline('MBV-23127-2027', 'Temerario Spyder', '2027', {
            modelId: '20111-ZC70L1_U_0-2027',
          }),
        ],
        {
          emissions: {
            'MBV-23127-2027': { text: `${lamborghiniNotForSale} Type approval stage.` },
            'MBV-21706-2026': { text: 'EPA estimate.' },
          },
        },
      ),
    );
    expect(parsed.carlines.map((c) => [c.trim, c.modelYear, c.notYetOffered])).toEqual([
      ['Temerario', 2027, false],
      ['Spyder', 2027, true],
    ]);
    expect(parsed.consumptionOnlyCarlines).toEqual(['MBV-21706-2026']);
    expect(() =>
      lamborghiniCarlines(context([], { group: '39999-20111', name: 'Fenomeno' })),
    ).toThrow(/review it first/);
    expect(() => lamborghiniCarlines(context([carline('MBV-20007-2026', 'Temerario')]))).toThrow(
      /model year does not agree/,
    );
    expect(() =>
      lamborghiniCarlines(
        context([
          carline('MBV-20007-2027', 'Temerario', '2027', { modelShowOnlyInDealerMode: true }),
        ]),
      ),
    ).toThrow(/dealer-only/);
    expect(() =>
      lamborghiniCarlines(
        context([carline('MBV-20007-2027', 'Temerario')], { prices: 'US-USD-retail' }),
      ),
    ).toThrow(/price list changed/);
  });

  it('rejects refreshes that lose a carline but accepts a newer model year', () => {
    const later = {
      ...data,
      retrievedAt: '2027-06-01T00:00:00.000Z',
      buildContext: { ...data.buildContext, capturedAt: '2027-06-01T00:00:00.000Z' },
    };
    const fewer = validateLamborghiniSnapshot({ ...later, carlines: data.carlines.slice(1) });
    expect(() => lamborghiniNoRegression(snapshot, fewer)).toThrow(/lose carline MBV-23127-2027/);
    expect(() => lamborghiniNoRegression(fewer, snapshot)).toThrow(/older captures/);
    const nextYear = validateLamborghiniSnapshot({
      ...later,
      carlines: data.carlines.map((c, i) =>
        i === 0
          ? {
              ...c,
              carlineKey: 'MBV-23127-2028',
              modelId: c.modelId.replace(/2027$/, '2028'),
              modelYear: 2028,
            }
          : c,
      ),
    });
    expect(() => lamborghiniNoRegression(snapshot, nextYear)).not.toThrow();
    expect(() =>
      validateLamborghiniSnapshot({ ...data, retrievedAt: '2027-01-01T00:00:00.000Z' }),
    ).toThrow(/review date/);
  });
});
