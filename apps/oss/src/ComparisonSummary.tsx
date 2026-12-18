import type { Car } from '@oss/car-catalog';
import type { ComparisonLimits, Filters, LimitKey, SummaryMetric } from './domain';
import { fullName, configurationLabel, specificationDifference, numericLimits } from './domain';
import { budgetChoices, horsepowerChoices, legroomChoices, seatChoices } from './browsing';
import { currency } from './catalogView';

const controls = {
  budget: ['Max base MSRP', budgetChoices],
  minSeats: ['Minimum seats', seatChoices],
  minRearLegroom: ['Min rear legroom', legroomChoices],
  minHorsepower: ['Min horsepower', horsepowerChoices],
} as const;
const metrics = [
  ['msrpCad', 'Base MSRP', 'CAD'],
  ['seats', 'Seating', 'seats'],
  ['rearLegroomMm', 'Rear legroom', 'mm'],
  ['cargoSeatsUpL', 'Cargo, seats up', 'L'],
  ['horsepower', 'Power', 'hp'],
] as const;
const number = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 1 });
function format(metric: SummaryMetric, value: number, unit: string) {
  return metric === 'msrpCad'
    ? currency.format(value)
    : `${number.format(value)} ${unit === 'seats' && value === 1 ? 'seat' : unit}`;
}
function describe(reference: Car, car: Car, metric: SummaryMetric, unit: string) {
  const change = specificationDifference(reference, car, metric);
  if (change.kind === 'unknown' || change.kind === 'context') return change.reason;
  if (change.kind === 'same')
    return `Same published figure (${format(metric, change.value!, unit)})`;
  return `${format(metric, Math.abs(change.delta), unit)} ${change.delta > 0 ? 'more' : metric === 'seats' ? 'fewer' : 'less'}`;
}
function energyDifference(base: number | null, cost: number | null) {
  if (base === null || cost === null)
    return base === null && cost === null
      ? 'Not available for either vehicle at these inputs'
      : `Not available for ${cost === null ? 'this vehicle' : 'the reference vehicle'} at these inputs`;
  const delta = Math.round(cost) - Math.round(base);
  return delta === 0
    ? 'Same estimated annual energy cost'
    : `${currency.format(Math.abs(delta))}/year ${delta > 0 ? 'more' : 'less'}`;
}

export function ComparisonSummary({
  selected,
  energyCost,
  referenceId,
  onReferenceChange,
  filters,
  limits,
  onLimitsChange,
}: {
  selected: Car[];
  energyCost: (car: Car) => number | null;
  referenceId: string;
  onReferenceChange: (id: string) => void;
  filters: Filters;
  limits: ComparisonLimits;
  onLimitsChange: (limits: ComparisonLimits) => void;
}) {
  const reference = selected.find((car) => car.id === referenceId) ?? selected[0];
  if (!reference || selected.length < 2) return null;
  const effective = { ...filters, ...limits };
  const referenceEnergy = energyCost(reference);
  function changeLimit(key: LimitKey, raw: string) {
    const next = { ...limits };
    const value = raw ? Number(raw) : null;
    if (value === (filters[key] ?? null)) delete next[key];
    else next[key] = value;
    onLimitsChange(next);
  }
  return (
    <section className="comparison-summary" aria-labelledby="comparison-summary-title">
      <div className="comparison-summary-heading">
        <div>
          <h3 id="comparison-summary-title">Key differences</h3>
          <p>
            Differences are relative to the reference vehicle. These limits only affect this
            comparison.
          </p>
        </div>
        <label>
          Reference vehicle
          <select
            aria-label="Reference vehicle"
            value={reference.id}
            onChange={(event) => onReferenceChange(event.target.value)}
          >
            {selected.map((car) => (
              <option key={car.id} value={car.id}>
                {fullName(car)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="comparison-limits">
        {numericLimits.map(({ key, metric }) => {
          const [label, choices] = controls[key];
          const options = [
            ...new Set(
              [
                ...choices,
                filters[key],
                limits[key],
                ...selected
                  .map((car) => car.facts[metric].value)
                  .filter((n) => n !== null && Number.isInteger(n) && n > 0),
              ].filter((n): n is number => n != null),
            ),
          ].sort((a, b) => a - b);
          const unit = metrics.find(([name]) => name === metric)![2];
          return (
            <label key={key}>
              {label}
              <select
                aria-label={`${label} for comparison`}
                value={effective[key] ?? ''}
                onChange={(event) => changeLimit(key, event.target.value)}
              >
                <option value="">Any</option>
                {options.map((n) => (
                  <option key={n} value={n}>
                    {format(metric, n, unit)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <button
          type="button"
          className="text-button"
          disabled={!Object.keys(limits).length}
          onClick={() => onLimitsChange({})}
        >
          Reset to catalog
        </button>
      </div>
      <div className="comparison-summary-vehicles" aria-live="polite">
        {selected.map((car) => {
          const cost = energyCost(car);
          const isReference = car.id === reference.id;
          return (
            <article className="comparison-summary-vehicle" key={car.id} aria-label={fullName(car)}>
              <header>
                <span>
                  {car.year ?? 'Year unverified'} · {car.make}
                </span>
                <h4>{car.model}</h4>
                <p>{configurationLabel(car)}</p>
                {isReference && <b>Reference</b>}
              </header>
              <dl>
                {metrics.map(([metric, label, unit]) => {
                  const fact = car.facts[metric];
                  const value = fact.value;
                  const rule = numericLimits.find((item) => item.metric === metric);
                  const limit = rule && effective[rule.key];
                  const meets =
                    limit == null || value === null || !rule
                      ? null
                      : rule.atMost
                        ? value <= limit
                        : value >= limit;
                  return (
                    <div key={metric}>
                      <dt>{label}</dt>
                      <dd>
                        <strong>
                          {value === null
                            ? 'Not verified'
                            : (fact.qualifier ? 'Up to ' : '') + format(metric, value, unit)}
                        </strong>
                        {limit != null && (
                          <span className={meets ? 'limit-met' : 'limit-check'}>
                            {meets === null
                              ? 'Check limit'
                              : meets
                                ? 'Meets limit'
                                : rule?.atMost
                                  ? 'Over budget'
                                  : 'Below minimum'}
                          </span>
                        )}
                        {!isReference && <small>{describe(reference, car, metric, unit)}</small>}
                      </dd>
                    </div>
                  );
                })}
                <div>
                  <dt>Est. annual energy</dt>
                  <dd>
                    <strong>{cost === null ? 'Not available' : currency.format(cost)}</strong>
                    {!isReference && <small>{energyDifference(referenceEnergy, cost)}</small>}
                  </dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
      <p className="comparison-summary-note">
        Prices in CAD exclude freight/PDI, taxes and fees. Energy estimates use the driving inputs
        below. Check source notes for seating layouts, cargo measurements and engine versus combined
        system power.
      </p>
    </section>
  );
}
