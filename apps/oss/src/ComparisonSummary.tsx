import type { Car } from '@oss/car-catalog';
import type { SummaryMetric } from './domain';
import { comparisonYears, fullName, configurationLabel, specificationDifference } from './domain';

const money = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  maximumFractionDigits: 0,
});
const number = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 1 });
const summaries: { metric: SummaryMetric; label: string; unit: string }[] = [
  { metric: 'msrpCad', label: 'Base price', unit: 'CAD' },
  { metric: 'seats', label: 'Seating', unit: 'seats' },
  { metric: 'cargoSeatsUpL', label: 'Cargo, seats up', unit: 'L' },
  { metric: 'rearLegroomMm', label: 'Rear legroom', unit: 'mm' },
];
function describe(reference: Car, other: Car, metric: SummaryMetric, unit: string) {
  const change = specificationDifference(reference, other, metric);
  const format = (n: number) =>
    metric === 'msrpCad' ? money.format(n) : `${number.format(n)} ${unit}`;
  // Keep the figure that is published; only the missing side is unknown.
  if (change.kind === 'unknown')
    return change.value !== null
      ? `${format(change.value)}; ${change.reason.toLowerCase()}`
      : change.reason;
  // Show both figures, but don't subtract measurements taken on different terms.
  if (change.kind === 'context')
    return change.referenceValue === change.value
      ? `Both publish ${format(change.value!)}; ${change.reason.toLowerCase()}`
      : `${format(change.value!)} vs ${format(change.referenceValue!)}; ${change.reason.toLowerCase()}`;
  if (change.kind === 'same') return `Same published figure (${format(change.value!)})`;
  return `${format(Math.abs(change.delta))} ${change.delta > 0 ? 'more' : metric === 'seats' ? 'fewer' : 'less'}`;
}
export function ComparisonSummary({
  years,
  onYearsChange,
  kilometres,
  onEditEnergy,
  selected,
  energyCost,
  referenceId,
  onReferenceChange,
}: {
  years: number;
  onYearsChange: (years: number) => void;
  kilometres: number;
  onEditEnergy: () => void;
  selected: Car[];
  energyCost: (car: Car) => number | null;
  referenceId: string;
  onReferenceChange: (id: string) => void;
}) {
  const reference = selected.find((car) => car.id === referenceId) ?? selected[0];
  if (!reference || selected.length < 2) return null;
  const referenceEnergy = energyCost(reference);
  const costs = selected.map((car) => {
    const price = car.facts.msrpCad.value;
    const annual = energyCost(car);
    const running = annual === null ? null : annual * years;
    return {
      car,
      price,
      annual,
      running,
      total: price === null || running === null ? null : price + running,
    };
  });
  const baseline = costs.find((item) => item.car.id === reference.id)!;
  const maximum = Math.max(1, ...costs.map((item) => item.total ?? 0));
  return (
    <section className="comparison-summary" aria-labelledby="comparison-summary-title">
      <div className="comparison-summary-heading">
        <div>
          <h3 id="comparison-summary-title">Key differences</h3>
          <p>Compare each option with your reference vehicle.</p>
        </div>
        <label>
          Time frame
          <select value={years} onChange={(event) => onYearsChange(Number(event.target.value))}>
            {comparisonYears.map((value) => (
              <option key={value} value={value}>
                {value} {value === 1 ? 'year' : 'years'}
              </option>
            ))}
          </select>
        </label>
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
      <div className="cost-heading">
        <h4>
          Base price + {years} {years === 1 ? 'year' : 'years'} of energy · CAD
        </h4>
        <button className="text-button" type="button" onClick={onEditEnergy}>
          {Number.isFinite(kilometres) && `${number.format(kilometres)} km/year · `}Edit driving
          costs
        </button>
      </div>
      <div className="cost-grid" aria-live="polite">
        {costs.map(({ car, price, running, annual, total }) => {
          const delta = total === null || baseline.total === null ? null : total - baseline.total;
          const premium = price === null || baseline.price === null ? null : price - baseline.price;
          const savings =
            annual === null || referenceEnergy === null ? null : referenceEnergy - annual;
          const crossover = premium && savings && premium / savings > 0 ? premium / savings : null;
          return (
            <div className="cost-option" key={car.id}>
              <div>
                <strong>
                  {car.year} {car.make} {car.model}
                </strong>
                <p>
                  {configurationLabel(car)} · {car.fuel}
                </p>
              </div>
              <div className="cost-result">
                <strong>{total === null ? 'Unavailable' : money.format(total)}</strong>
                {car.id === reference.id ? (
                  <span>Reference</span>
                ) : (
                  delta !== null && (
                    <span className={delta < 0 ? 'saving' : ''}>
                      {delta === 0
                        ? 'Same estimate'
                        : `${money.format(Math.abs(delta))} ${delta < 0 ? 'less' : 'more'}`}
                    </span>
                  )
                )}
              </div>
              <div className="cost-bar" aria-hidden="true">
                {total !== null && (
                  <>
                    <i style={{ width: `${(price! / maximum) * 100}%` }} />
                    <i style={{ width: `${(running! / maximum) * 100}%` }} />
                  </>
                )}
              </div>
              <div className="cost-key">
                <span>Base {price === null ? 'unverified' : money.format(price)}</span>
                <span>Energy {running === null ? 'unavailable' : money.format(running)}</span>
              </div>
              {crossover !== null && (
                <p>
                  {premium! > 0 ? 'This vehicle' : 'The reference vehicle'} recovers its higher base
                  price through energy savings in{' '}
                  {crossover < 1
                    ? 'under a year'
                    : crossover > 20
                      ? 'over 20 years'
                      : `about ${number.format(crossover)} ${number.format(crossover) === '1' ? 'year' : 'years'}`}
                  .
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="cost-limits">
        Assumes constant driving and energy prices. Excludes freight/PDI, fees, taxes, incentives,
        financing, insurance, maintenance and resale value.
      </p>
      <div className="comparison-summary-vehicles">
        {selected
          .filter((car) => car.id !== reference.id)
          .map((car) => {
            const cost = energyCost(car);
            const energyDelta =
              referenceEnergy === null || cost === null
                ? null
                : Math.round(cost) - Math.round(referenceEnergy);
            return (
              <article
                className="comparison-summary-vehicle"
                key={car.id}
                aria-label={`Differences for ${fullName(car)}`}
              >
                <h4>
                  {car.make} {car.model}
                </h4>
                <p>
                  {car.year ?? 'Year unverified'} · {configurationLabel(car)}
                </p>
                <dl>
                  {summaries.map(({ metric, label, unit }) => (
                    <div key={metric}>
                      <dt>{label}</dt>
                      <dd>{describe(reference, car, metric, unit)}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>Energy estimate</dt>
                    <dd>
                      {energyDelta === null
                        ? referenceEnergy === null && cost === null
                          ? 'Not available for either vehicle at these inputs'
                          : `Not available for ${cost === null ? 'this vehicle' : 'the reference vehicle'} at these inputs`
                        : energyDelta === 0
                          ? 'Same estimated annual energy cost'
                          : `${money.format(Math.abs(energyDelta))}/year ${energyDelta > 0 ? 'more' : 'less'} at the current assumptions`}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
      </div>
      <p className="comparison-summary-note">
        Check source notes when measurements differ. Use a test drive to compare comfort. Full
        specifications and sources follow.
      </p>
    </section>
  );
}
