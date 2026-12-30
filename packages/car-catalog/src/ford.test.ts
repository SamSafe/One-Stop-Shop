import { describe, expect, it } from 'vitest';
import data from '../data/manufacturers/ford.json';
import { catalog, fordSnapshot, manufacturerCatalog, nrcanSnapshot } from './index';
import { fordFlight, fordSelection, fordShowroom, validateFordSnapshot } from './ford-import';
import { fordDrive, fordFuel, fordMsrp, fordRatingLinks, fordRecordId } from './ford';

const flightHtml = (value: unknown) =>
  `<html><script>self.__next_f.push(${JSON.stringify([1, `0:${JSON.stringify(value)}\n`])})</script></html>`;
const f150 = fordSnapshot.records.find(
  (record) =>
    record.key === 'f150' &&
    record.build.trimId === 'xl' &&
    record.build.features.CAB?.description === 'Regular Cab' &&
    record.build.features.BOX?.description === "8' Box",
)!;

describe('Ford/Lincoln Canadian factory import', () => {
  it('reconciles every current retail model year and passenger/pickup default variant', () => {
    const snapshot = validateFordSnapshot(data);
    expect(snapshot.models).toHaveLength(
      snapshot.brands.reduce((sum, brand) => sum + brand.expectedModelKeys.length, 0),
    );
    expect(snapshot.records).toHaveLength(
      snapshot.models.flatMap((model) =>
        model.variants.filter((variant) => variant.excludedReason === null),
      ).length,
    );
    expect(
      catalog.cars.filter(
        (car) => ['Ford', 'Lincoln'].includes(car.make) && car.recordKind === 'retail-trim',
      ),
    ).toHaveLength(snapshot.records.length);
    expect(
      snapshot.models.filter((model) => model.key === 'superduty').map((model) => model.year),
    ).toEqual([2026, 2027]);
    expect(snapshot.records.filter((record) => record.key === 'superduty')).toHaveLength(92);
    expect(snapshot.records.filter((record) => record.key === 'transitvanwagon')).toHaveLength(16);
  });
  it('reports cargo-only and future/commercial exclusions without silently dropping source references', () => {
    const excluded = fordSnapshot.models.flatMap((model) =>
      model.variants.filter((variant) => variant.excludedReason !== null),
    );
    expect(excluded).toHaveLength(42);
    expect(excluded.every((variant) => /Cargo Van/.test(variant.trimName))).toBe(true);
    const showroomExclusions = fordSnapshot.brands.flatMap(
      (brand) => brand.excludedShowroomEntries,
    );
    expect(showroomExclusions.some((entry) => entry.reason.startsWith('End-of-life'))).toBe(true);
    expect(showroomExclusions.some((entry) => entry.reason.startsWith('Commercial'))).toBe(true);
    expect(
      fordSnapshot.records.every(
        (record) => !excluded.some((variant) => variant.key === record.variantKey),
      ),
    ).toBe(true);
  });
  it('rejects missing model years, lost variants, duplicate records and wrong factory identities', () => {
    const missingModel = structuredClone(data);
    missingModel.models.pop();
    expect(() => validateFordSnapshot(missingModel)).toThrow('model years');
    const missingRecord = structuredClone(data);
    missingRecord.records.pop();
    expect(() => validateFordSnapshot(missingRecord)).toThrow('configurations');
    const duplicate = structuredClone(data);
    duplicate.records.push(duplicate.records[0]!);
    expect(() => validateFordSnapshot(duplicate)).toThrow('configurations');
    const wrongYear = structuredClone(data);
    wrongYear.records[0]!.build.year--;
    expect(() => validateFordSnapshot(wrongYear)).toThrow('build identity');
    const wrongCode = structuredClone(fordSnapshot);
    wrongCode.records[0]!.build.selectedCodes = [];
    wrongCode.records[0]!.build.features = {};
    expect(() => validateFordSnapshot(wrongCode)).toThrow('variant codes');
  });
  it('reads split Flight payloads, UTF-8 text lengths and references without executing remote scripts', () => {
    const text = 'Ford®\nCanadian text';
    const body = `2:T${new TextEncoder().encode(text).length.toString(16)},${text}3:["$","component",null,{"title":"$2"}]\n0:{"vehicle":{"title":"$3:props:title"}}\n`;
    const split = Math.floor(body.length / 2);
    const html = `<html><script>self.__next_f.push(${JSON.stringify([1, body.slice(0, split)])})</script><script>self.__next_f.push(${JSON.stringify([1, body.slice(split)])})</script><script>throw new Error('must not execute')</script></html>`;
    expect(fordFlight(html).property('vehicle')).toEqual({ title: text });
    expect(() => fordFlight('2:Tff,short')).toThrow('Truncated Ford text');
    expect(() => fordFlight('<html>No data</html>')).toThrow('embedded data');
    expect(() => fordFlight('0:{"vehicle":"$f"}\n').property('vehicle')).toThrow(
      'Missing Ford data reference',
    );
  });
  it('filters showroom entries by Canadian retail identity rather than price or primary-year status', () => {
    const card = (year: number, change = {}) => ({
      id: `can-example-${year}`,
      name: `${year} Example`,
      country: 'CAN',
      year: String(year),
      segment: 'truck',
      urlKey: 'example',
      vehicleStatus: 'primary',
      ...change,
    });
    const read = (...nameplates: unknown[]) => fordShowroom(flightHtml({ nameplates }), 'Ford');
    const lineup = read(
      card(2025, { vehicleStatus: 'eol' }),
      card(2026, { name: '2026 Example Raptor', id: 'raptor' }),
      card(2026),
      card(2027, { vehicleStatus: 'secondary' }),
      card(2027, { urlKey: 'example-commercial', segment: 'commercial-truck' }),
      card(2028, { urlKey: undefined, year: undefined, segment: undefined }),
    );
    expect(lineup.models.map((model) => [model.year, model.name])).toEqual([
      [2026, 'Example'],
      [2027, 'Example'],
    ]);
    expect(lineup.excluded).toHaveLength(3);
    expect(read(card(2027, { urlKey: 'bronco-sport' })).models[0]!.key).toBe('broncosport');
    expect(
      read(
        card(2027, {
          urlKey: undefined,
          year: undefined,
          segment: undefined,
          detailsLink: 'https://www.lincolncanada.com/luxury-suvs/corsair-hybrid/2027/',
        }),
      ).models[0],
    ).toMatchObject({ key: 'corsair', year: 2027, segment: 'luxury-suvs' });
    expect(() => read(card(2026, { country: 'USA' }))).toThrow();
    expect(() => read(card(2026, { name: '2027 Example' }))).toThrow('mismatch');
    expect(() => read(card(2026), card(2026))).toThrow('Duplicate');
  });
  it('accepts published URL aliases while rejecting a different country or model year', () => {
    const metadata = {
      id: 'CANExample2026',
      country: 'CAN',
      make: 'Ford',
      model: 'Example',
      year: '2026',
      catalogId: 'CAN-CATALOG',
      urlKey: 'example-canonical',
      urlKeyAliases: ['example'],
      segment: 'suv',
      electric: false,
      active: true,
    };
    const trimConfig = {
      holderType: 'TRIM_RESP',
      configModelId: metadata.id,
      year: '2026',
      brand: 'Ford',
      trimModels: [
        {
          name: 'Base',
          wersCodes: ['SERIES'],
          configId: metadata.id,
          catalogId: metadata.catalogId,
          year: '2026',
          trimVariants: [
            { trimId: 'base', variantName: 'Base', configTokenHash: '1', seriesWersCode: 'SERIES' },
          ],
        },
      ],
    };
    expect(
      fordSelection(flightHtml({ configModel: metadata, trimConfig }), {
        brand: 'Ford',
        key: 'example',
        year: 2026,
      }).variants[0]!.variantCodes,
    ).toEqual([]);
    expect(() =>
      fordSelection(flightHtml({ configModel: { ...metadata, country: 'USA' }, trimConfig }), {
        brand: 'Ford',
        key: 'example',
        year: 2026,
      }),
    ).toThrow();
    expect(() =>
      fordSelection(flightHtml({ configModel: metadata, trimConfig }), {
        brand: 'Ford',
        key: 'example',
        year: 2027,
      }),
    ).toThrow('identity');
  });
  it('removes fees, allowances, explicit discounts and colour charges from MSRP', () => {
    expect(f150.build.prices.TRIM_PRICE).toBe(53735);
    expect(f150.build.prices.Base).toBe(52690);
    expect(fordMsrp(f150.build)).toBe(52690);
    const allowance = fordSnapshot.records.find(
      (record) => record.key === 'explorer' && record.year === 2026,
    )!;
    expect(allowance.build.prices.Base).toBe(52500);
    expect(allowance.build.prices['Delivery allowance']).toBe(-3750);
    expect(fordMsrp(allowance.build)).toBe(52500);
    const painted = structuredClone(f150.build);
    painted.prices.Options! += 750;
    painted.pricingAdjustments.push({ code: 'PREMIUM', category: 'COLOR', price: 750 });
    expect(fordMsrp(painted)).toBe(52690);
    const missing = structuredClone(f150.build);
    delete missing.prices.Base;
    expect(fordMsrp(missing)).toBeNull();
    const accessories = structuredClone(f150.build);
    accessories.prices.Accessories = 1000;
    expect(fordMsrp(accessories)).toBeNull();
  });
  it('retains factory engine/drive/gearbox identity and honest missing specifications', () => {
    const car = catalog.cars.find((car) => car.id === fordRecordId(f150))!;
    expect(car.variant).toContain('Regular Cab');
    expect(car.variant).toContain("8' Box");
    expect(car.manufacturerConfiguration?.transmission).toContain('10-Speed');
    expect(car.facts.msrpCad.sourceUrl).toBe(f150.source.url);
    expect(car.facts.fuelCombinedL100km.value).toBeNull();
    expect(car.facts.cargoSeatsUpL.value).toBeNull();
    expect(fordDrive(f150.build)).toBe('Not verified');
    expect(car.variant).toContain('4X2');
  });
  it('distinguishes BEV, FHEV and diesel without borrowing another rating variant', () => {
    const electric = fordSnapshot.records.find((record) => record.key === 'mach-e')!;
    expect(fordFuel(electric.build, true)).toBe('Electric');
    const car = catalog.cars.find((car) => car.id === fordRecordId(electric))!;
    expect(car.facts.fuelCombinedL100km.value).toBeNull();
    // Electricity use comes only from a rating named for this exact trim.
    const rating = nrcanSnapshot.records.find(
      (row) => row.RecordId === car.governmentRating?.recordId,
    );
    if (rating) expect(rating.Model).toBe(`${car.model} ${car.trim}`);
    else expect(car.facts.electricCombinedKwh100km.value).toBeNull();
    const corsair = fordSnapshot.records.find((record) => record.key === 'corsair')!;
    expect(fordFuel(corsair.build, false)).toBe('Hybrid');
    const diesel = fordSnapshot.records.find((record) =>
      /diesel/i.test(record.build.features.ENGINE?.description ?? ''),
    )!;
    expect(fordFuel(diesel.build, false)).toBe('Diesel');
  });
  it('preserves composite marketed-series identities and available options for further expansion', () => {
    const maverick = fordSnapshot.records.find(
      (record) => record.key === 'maverick' && record.build.trimId === 'xl',
    )!;
    expect(maverick.build.features.MARKETED_SERIES?.werscode).toContain('_');
    expect(
      f150.build.powertrainOptions.some(
        (option) => option.status === 'AVAILABLE' && option.category === 'ENGINE',
      ),
    ).toBe(true);
    expect(
      catalog.cars.find((car) => car.id === fordRecordId(maverick))!.availability.note,
    ).toContain('not yet exhaustively expanded');
  });
  it('joins trim-named ratings only on Ford’s own engine, gearbox and drive', () => {
    const links = fordRatingLinks(manufacturerCatalog, fordSnapshot, nrcanSnapshot);
    const rating = (id: string) => nrcanSnapshot.records.find((row) => row.RecordId === links[id]);
    expect(Object.keys(links)).toHaveLength(18);
    // The gearbox picks between same-named ratings: the manual Badlands, not the automatic.
    expect(rating('ford-ca-2026-bronco-n390096063886922654')?.TransmissionId).toBe('M7');
    expect(rating('ford-ca-2026-maverick-n6781817976931520858')?.Model).toBe(
      'Maverick Lariat Hybrid AWD',
    );
    expect(rating('ford-ca-2026-mach-e-8809202913134937132')?.Model).toBe('Mustang Mach-E GT');
    // Ford lists a 2.3 L engine for the Outer Banks; its rating is for the 2.7 L.
    expect(links['ford-ca-2026-bronco-8757697853214917914']).toBeUndefined();
    // Ratings named for the model and drive alone, such as "F-150 4X4", are never used.
    for (const id of Object.keys(links)) {
      const car = manufacturerCatalog.cars.find((c) => c.id === id)!;
      expect(rating(id)!.Model.startsWith(`${car.model} ${car.trim}`)).toBe(true);
    }
    const mache = catalog.cars.find((car) => car.id === 'ford-ca-2026-mach-e-8140919693283509677')!;
    expect(mache.facts.electricCombinedKwh100km.sourceUrl).toContain(
      `/VehicleReport/${links[mache.id]}`,
    );

    const changed = (
      id: string,
      change: (record: (typeof fordSnapshot.records)[number]) => void,
    ) => {
      const snapshot = structuredClone(fordSnapshot);
      change(snapshot.records.find((record) => fordRecordId(record) === id)!);
      return fordRatingLinks(manufacturerCatalog, snapshot, nrcanSnapshot)[id];
    };
    const tremor = 'ford-ca-2026-f150-5094748129553916175';
    expect(changed(tremor, (r) => (r.build.features.ENGINE!.description = '5.0L V8 Engine'))).toBe(
      30614,
    );
    expect(
      changed(tremor, (r) => (r.build.features.ENGINE!.description = '2.7L V6 EcoBoost Engine')),
    ).toBeUndefined();
  });
});
