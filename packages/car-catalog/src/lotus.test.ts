import { describe, expect, it } from 'vitest';
import data from '../data/manufacturers/lotus.json';
import { catalog, retailCatalog } from './index';
import {
  lotusFromPrice,
  lotusNoRegression,
  lotusPriceNote,
  lotusReconcileLineup,
  lotusVersions,
  validateLotusSnapshot,
} from './lotus-import';
import { lotusReviewGaps } from './lotus';

const snapshot = validateLotusSnapshot(data);
const cars = catalog.cars.filter((c) => c.make === 'Lotus' && c.recordKind !== 'government-rating');

const alternative = (code: string | null, name?: string, market = true) => ({
  id: 'EMIRA',
  config: ['emira-paint', ...(code ? [code] : []), ...(market ? ['MHP_CA_MARKET'] : [])],
  ...(name ? { meta: { filterName: name, filterId: '784', remark: '' } } : {}),
});
const feed = (alternatives: unknown[], id = 'EMIRA') =>
  JSON.stringify([{ id, modelCode: id, defaultConfig: [], productAlternatives: alternatives }]);
const page = (footnote: string, prices: string[]) =>
  `<script>${JSON.stringify({
    items: prices.map((p) => ({ price: { value: `<p>${p}<sup>(1)</sup></p>` } })),
    note: {
      paragraph1: { value: `<sup>(1)</sup> ${footnote}\n<br /><br /><sup>(2)</sup> Range.` },
    },
  })}</script>`;
const footnote =
  'Lotus Cars reserves the right to revise prices in the future due to, but not limited to availability of materials, delivery costs, inflation and changes in (local) taxes. The final price of the vehicle depends on the chosen model, options, specifications and taxes.';

describe('Lotus Canadian configurator offers', () => {
  it('represents every listed Canadian version', () => {
    expect(cars.map((c) => [c.id, c.model, c.trim])).toEqual([
      ['lotus-ca-emira-420sport', 'Emira', '420 Sport'],
      ['lotus-ca-emira-turbo-se', 'Emira', 'Turbo SE'],
      ['lotus-ca-emira-line', 'Emira', 'Turbo SE Racing Line'],
      ['lotus-ca-emira-v6se', 'Emira', 'V6 SE'],
      ['lotus-ca-emira-v6line', 'Emira', 'V6 SE Racing Line'],
      ['lotus-ca-emeya-r-pack', 'Emeya', 'Emeya'],
      ['lotus-ca-eletre-base-new-ca', 'Eletre', 'Eletre'],
      ['lotus-ca-eletre-600-sport-new-ca', 'Eletre', 'Sport'],
      ['lotus-ca-eletre-600-tour-new-ca', 'Eletre', 'Touring'],
    ]);
    expect(snapshot.unlistedProducts).toEqual(['EVIJA']);
    expect(snapshot.versions.map((v) => v.fromPriceCad)).toEqual([
      168500,
      146900,
      150900,
      154900,
      158900,
      null,
      119900,
      139900,
      129900,
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(/"(?:vin|headers|cookie|email|account)"/i);
  });

  it('withholds base MSRP because Lotus does not state the price basis', () => {
    expect(retailCatalog.cars.filter((c) => c.make === 'Lotus')).toHaveLength(0);
    for (const car of cars) {
      expect(car.year).toBeNull();
      expect(car.recordKind).toBe('manufacturer-offer');
      expect(car.drivetrain).toBe('Not verified');
      expect(car.governmentRating).toBeUndefined();
      expect(car.availability.status).toBe('manufacturer-listed');
      for (const fact of Object.values(car.facts)) expect(fact.value).toBeNull();
    }
    expect(cars.find((c) => c.id === 'lotus-ca-emira-turbo-se')!.facts.msrpCad.note).toContain(
      '“From $146,900” (CAD). Lotus does not say whether that is MSRP',
    );
    expect(cars.find((c) => c.id === 'lotus-ca-emeya-r-pack')!.facts.msrpCad.note).toContain(
      'publishes no price',
    );
    expect(cars.filter((c) => c.fuel === 'Electric').map((c) => c.model)).toEqual([
      'Emeya',
      'Eletre',
      'Eletre',
      'Eletre',
    ]);
    expect(lotusReviewGaps(snapshot).map((g) => g.field)).toEqual([
      'scope',
      'price-basis',
      'model-year',
      'technical-specifications',
    ]);
  });

  it('parses Canadian versions and rejects unreviewed or ambiguous ones', () => {
    expect(lotusVersions(feed([alternative('MHP_EMIRA_TURBO_SE', 'Emira Turbo SE')]))).toEqual({
      versions: [
        {
          productId: 'EMIRA',
          versionCode: 'MHP_EMIRA_TURBO_SE',
          filterId: '784',
          listedName: 'Emira Turbo SE',
          trim: 'Turbo SE',
        },
      ],
      unlisted: [],
    });
    expect(lotusVersions(feed([alternative('MHP_EVIJA', undefined, false)], 'EVIJA'))).toEqual({
      versions: [],
      unlisted: ['EVIJA'],
    });
    expect(() => lotusVersions(feed([alternative('MHP_X', 'Theory X')], 'THEORY'))).toThrow(
      /review it first/,
    );
    expect(() => lotusVersions(feed([alternative(null, 'Emira Turbo SE')]))).toThrow(/ambiguous/);
    expect(() =>
      lotusVersions(feed([alternative('MHP_EMIRA_TURBO_SE', 'Emira Turbo SE', false)])),
    ).toThrow(/Canadian market/);
    expect(() =>
      lotusVersions(
        feed([
          alternative('MHP_EMIRA_TURBO_SE', 'Emira Turbo SE'),
          alternative('MHP_EMIRA_TURBO_SE', 'Emira Turbo SE'),
        ]),
      ),
    ).toThrow(/repeats/);
  });

  it('reads one consistent CAD price and treats an error as no price', () => {
    const price = (n: number, currency = 'CAD', retail = n) =>
      JSON.stringify({ currency, wholeSalePrice: n, retailPrice: retail, transferPrice: n });
    expect(lotusFromPrice(200, price(146900))).toBe(146900);
    expect(lotusFromPrice(500, '{"statusCode":500}')).toBeNull();
    expect(lotusFromPrice(200, '')).toBeNull();
    expect(() => lotusFromPrice(200, price(146900, 'USD'))).toThrow(/CAD/);
    expect(() => lotusFromPrice(200, price(146900, 'CAD', 150000))).toThrow(/diverge/);
  });

  it('stops for review if Lotus starts describing the price basis', () => {
    expect(lotusPriceNote(page(footnote, ['From 119,900 CAD', 'Price coming soon']))).toEqual({
      footnote,
      prices: [119900],
    });
    expect(() =>
      lotusPriceNote(page(`${footnote} MSRP excludes freight and PDI.`, ['From 119,900 CAD'])),
    ).toThrow(/price basis/);
    expect(() => lotusPriceNote(page('Prices may change.', ['From 119,900 CAD']))).toThrow(
      /footnote/,
    );
    expect(() => lotusReconcileLineup([119900, 129900, 139900], snapshot)).not.toThrow();
    expect(() => lotusReconcileLineup([119900, 129900], snapshot)).toThrow(/reconcile/);
  });

  it('rejects changed sources and refreshes that lose a version or a price', () => {
    expect(() =>
      validateLotusSnapshot({ ...data, productsFeed: { ...data.productsFeed, status: 403 } }),
    ).toThrow(/HTTP\/URL/);
    expect(() =>
      validateLotusSnapshot({ ...data, retrievedAt: data.productsFeed.capturedAt }),
    ).toThrow(/capture window/);
    const later = (v: (typeof data.versions)[number]) => ({
      ...v,
      pricing: { ...v.pricing, capturedAt: '2027-01-01T00:00:01.000Z' },
    });
    const base = {
      ...data,
      retrievedAt: '2027-01-01T00:00:01.000Z',
      productsFeed: { ...data.productsFeed, capturedAt: '2027-01-01T00:00:00.000Z' },
      priceNotePage: { ...data.priceNotePage, capturedAt: '2027-01-01T00:00:01.000Z' },
    };
    const fewer = validateLotusSnapshot({ ...base, versions: data.versions.slice(1).map(later) });
    expect(() => lotusNoRegression(snapshot, fewer)).toThrow(/lose a listed version/);
    expect(() => lotusNoRegression(fewer, snapshot)).toThrow(/older captures/);
    const unpriced = validateLotusSnapshot({
      ...base,
      versions: data.versions
        .map(later)
        .map((v, i) =>
          i === 0 ? { ...v, fromPriceCad: null, pricing: { ...v.pricing, status: 500 } } : v,
        ),
    });
    expect(() => lotusNoRegression(snapshot, unpriced)).toThrow(
      /lose the MHP_EMIRA_420SPORT price/,
    );
  });
});
