import { describe, it, expect } from 'vitest';
import { catalog } from '@oss/car-catalog';
import type { Car } from '@oss/car-catalog';
import {
  assess,
  changes,
  difference,
  emptyChoices,
  equipment,
  optionsFor,
  price,
  recommendation,
} from './decisions';
import type { Choices, Item } from './decisions';

const car = (id: string) => catalog.cars.find((c) => c.id === id)!;
const mini = car('mini-ca-2027-27yd-305-38-standard');
const equipped = car('mini-ca-2027-27yd-305-38-zyu-zz0');
const genesis = car('genesis-ca-2027-1046-g8cs4k2dga00');
const rules: Choices = {
  ...emptyChoices,
  preferences: { 'Ventilated front seats': 'Must have' },
  budget: '60000',
};
const excluded = new Set<string>();
describe('comparison evidence and choices', () => {
  it('distinguishes inclusions, gaps and contradictions', () => {
    const item = equipment(genesis, 'Ventilated front seats')!;
    expect(item.state).toBe('Standard');
    expect(equipment(genesis, 'Heated wiper blades')).toBeUndefined();
    expect(
      equipment({ ...genesis, equipment: [item, { ...item, state: 'Unavailable' }] }, item.name),
    ).toBeUndefined();
    expect(assess(mini, rules, excluded).status).toBe('Needs verification');
    expect(assess(genesis, rules, new Set([genesis.id])).eligible).toBe(false);
  });
  it('respects the equipped cost once and keeps flexible and mandatory budgets distinct', () => {
    const items: Item[] = ['Ventilated front seats', 'Heated rear seats'].map((name) => ({
      name,
      category: 'Comfort',
      wording: name,
      source: 'fixture',
      state: 'Included',
      package: 'Comfort',
      extra: 4000,
    }));
    const c: Car = {
      ...mini,
      equipment: items,
      facts: { ...mini.facts, msrpCad: { ...mini.facts.msrpCad, value: 62000 } },
    };
    const preferences: Choices['preferences'] = {
      ...rules.preferences,
      'Heated rear seats': 'Must have',
    };
    expect(assess(c, { ...rules, preferences }, excluded)).toMatchObject({
      eligible: true,
      over: 2000,
      status: 'Stretch option',
    });
    expect(assess(c, { ...rules, preferences, strict: true }, excluded).eligible).toBe(false);
    expect(
      assess(
        { ...c, equipment: items.map((i) => ({ ...i, state: 'Package only' })) },
        rules,
        excluded,
      ).eligible,
    ).toBe(false);
  });
  it('uses factory combinations and reports package changes', () => {
    const options = optionsFor(
      mini,
      [mini, equipped],
      { ...emptyChoices, preferences: { 'Advanced Driver Assistance Package': 'Must have' } },
      excluded,
    );
    expect(options[0]?.car.id).toBe(equipped.id);
    expect(difference(options[0]!.cost, options[1]!.cost)).toBe(2350);
    expect(changes(mini, equipped).added).toHaveLength(2);
    expect(changes(equipped, mini).removed).toHaveLength(2);
  });
  it('withholds mixed prices and keeps personal prices separate', () => {
    expect(difference(price(mini, emptyChoices), price(genesis, emptyChoices))).toBeNull();
    expect(price(genesis, { ...emptyChoices, province: 'ON' }).amount).toBeNull();
    expect(price(genesis, { ...emptyChoices, prices: { [genesis.id]: '48000' } }).amount).toBe(
      48000,
    );
    expect(price(genesis, emptyChoices).amount).not.toBe(48000);
  });
  it('leaves close calls unresolved and distinguishes mandatory absence from Avoid', () => {
    const avoid: Choices = { ...emptyChoices, preferences: { 'Panoramic sunroof': 'Avoid' } };
    const mandatory: Choices = {
      ...emptyChoices,
      preferences: { 'Panoramic sunroof': 'Must exclude' },
    };
    const rows = [mini, genesis].map((c) => assess(c, avoid, excluded));
    expect(rows[1]?.eligible).toBe(true);
    expect(recommendation(rows, avoid)).toBe('Close call');
    expect(
      recommendation(
        [mini, genesis].map((c) => assess(c, mandatory, excluded)),
        mandatory,
      ),
    ).toBe('No confirmed match');
  });
  it('keeps years and source references independent', () => {
    const older = car('genesis-ca-2026-1026-g8cs4k2dga00');
    expect(older.equipment?.length).toBeGreaterThan(0);
    expect(
      older.equipment?.every(
        (e) => older.sourceIds.includes(e.source) && !genesis.sourceIds.includes(e.source),
      ),
    ).toBe(true);
    expect(catalog.cars.some((c) => equipment(c, 'Third seating row'))).toBe(true);
    expect(
      catalog.cars.find((c) => c.id === 'bmw-ca-2027-2750-53fj-s02te')?.equipment?.length,
    ).toBeGreaterThan(1);
    expect(equipment(car('mercedes-ca-2027-e350w4'), 'Automatic transmission')?.wording).toContain(
      '9G-TRONIC',
    );
  });
});
