import { describe, expect, it } from 'vitest';
import { catalog, manufacturerCatalog, mercedesSnapshot as snapshot, nrcanSnapshot } from './index';
import { expandCatalog } from './expand';
import {
  mercedesContext,
  mercedesJson,
  mercedesModelPage,
  mercedesOptionTree,
  mercedesPrice,
  mercedesReceiptSchema,
  mercedesRollover,
  mercedesRequireNoRegression,
  mercedesText,
  mercedesUnmappedCard,
  validateMercedesSnapshot,
} from './mercedes-import';
import {
  addMercedesRetail,
  mercedesCarFacts,
  mercedesCarFuel,
  mercedesRatingLinks,
  mercedesReviewGaps,
} from './mercedes';

const row = (key: string) => snapshot.cars.find((r) => r.key === key)!;
const reference = (key: string) => snapshot.menu.find((r) => r.key === key)!;
const facts = (key: string) => mercedesCarFacts(row(key), reference(key));
const retail = catalog.cars.filter(
  (c) => c.make === 'Mercedes-Benz' && c.recordKind === 'retail-trim',
);
const context = "mbNafta.ns('pageData').country = 'ca'; mbNafta.ns('pageData').currency = 'CAD';";
describe('Canadian Mercedes-Benz base model years, passenger and crew vans', () => {
  it('retains all explicit menu identities and both separate passenger-van selectors without claiming expansion completeness', () => {
    expect(validateMercedesSnapshot(snapshot).cars).toHaveLength(70);
    expect(snapshot.cars.filter((r) => r.builder)).toHaveLength(53);
    expect(snapshot.vans).toHaveLength(11);
    expect(snapshot.selectors.map((s) => [s.kind, s.models.length])).toEqual([
      ['passenger-van', 5],
      ['crew-van', 6],
    ]);
    expect(retail).toHaveLength(90);
    expect(retail.filter((c) => c.facts.msrpCad.value !== null)).toHaveLength(89);
    expect(new Set(retail.map((c) => c.year))).toEqual(new Set([2025, 2026, 2027]));
    expect(snapshot.placeholders).toEqual([
      'https://www.mercedes-benz.ca/en/vehicles/class/maybach-eqs/suv',
    ]);
    expect(
      mercedesReviewGaps(snapshot).some(
        (g) => g.field === 'scope' && g.reason.includes('Initial import'),
      ),
    ).toBe(true);
    expect(JSON.stringify(snapshot)).not.toMatch(/"(?:VIN|cookie|headers|x-api-key|email)"/i);
  });
  it('uses the active legacy MSRP basis with exact CCS defaults instead of the CCS default-model price', () => {
    const b = row('2027/GLC300C4').builder!.data;
    expect(b.content.useCCS).toBe(true);
    expect(b.content.useCCSPrice).toBe(false);
    expect(b.selected).toHaveLength(4);
    expect(b.tree.baseMsrpCad).toBe(65300);
    expect(mercedesPrice(b.tree, b.selected)).toBe(65300);
    expect(facts('2027/GLC300C4').msrpCad.value).toBe(65300);
    expect(facts('2027/GLC300W4').msrpCad.value).toBe(61000);
    expect(facts('2027/CLA250E').msrpCad.value).toBe(49900);
    expect(facts('2027/GLC350E4').msrpCad.value).toBe(67300);
    expect(facts('2025/EQE350V4').msrpCad.value).toBe(85600);
    expect(reference('2025/EQE350V4').builder).toBeNull();
  });
  it('withholds the reviewed C 300 source conflict and rejects changed or newly conflicting candidates', () => {
    const c300 = row('2026/C300W4');
    expect(c300.vehicle.msrp).toBe(51650);
    expect(c300.builder!.data.msrpCad).toBe(62250);
    expect(facts(c300.key).msrpCad.value).toBeNull();
    expect(facts(c300.key).msrpCad.note).toContain('source conflict');
    const changed = structuredClone(snapshot);
    changed.cars.find((c) => c.key === c300.key)!.vehicle.msrp++;
    expect(() => validateMercedesSnapshot(changed)).toThrow(/Unreviewed.*conflict/);
    const newConflict = structuredClone(snapshot);
    newConflict.cars.find((c) => c.key === '2027/GLC300C4')!.vehicle.msrp++;
    expect(() => validateMercedesSnapshot(newConflict)).toThrow(/Unreviewed.*conflict/);
  });
  it('preserves standard seating, metric mirror conventions and published power instead of boost/optional maxima', () => {
    const glc = facts('2027/GLC300W4');
    expect(glc.seats.value).toBe(5);
    expect(glc.widthMm.value).toBe(1920);
    expect(glc.widthMm.note).toContain('excludes mirrors');
    expect(glc.lengthMm.value).toBe(4716);
    expect(glc.frontHeadroomMm.value).toBe(1048);
    expect(glc.frontLegroomMm.value).toBeNull();
    expect(glc.cargoSeatsUpL.value).toBeNull();
    expect(glc.cargoSeatsDownL.value).toBeNull();
    expect(facts('2025/AMGEQEV4').horsepower.value).toBe(617);
    expect(facts('2025/AMGEQEV4').horsepower.note).toContain('677');
    expect(facts('2025/EQS580X4').seats.value).toBe(5);
    expect(facts('2025/EQS580X4').seats.note).toContain('7 optional');
    expect(facts('2027/E53EW4').horsepower.value).toBe(577);
    expect(facts('2027/AMGGT63X').horsepower.value).toBe(603);
    expect(facts('2026/GT63C4SE').horsepower.value).toBeNull();
    for (const r of snapshot.cars) {
      const f = mercedesCarFacts(r, reference(r.key));
      expect(f.electricRangeKm.value).toBeNull();
      expect(f.rechargeHours.value).toBeNull();
      expect(f.fuelCombinedL100km.value).toBeNull();
    }
  });
  it('distinguishes mild hybrids, PHEVs and BEVs using explicit fuel/engine fields', () => {
    const fuel = (key: string) => mercedesCarFuel(reference(key), row(key));
    expect(fuel('2027/GLC300W4')).toBe('Hybrid');
    expect(fuel('2026/G550W4')).toBe('Hybrid');
    expect(fuel('2027/GLC350E4')).toBe('Plug-in hybrid');
    expect(fuel('2026/GT63C4SE')).toBe('Plug-in hybrid');
    expect(fuel('2027/CLA250E')).toBe('Electric');
    expect(fuel('2025/EQS580X4')).toBe('Electric');
    expect(fuel('2027/GT63R4')).toBe('Gasoline');
  });
  it('joins Sprinter seating by exact year/roof and preserves unknown crew capacity and non-AWD drive', () => {
    const car = (code: string) => retail.find((c) => c.manufacturerConfiguration?.code === code)!;
    expect(car('DPVH2S').facts.seats.value).toBe(12);
    expect(car('DPVH2L').facts.seats.value).toBe(15);
    expect(car('DPVH2S').facts.msrpCad.value).toBe(86690);
    expect(car('DPVA2S').facts.msrpCad.value).toBe(96520);
    expect(car('DPVA2S').drivetrain).toBe('AWD');
    expect(car('DPVH2S').drivetrain).toBe('Not verified');
    expect(car('DCVS2S').facts.msrpCad.value).toBe(72620);
    expect(car('DCVS2S').facts.seats.value).toBeNull();
    expect(car('DCVS2S').facts.seats.note).toContain('Mixed-year');
    expect(retail.filter((c) => c.bodyStyle === 'Van')).toHaveLength(20);
  });
  it('rejects missing menu/builder/van entries, duplicate identities, altered years and foreign receipts', () => {
    const omitted = structuredClone(snapshot);
    omitted.cars.pop();
    expect(() => validateMercedesSnapshot(omitted)).toThrow(/coverage/);
    const factory = structuredClone(snapshot);
    factory.cars.find((c) => c.builder)!.builder = null;
    expect(() => validateMercedesSnapshot(factory)).toThrow(/builder coverage/);
    const vans = structuredClone(snapshot);
    vans.vans.pop();
    expect(() => validateMercedesSnapshot(vans)).toThrow(/van.*coverage/);
    const selector = structuredClone(snapshot);
    selector.selectors.pop();
    expect(() => validateMercedesSnapshot(selector)).toThrow(/selector coverage/);
    const duplicate = structuredClone(snapshot);
    duplicate.cars.push(duplicate.cars[0]!);
    expect(() => validateMercedesSnapshot(duplicate)).toThrow(/duplicated/);
    const year = structuredClone(snapshot);
    year.cars[0]!.vehicle.year--;
    expect(() => validateMercedesSnapshot(year)).toThrow(/year\/body identity/);
    const wrongUrl = structuredClone(snapshot);
    wrongUrl.cars[0]!.source.url = 'https://www.mercedes-benz.ca/en/home';
    expect(() => validateMercedesSnapshot(wrongUrl)).toThrow(/source URL/);
    expect(() =>
      mercedesReceiptSchema.parse({
        ...snapshot.overviewSource,
        url: 'https://www.mbusa.com/en/home',
      }),
    ).toThrow();
    expect(() =>
      mercedesReceiptSchema.parse({
        ...snapshot.overviewSource,
        url: 'https://user@www.mercedes-benz.ca/en/home',
      }),
    ).toThrow();
    const lost = structuredClone(snapshot);
    lost.cars.pop();
    expect(() => mercedesRequireNoRegression(snapshot, lost)).toThrow(
      /previously represented model year/,
    );
    // A newer year of the same model replaces the older one; the reverse is a loss.
    const older = structuredClone(snapshot);
    older.cars.find((c) => c.key === '2027/GLC300C4')!.key = '2026/GLC300C4';
    expect(() => mercedesRequireNoRegression(older, snapshot)).not.toThrow();
    expect(() => mercedesRequireNoRegression(snapshot, older)).toThrow(/2027\/GLC300C4/);
  });
  const fixturePage = (year: number, fuel = 'Premium unleaded gasoline') =>
    `${context} mbNafta.ns('pageData').vehicle = { model: "FIXTURE", name: "Fixture", class: "TEST", year: "${year}", bodyStyle: "SUV", msrp: "61000", };<li class="model-specs-list__item"><span class="model-specs-list__item-name">Fuel requirement</span><span class="model-specs-list__item-value">${fuel}</span></li>`;
  it('uses the model page year when Mercedes rolls a model over before its menu', () => {
    const listed = {
      ...reference('2027/GLC300W4'),
      key: '2026/FIXTURE',
      model: 'FIXTURE',
      year: 2026,
    };
    expect(mercedesRollover(listed, fixturePage(2027), null)).toMatchObject({
      key: '2027/FIXTURE',
      year: 2027,
      menuYear: 2026,
    });
    expect(mercedesRollover(listed, fixturePage(2026), null)).toBe(listed);
    expect(mercedesRollover(listed, fixturePage(2028), null)).toBe(listed);

    // A builder still on the menu year is kept for review and its price is not used.
    const stale = structuredClone(snapshot);
    const menu = stale.menu.find((m) => m.key === '2027/GLC300C4')!;
    menu.menuYear = 2026;
    menu.staleBuilder = menu.builder!;
    menu.builder = null;
    menu.modelPath = menu.modelPath.replace('/2027/', '/2026/');
    stale.cars.find((c) => c.key === menu.key)!.builder = null;
    expect(() => validateMercedesSnapshot(stale)).not.toThrow();
    const car = addMercedesRetail(
      { ...manufacturerCatalog, cars: [], sources: [] },
      stale,
    ).cars.find((c) => c.manufacturerConfiguration?.code === 'GLC300C4')!;
    expect(car.year).toBe(2027);
    expect(car.modelYearNote).toContain('still lists this as 2026');
    expect(car.modelYearNote).toContain('price is not used');
    menu.menuYear = 2025;
    expect(() => validateMercedesSnapshot(stale)).toThrow(/identity/);
  });
  it('identifies an unnamed menu card only when its path and model page agree', () => {
    const card = {
      family: 'Test SUV',
      group: 'SUVs',
      modelPath: '/content/mb-vehicles-data/en_ca/models/2027/test/fixture',
      page: 'https://www.mercedes-benz.ca/en/vehicles/model/test/suv/fixture',
      builder: null,
      inactive: false,
      comingSoon: false,
    };
    expect(mercedesUnmappedCard(card, fixturePage(2027))).toMatchObject({
      key: '2027/FIXTURE',
      name: 'Fixture',
      classCode: 'TEST',
      bodyCode: 'SUV',
      unmappedCard: true,
    });
    expect(mercedesUnmappedCard(card, fixturePage(2026))).toBeNull();
    expect(mercedesUnmappedCard(card, fixturePage(2027, 'Electricity'))).toBeNull();
    expect(mercedesUnmappedCard({ ...card, modelPath: '/other' }, fixturePage(2027))).toBeNull();
    expect(snapshot.menu.filter((m) => m.unmappedCard).map((m) => m.key)).toEqual([
      '2027/GLC300W4',
      '2027/GLC53W4',
    ]);
  });
  it('rejects unknown/missing price components and prevents double counting included package children', () => {
    const b = row('2026/C300W4').builder!.data;
    // Price arithmetic alone does not verify package compatibility or orderability.
    expect(mercedesPrice(b.tree, [...b.selected, '9:PDB'])).toBe(64250);
    expect(mercedesPrice(b.tree, [...b.selected, '9:PDB', '0:810'])).toBe(64250);
    expect(() => mercedesPrice(b.tree, [...b.selected, 'MISSING'])).toThrow(/missing/);
    expect(() => mercedesPrice(b.tree, [...b.selected, b.selected[0]!])).toThrow(/duplicated/);
    const unknown = structuredClone(b.tree);
    unknown.options.find((o) => o.id === b.selected[0])!.price = null;
    expect(mercedesPrice(unknown, b.selected)).toBeNull();
    const cycle = structuredClone(b.tree);
    cycle.options.find((o) => o.id === b.selected[0])!.implied.push(b.selected[0]!);
    expect(() => mercedesPrice(cycle, b.selected)).toThrow(/Cyclic/);
    const group = b.tree.options.find((o) => o.type === 'PICK_LIST')!;
    expect(() => mercedesPrice(b.tree, [group.id])).toThrow(/abstract choice group/);
    const raw = {
      Response: {
        value: {
          'ns2:model': {
            'ns2:id': '2027-FIXTURE',
            'ns2:type': 'MODEL',
            'ns2:price': { 'ns2:amount': '61000', 'ns2:type': 'MSRP' },
          },
          'ns2:options': [
            {
              'ns2:id': 'PKG',
              'ns2:type': 'PACKAGE',
              'ns2:price': { 'ns2:amount': '-1', 'ns2:type': 'ITEM' },
              'ns2:implied': {
                'ns2:id': 'CHILD',
                'ns2:type': 'BOOLEAN',
                'ns2:price': { 'ns2:amount': '0', 'ns2:type': 'ITEM' },
              },
            },
          ],
        },
      },
    };
    const tree = mercedesOptionTree(raw, 'FIXTURE', 2027);
    expect(tree.options).toHaveLength(2);
    expect(mercedesPrice(tree, ['PKG'])).toBeNull();
    expect(() => mercedesOptionTree(raw, 'FIXTURE', 2026)).toThrow(/year mismatch/);
  });
  it('reads JSON literals and the reviewed bare metadata fields without evaluating surrounding scripts', () => {
    const value = { nested: ['brace } in string', { escaped: '\\"' }] };
    expect(
      mercedesJson(`untrusted(); MODEL: ${JSON.stringify(value)}; other();`, /MODEL:\s*/),
    ).toEqual(value);
    expect(() => mercedesJson('MODEL: (() => process.exit())()', /MODEL:\s*/)).toThrow(
      /JSON container/,
    );
    expect(() => mercedesJson('MODEL: {"a":[]', /MODEL:\s*/)).toThrow(/Truncated/);
    const metadata = `${context} mbNafta.ns('pageData').vehicle = { model: "FIXTURE", name: "Fixture", class: "TEST", year: "2027", bodyStyle: "SUV", msrp: "61000", unsafe: process.exit(), };`;
    const item = (tag: 'li' | 'div', name: string, value: string) =>
      `<${tag} class="model-specs-list__item"><span class="model-specs-list__item-name">${name}</span><span class="model-specs-list__item-value">${value}</span></${tag}>`;
    const html =
      metadata + item('li', 'Overall length (B)', '4,716&nbsp;mm') + item('div', 'Power', '255 hp');
    const parsed = mercedesModelPage(html, 'FIXTURE', 2027);
    expect(parsed.specifications).toEqual([
      { name: 'Overall length (B)', value: '4,716 mm' },
      { name: 'Power', value: '255 hp' },
    ]);
    expect(() => mercedesModelPage(html, 'FIXTURE', 2026)).toThrow(/year\/model mismatch/);
    expect(() => mercedesModelPage(metadata, 'FIXTURE', 2027)).toThrow(/specifications are empty/);
    expect(() => mercedesContext(context.replace("'ca'", "'us'"), false)).toThrow(
      /Canadian country/,
    );
    expect(() => mercedesContext(context.replace("'CAD'", "'USD'"), false)).toThrow(
      /Canadian currency/,
    );
    expect(mercedesText('&#xE9;&amp;&nbsp;<b>roof</b>')).toBe('é& roof');
  });

  it('joins ratings only on exact name and agreeing powertrain identity', () => {
    const links = mercedesRatingLinks(manufacturerCatalog, snapshot, nrcanSnapshot);
    expect(Object.keys(links)).toHaveLength(51);
    const rating = (id: number) => nrcanSnapshot.records.find((r) => r.RecordId === id)!;
    expect(rating(links['mercedes-ca-2027-e450w4']!).Model).toBe('E 450 4MATIC Sedan');
    // The standard 20-inch all-season tires select the all-season rating.
    expect(rating(links['mercedes-ca-2027-glc400e4']!).Model).toBe(
      'GLC 400 4MATIC Electric SUV (20" All-Season Tires)',
    );
    // Two ratings could describe the standard CLA 250+, so neither is chosen.
    expect(links['mercedes-ca-2027-cla250e']).toBeUndefined();
    const linked = catalog.cars.find((c) => c.id === 'mercedes-ca-2027-e450w4')!;
    expect(linked.governmentRating?.recordId).toBe(links['mercedes-ca-2027-e450w4']);
    expect(linked.facts.fuelCombinedL100km.sourceUrl).toContain(
      `/VehicleReport/${links['mercedes-ca-2027-e450w4']}`,
    );
    for (const id of Object.keys(links))
      expect(
        manufacturerCatalog.cars.find((c) => c.id === id)!.facts.fuelCombinedL100km.value,
      ).toBeNull();

    const changed = (key: string, name: string, value: string) => {
      const copy = structuredClone(snapshot);
      copy.cars.find((r) => r.key === key)!.specifications.find((s) => s.name === name)!.value =
        value;
      return mercedesRatingLinks(manufacturerCatalog, copy, nrcanSnapshot);
    };
    expect(
      changed('2027/E450W4', 'Engine', '2.0L inline-4 turbo with mild hybrid drive')[
        'mercedes-ca-2027-e450w4'
      ],
    ).toBeUndefined();
    expect(
      changed('2027/E450W4', 'Automatic transmission', '8G-DCT 8-speed dual-clutch automatic')[
        'mercedes-ca-2027-e450w4'
      ],
    ).toBeUndefined();
    expect(
      changed('2027/E450W4', 'Fuel requirement', 'Regular unleaded gasoline')[
        'mercedes-ca-2027-e450w4'
      ],
    ).toBeUndefined();
    const summer = rating(
      changed('2027/GLC400E4', 'Tires', '235/50R20 front and 265/45R20 rear, summer performance')[
        'mercedes-ca-2027-glc400e4'
      ]!,
    );
    expect(summer.Model).toBe('GLC 400 4MATIC Electric SUV (20" Summer Tires)');
  });
  it('refuses an identity join onto a configuration with its own consumption', () => {
    const base = structuredClone(manufacturerCatalog);
    base.cars.find((c) => c.id === 'mercedes-ca-2027-e450w4')!.facts.fuelCombinedL100km = {
      value: 9.9,
      source: 'mercedes-ca-2027-e450w4-specs',
      note: 'Test value.',
    };
    expect(() =>
      expandCatalog(
        base,
        nrcanSnapshot,
        {},
        undefined,
        {},
        {
          'mercedes-ca-2027-e450w4': mercedesRatingLinks(
            manufacturerCatalog,
            snapshot,
            nrcanSnapshot,
          )['mercedes-ca-2027-e450w4']!,
        },
      ),
    ).toThrow('Review the retail-to-rating mapping');
  });
});
