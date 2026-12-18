import type { Car } from '@oss/car-catalog';

export type Item = NonNullable<Car['equipment']>[number];
export const priorities = [
  'Doesn’t matter',
  'Must have',
  'Nice to have',
  'Avoid',
  'Must exclude',
] as const;
export type Priority = (typeof priorities)[number];
export interface Choices {
  preferences: Record<string, Priority>;
  fuels: string[];
  drives: string[];
  province: string;
  budget: string;
  strict: boolean;
  prices: Record<string, string>;
  years: string;
}
export const emptyChoices: Choices = {
  preferences: {},
  fuels: [],
  drives: [],
  province: '',
  budget: '',
  strict: false,
  prices: {},
  years: '5',
};
export const provinces = [
  'AB',
  'BC',
  'MB',
  'NB',
  'NL',
  'NS',
  'NT',
  'NU',
  'ON',
  'PE',
  'QC',
  'SK',
  'YT',
];
export function moneyInput(value: string | undefined) {
  return value?.trim() && Number.isFinite(+value) && +value > 0 && +value <= 10000000
    ? +value
    : null;
}
export function price(car: Car, choices: Choices) {
  const personal = moneyInput(choices.prices[car.id]);
  if (personal !== null) return { amount: personal, basis: 'Personal price' };
  const regional = car.publishedPrice;
  if (regional && (!choices.province || choices.province === regional.province))
    return { amount: regional.value, basis: regional.province + ' before tax' };
  return { amount: car.facts.msrpCad.value, basis: 'Base MSRP' };
}
export function difference(a: ReturnType<typeof price>, b: ReturnType<typeof price>) {
  if (a.amount === null || b.amount === null || a.basis !== b.basis) return null;
  return Math.round((a.amount - b.amount) * 100) / 100;
}
export function equipment(car: Car, name: string) {
  const rows = car.equipment?.filter((item) => item.name === name) ?? [];
  const first = rows[0];
  if (
    !first ||
    rows.some(
      (row) =>
        row.state !== first.state ||
        row.wording !== first.wording ||
        row.extra !== first.extra ||
        row.package !== first.package,
    )
  )
    return undefined;
  return first;
}
export function included(item: Item | undefined) {
  return item?.state === 'Standard' || item?.state === 'Included';
}
export function assess(car: Car, choices: Choices, ruled: Set<string>) {
  const missing: string[] = [],
    unknown: string[] = [],
    benefits: string[] = [],
    drawbacks: string[] = [];
  const cost = price(car, choices);
  const budget = moneyInput(choices.budget);
  if (choices.budget && budget === null) unknown.push('Enter a valid budget');
  if (choices.prices[car.id] && moneyInput(choices.prices[car.id]) === null)
    unknown.push('Enter a valid personal price');
  for (const [name, priority] of Object.entries(choices.preferences)) {
    const item = equipment(car, name);
    const present = included(item);
    const absent = item?.state === 'Unavailable';
    if (priority === 'Must have' && present && item?.package && cost.amount === null)
      unknown.push('Equipped price for ' + item.package);
    if (priority === 'Must have' && !present) {
      if (!item) unknown.push(name);
      else
        missing.push(
          name +
            (item.package
              ? ' · requires ' + item.package
              : item.state === 'Optional'
                ? ' · requires option'
                : ''),
        );
    }
    if (priority === 'Must exclude' && !absent) {
      if (present) missing.push('Exclude ' + name);
      else unknown.push('Verify absence of ' + name);
    }
    if (priority === 'Nice to have' && present) benefits.push(name);
    if (priority === 'Avoid' && present) drawbacks.push(name);
  }
  if (choices.fuels.length && !choices.fuels.includes(car.fuel)) {
    if (car.fuel === 'Gasoline / hybrid') unknown.push('Powertrain');
    else missing.push('Powertrain');
  }
  if (choices.drives.length && !choices.drives.includes(car.drivetrain)) {
    if (car.drivetrain === 'Not verified') unknown.push('Drivetrain');
    else missing.push('Drivetrain');
  }
  const over = budget !== null && cost.amount !== null ? Math.max(0, cost.amount - budget) : 0;
  if (choices.strict && budget !== null) {
    if (cost.amount === null) unknown.push('Price');
    else if (over) missing.push('Budget');
  }
  if (car.recordKind !== 'retail-trim') unknown.push('Exact retail configuration');
  const excluded = ruled.has(car.id);
  const eligible = !excluded && !missing.length && !unknown.length;
  const stretch = !!budget && (over > 0 || cost.amount === null);
  const status = excluded
    ? 'Ruled out'
    : missing.length
      ? 'Does not qualify'
      : unknown.length
        ? 'Needs verification'
        : stretch
          ? 'Stretch option'
          : 'Confirmed match';
  return {
    car,
    cost,
    missing,
    unknown,
    benefits,
    drawbacks,
    over,
    excluded,
    eligible,
    stretch,
    status,
  };
}
export type Assessment = ReturnType<typeof assess>;
export function recommendation(rows: Assessment[], choices: Choices) {
  const eligible = rows.filter((r) => r.eligible);
  if (!eligible.length) return 'No confirmed match';
  if (eligible.length === 1)
    return 'Only eligible choice · ' + eligible[0]!.car.model + ' ' + eligible[0]!.car.trim;
  // Require a clear advantage without trading away a stated benefit or assuming missing evidence.
  const winner = eligible.find((a) =>
    eligible.every((b) => {
      if (a === b) return true;
      if (a.stretch && !b.stretch) return false;
      let better =
        !a.stretch && b.stretch && b.cost.amount !== null && a.cost.basis === b.cost.basis;
      for (const [name, priority] of Object.entries(choices.preferences)) {
        if (priority !== 'Nice to have' && priority !== 'Avoid') continue;
        const left = equipment(a.car, name),
          right = equipment(b.car, name);
        if (!left || !right) return false;
        if (included(left) === included(right)) continue;
        // A factory option outside this configuration isn't included in its price.
        if (included(left) !== (priority === 'Nice to have')) return false;
        better = true;
      }
      return better;
    }),
  );
  return winner
    ? 'Recommended · ' +
        winner.car.year +
        ' ' +
        winner.car.model +
        ' ' +
        winner.car.trim +
        ' ' +
        (winner.car.variant ?? '')
    : 'Close call';
}
export function sameFamily(a: Car, b: Car) {
  return (
    a.year === b.year &&
    a.model === b.model &&
    a.make === b.make &&
    a.recordKind === 'retail-trim' &&
    b.recordKind === 'retail-trim'
  );
}
// Only complete, manufacturer-validated configurations are candidates. Their listed
// prices already include all selected packages, including shared dependencies.
export function optionsFor(car: Car, cars: Car[], choices: Choices, ruled: Set<string>) {
  const basis = price(car, choices).basis;
  return cars
    .filter((c) => sameFamily(car, c) && !ruled.has(c.id))
    .map((c) => assess(c, choices, ruled))
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        Number(a.cost.basis !== basis) - Number(b.cost.basis !== basis) ||
        (a.cost.amount ?? Infinity) - (b.cost.amount ?? Infinity),
    );
}
export function changes(from: Car, to: Car) {
  const added: string[] = [],
    removed: string[] = [],
    check: string[] = [],
    changed: string[] = [];
  for (const name of new Set(
    [...(from.equipment ?? []), ...(to.equipment ?? [])].map((i) => i.name),
  )) {
    const a = equipment(from, name),
      b = equipment(to, name);
    if (!a || !b) {
      check.push(name);
      continue;
    }
    if (included(a) && !included(b)) removed.push(name + ' · ' + b.state);
    else if (!included(a) && included(b)) added.push(name + ' · previously ' + a.state);
    else if (a.wording !== b.wording || a.state !== b.state)
      changed.push(name + ' · ' + a.wording + ' → ' + b.wording);
  }
  return { added, removed, changed, check };
}
