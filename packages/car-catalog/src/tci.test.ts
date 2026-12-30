import { describe, expect, it } from 'vitest';
import data from '../data/manufacturers/tci.json';
import { catalog, manufacturerCatalog, nrcanSnapshot, tciSnapshot } from './index';
import { tciModelReferences, validateTciSnapshot } from './tci-import';
import { tciFacts, tciNumber, tciRatingLinks, tciRecordId } from './tci';

const record = tciSnapshot.records.find(
  (row) =>
    row.brand === 'toyota' &&
    row.seriesCode === 'COR' &&
    row.year === 2026 &&
    row.modelCode === 'BPRBLC' &&
    row.packageCode === 'A',
)!;
const series = tciSnapshot.series.find(
  (series) => series.brand === record.brand && series.code === record.seriesCode,
)!;
const facts = () => tciFacts(record, series, tciSnapshot.retrievedAt);

describe('Toyota/Lexus Canadian factory import', () => {
  it('reconciles every advertised series, current factory reference and visible package', () => {
    const snapshot = validateTciSnapshot(data);
    expect(snapshot.records.length).toBe(
      snapshot.models.reduce((sum, model) => sum + model.expectedPackagePaths.length, 0),
    );
    expect(
      catalog.cars.filter(
        (car) => car.manufacturerConfiguration && ['Toyota', 'Lexus'].includes(car.make),
      ),
    ).toHaveLength(snapshot.records.length);
    expect(snapshot.series.filter((series) => series.brand === 'toyota')).toHaveLength(
      snapshot.brands.find((brand) => brand.brand === 'toyota')!.expectedSeries.length,
    );
  });
  it('does not silently lose current model references, packages or source gaps', () => {
    const missingModel = structuredClone(data);
    missingModel.models.pop();
    expect(() => validateTciSnapshot(missingModel)).toThrow('Incomplete TCI model');
    const missingPackage = structuredClone(data);
    missingPackage.records.pop();
    expect(() => validateTciSnapshot(missingPackage)).toThrow('Incomplete TCI package');
    const hiddenGaps = structuredClone(tciSnapshot);
    const unavailable = hiddenGaps.models[0]!;
    unavailable.unavailable = true;
    unavailable.definition = null;
    unavailable.expectedPackagePaths = [];
    hiddenGaps.records = hiddenGaps.records.filter(
      (record) => record.modelSource.url !== unavailable.source.url,
    );
    hiddenGaps.gaps = [];
    expect(() => validateTciSnapshot(hiddenGaps)).toThrow('Unreported TCI factory model gap');
  });
  it('excludes archived active records and inactive records outside the configured offering', () => {
    const reference = (year: string, status: string) => ({
      _path: `/content/dam/tcidigital/vehicle-fragments/TOYOTA/COR/${year}-${status}-models`,
      modelStatus: status,
      modelCode: 'BPRBLC',
      modelYear: year,
    });
    const input = {
      data: {
        seriesV2ByPath: {
          item: {
            seriesCode: 'COR',
            modelsFragmentPath: [
              reference('2025', 'active'),
              reference('2026', 'active'),
              reference('2026', 'inactive'),
              reference('2027', 'active'),
            ],
          },
        },
      },
    };
    const found = tciModelReferences(input, 'toyota', { code: 'COR', years: [2026, 2027] });
    expect(found.selected.map((model) => model.modelYear)).toEqual(['2026', '2027']);
    expect(found.historical).toBe(1);
    expect(found.inactive).toBe(1);
  });
  it('rejects duplicate packages, wrong source identities and mismatched model years', () => {
    const duplicate = structuredClone(data);
    duplicate.records.push(duplicate.records[0]!);
    expect(() => validateTciSnapshot(duplicate)).toThrow('Duplicate TCI packages');
    const wrongYear = structuredClone(data);
    wrongYear.records[0]!.year = wrongYear.records[0]!.year === 2026 ? 2027 : 2026;
    expect(() => validateTciSnapshot(wrongYear)).toThrow();
  });
  it('resolves shared Lexus package references to their original factory model', () => {
    const alias = tciSnapshot.records.find(
      (record) => record.brand === 'lexus' && record.originalModelCode === 'LMXSTT',
    )!;
    const car = catalog.cars.find((car) => car.id === tciRecordId(alias))!;
    expect(car.trim).toBe('350 F SPORT');
    expect(car.manufacturerConfiguration?.code).toBe(`LMXSTT-${alias.packageCode}`);
    expect(tciSnapshot.gaps).toEqual([]);
  });
  it('preserves an explicit marketed AWD designation when the technical code says 4WD', () => {
    const input = tciSnapshot.records.find(
      (row) =>
        row.seriesCode === 'RAP' &&
        /\bAWD\b/.test(row.modelDescription) &&
        row.dimensions.drivetrain === '4WD',
    )!;
    expect(catalog.cars.find((car) => car.id === tciRecordId(input))!.drivetrain).toBe('AWD');
  });
  it('uses total configuration MSRP once, including the selected factory package', () => {
    expect(facts().msrpCad.value).toBe(26200);
    const upgrade = tciSnapshot.records.find(
      (row) =>
        row.brand === 'toyota' &&
        row.year === 2026 &&
        row.modelCode === 'BPRBLC' &&
        row.packageCode === 'B',
    )!;
    expect(upgrade.basePrice).toBe(26200);
    expect(upgrade.packagePrice).toBe(2119);
    expect(tciFacts(upgrade, series, tciSnapshot.retrievedAt).msrpCad.value).toBe(28319);
    const hidden = structuredClone(record);
    hidden.priceHidden = true;
    expect(tciFacts(hidden, series, tciSnapshot.retrievedAt).msrpCad.value).toBeNull();
  });
  it('keeps manufacturer placeholders unknown and applies specification visibility rules', () => {
    for (const value of ['0000', '0', 'TBD', null]) expect(tciNumber(value)).toBeNull();
    const hidden = { ...series, rules: [{ year: '2026', displayLegroomSecondRow: false }] };
    expect(facts().rearLegroomMm.value).toBe(883);
    expect(tciFacts(record, hidden, tciSnapshot.retrievedAt).rearLegroomMm.value).toBeNull();
    const threeRow = structuredClone(record);
    threeRow.dimensions.seatingCapacity = '7';
    threeRow.dimensions.cargoCapacityBehindThirdRowL = '0000';
    threeRow.dimensions.cargoCapacityBehindSecondRowL = '838';
    expect(tciFacts(threeRow, series, tciSnapshot.retrievedAt).cargoSeatsUpL.value).toBeNull();
  });
  it('never publishes electric/hydrogen equivalent values as gasoline consumption', () => {
    for (const code of ['BZ4', 'MIR']) {
      const input = tciSnapshot.records.find(
        (row) => row.brand === 'toyota' && row.seriesCode === code,
      )!;
      expect(tciNumber(input.dimensions.fuelConsumptionRatingCombL100Km)).not.toBeNull();
      const car = catalog.cars.find((car) => car.id === tciRecordId(input))!;
      expect(car.facts.fuelCombinedL100km.value).toBeNull();
    }
    const ev = tciSnapshot.records.find(
      (row) =>
        row.seriesCode === 'BZ4' &&
        row.year === 2027 &&
        row.dimensions.energyConsumptionRatingCombinedKWhPer100km === '18.6',
    )!;
    const car = catalog.cars.find((car) => car.id === tciRecordId(ev))!;
    expect(car.facts.electricCombinedKwh100km.value).toBe(18.6);
    expect(car.facts.rechargeHours.value).toBe(8);
  });
  it('joins Toyota plug-in hybrids only when the published fuel, range and powertrain equal the rating', () => {
    const links = tciRatingLinks(manufacturerCatalog, tciSnapshot, nrcanSnapshot);
    const name = (id: string) =>
      nrcanSnapshot.records.find((row) => row.RecordId === links[id])?.Model;
    expect(Object.keys(links)).toHaveLength(6);
    expect(name('toyota-ca-2026-rap-serapc-a')).toBe('RAV4 Plug-in Hybrid AWD SE');
    // A package with its own rating takes it; an appearance package keeps its trim's.
    expect(name('toyota-ca-2026-rap-xerapc-b')).toBe(
      'RAV4 Plug-in Hybrid AWD XSE Technology Package',
    );
    expect(name('toyota-ca-2027-phv-acabuc-a')).toBe('Prius Plug-in Hybrid XSE');
    // XSE Premium has no rating of its own; C-HR, GR Corolla GRMN and Mirai are not joined.
    for (const id of [
      'toyota-ca-2027-phv-acacuc-a',
      'toyota-ca-2027-bz3-ababde-c',
      'toyota-ca-2027-mir-amiras-a',
    ]) {
      expect(tciSnapshot.records.some((record) => tciRecordId(record) === id)).toBe(true);
      expect(links[id]).toBeUndefined();
    }
    const prius = catalog.cars.find((car) => car.id === 'toyota-ca-2027-phv-acaauc-a')!;
    expect(prius.facts.fuelCombinedL100km.value).toBe(4.7);
    expect(prius.facts.electricCombinedKwh100km.value).toBe(16.2);
    expect(prius.facts.fuelCombinedL100km.sourceUrl).toContain(`/VehicleReport/${links[prius.id]}`);

    const changed = (
      id: string,
      change: (record: (typeof tciSnapshot.records)[number]) => void,
    ) => {
      const snapshot = structuredClone(tciSnapshot);
      change(snapshot.records.find((record) => tciRecordId(record) === id)!);
      return tciRatingLinks(manufacturerCatalog, snapshot, nrcanSnapshot)[id];
    };
    const id = 'toyota-ca-2026-rap-serapc-a';
    expect(
      changed(id, (r) => (r.dimensions.fuelConsumptionRatingHighwayL100Km = 6.4)),
    ).toBeUndefined();
    expect(changed(id, (r) => (r.dimensions.rangeKm = 90))).toBeUndefined();
    expect(changed(id, (r) => (r.dimensions.engineDisplacement = 2.4))).toBeUndefined();
    expect(changed(id, (r) => (r.transmission = '8AT'))).toBeUndefined();
  });
});
