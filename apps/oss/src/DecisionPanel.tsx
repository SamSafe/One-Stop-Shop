import { useMemo, useState } from 'react';
import { catalog } from '@oss/car-catalog';
import type { Car } from '@oss/car-catalog';
import type { Choices, Assessment } from './decisions';
import {
  assess,
  optionsFor,
  provinces,
  difference,
  recommendation,
  moneyInput,
  sameFamily,
  included,
} from './decisions';
import { fullName } from './domain';
import { currency } from './catalogView';
import { ChangeList } from './Equipment';
import { ruledOutIds } from './buying';
import type { TestDriveReview } from './buying';

const all = catalog.cars;
const fuels = [...new Set(all.map((c) => c.fuel))].filter((f) => f !== 'Gasoline / hybrid').sort();
const drives = ['FWD', 'RWD', 'AWD', '4WD'];
const money = (n: number | null) => (n === null ? 'Unverified' : currency.format(n));
function gap(row: Assessment, reference: Assessment) {
  const amount = difference(row.cost, reference.cost);
  return amount === null
    ? 'No comparable premium · verify prices and included charges'
    : amount === 0
      ? 'Same price'
      : money(Math.abs(amount)) + (amount > 0 ? ' more' : ' less') + ' than reference';
}
function Reasons({ row }: { row: Assessment }) {
  return (
    <>
      {row.missing.length > 0 && <p>Misses: {row.missing.join(', ')}</p>}
      {row.unknown.length > 0 && <p>Check: {row.unknown.join(', ')}</p>}
      {row.benefits.length > 0 && <p>Matches: {row.benefits.join(', ')}</p>}
      {row.drawbacks.length > 0 && <p>Prefer to avoid: {row.drawbacks.join(', ')}</p>}
      {row.over > 0 && <p>{money(row.over)} above budget</p>}
      {row.stretch && row.cost.amount === null && <p>Budget needs verification</p>}
      {row.excluded && <p>Change your latest test-drive verdict to reconsider.</p>}
    </>
  );
}

function Alternatives({
  row,
  choices,
  ruled,
  selected,
  replace,
}: {
  row: Assessment;
  choices: Choices;
  ruled: Set<string>;
  selected: Car[];
  replace: (id: string) => void;
}) {
  const [candidate, setCandidate] = useState('');
  const variants = useMemo(
    () => optionsFor(row.car, all, choices, ruled),
    [row.car, choices, ruled],
  );
  const other = variants.filter((v) => v.car.id !== row.car.id);
  const best = variants.find(
    (v) => v.eligible && v.cost.amount !== null && v.cost.basis === row.cost.basis,
  );
  const preview = other.find((r) => r.car.id === candidate);
  const base = variants
    .filter(
      (v) =>
        v.car.trim === row.car.trim && v.cost.basis === row.cost.basis && v.cost.amount !== null,
    )
    .sort((a, b) => a.cost.amount! - b.cost.amount!)[0];
  if (!other.length) return <p>No other verified configurations for this model year.</p>;
  return (
    <details className="alternatives">
      <summary>Compare trims &amp; packages ({other.length})</summary>
      <p>
        Only cataloged combinations are listed. Other selections may conflict or lack verification.
        Each price already includes the listed packages.
      </p>
      {base && <p>Lowest listed for this trim · {money(base.cost.amount)}</p>}
      {best ? (
        <p>
          Lowest qualifying {best.cost.basis}: {fullName(best.car)} · {money(best.cost.amount)}
        </p>
      ) : (
        <p>No qualifying alternative with a verified price on this basis.</p>
      )}
      <label>
        Preview configuration
        <select value={candidate} onChange={(e) => setCandidate(e.target.value)}>
          <option value="">Choose an alternative</option>
          {other.map((v) => (
            <option key={v.car.id} value={v.car.id}>
              {money(v.cost.amount)} · {fullName(v.car)}
            </option>
          ))}
        </select>
      </label>
      {preview && (
        <div className="preview">
          <strong>{fullName(preview.car)}</strong>
          <p>
            {preview.status} · {money(preview.cost.amount)} {preview.cost.basis}
          </p>
          <p>{gap(preview, row).replace('reference', 'current choice')}</p>
          <Reasons row={preview} />
          {preview.car.equipment?.filter(included).map((item) =>
            item.conditions?.map((condition) => (
              <p key={item.name + condition}>
                {item.name} · {condition}
              </p>
            )),
          )}
          <ChangeList from={row.car} to={preview.car} />
          <p>
            Check prerequisites and any unverified features before switching. Prices entered for
            this vehicle stay with it.
          </p>
          <button
            className="button secondary"
            disabled={selected.some((c) => c.id === preview.car.id)}
            onClick={() => replace(preview.car.id)}
          >
            Apply configuration
          </button>
        </div>
      )}
    </details>
  );
}
export function DecisionPanel({
  selected,
  referenceId,
  choices,
  update,
  reviews,
  energyCost,
  onSelect,
  onReferenceChange,
}: {
  selected: Car[];
  referenceId: string;
  choices: Choices;
  update: (value: Choices) => void;
  reviews: TestDriveReview[];
  energyCost: (car: Car) => number | null;
  onSelect: (ids: string[]) => void;
  onReferenceChange: (id: string) => void;
}) {
  const [undo, setUndo] = useState<{ old: string; next: string } | null>(null);
  const ruled = useMemo(() => new Set(ruledOutIds(reviews)), [reviews]);
  const rows = selected.map((c) => assess(c, choices, ruled));
  const reference = rows.find((r) => r.car.id === referenceId) ?? rows[0]!;
  const active = !!(
    Object.keys(choices.preferences).length ||
    choices.fuels.length ||
    choices.drives.length ||
    moneyInput(choices.budget)
  );
  const result = active ? recommendation(rows, choices) : '';
  const years = Number(choices.years);
  const replace = (old: string, next: string) => {
    onSelect(selected.map((c) => (c.id === old ? next : c.id)));
    if (old === referenceId) onReferenceChange(next);
  };
  const alternatives = useMemo(() => {
    if (!active) return [];
    const candidates = all
      .filter(
        (c) =>
          c.recordKind === 'retail-trim' &&
          !selected.some((s) => sameFamily(s, c)) &&
          !ruled.has(c.id) &&
          c.facts.msrpCad.value !== null,
      )
      .map((car) => assess(car, choices, ruled))
      .filter(
        (r) =>
          r.eligible &&
          !r.stretch &&
          !r.drawbacks.length &&
          Object.entries(choices.preferences).every(
            ([key, p]) =>
              p !== 'Nice to have' || r.car.equipment?.some((i) => i.name === key && included(i)),
          ),
      );
    return candidates.sort((a, b) => a.cost.amount! - b.cost.amount!).slice(0, 3);
  }, [active, selected, choices, ruled]);
  const closest = rows
    .filter((r) => !r.excluded)
    .sort(
      (a, b) =>
        a.missing.length + a.unknown.length - b.missing.length - b.unknown.length ||
        a.missing.length - b.missing.length ||
        a.over - b.over,
    )[0];
  return (
    <section id="decision" className="work-section" aria-label="Buying decision">
      <h3>Prices &amp; priorities</h3>
      <p>
        Choose only what matters. Selections in each group are alternatives. Every mandatory
        condition must be verified.
      </p>
      <div className="work-controls">
        <label>
          Budget (CAD)
          <input
            type="number"
            min="1"
            max="10000000"
            placeholder="Flexible"
            value={choices.budget}
            onChange={(e) => update({ ...choices, budget: e.target.value })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={choices.strict}
            onChange={(e) => update({ ...choices, strict: e.target.checked })}
          />{' '}
          Mandatory budget
        </label>
        <label>
          Pricing region
          <select
            value={choices.province}
            onChange={(e) => update({ ...choices, province: e.target.value })}
          >
            <option value="">As published</option>
            {provinces.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Years of ownership
          <input
            type="number"
            min="1"
            max="50"
            value={choices.years}
            onChange={(e) => update({ ...choices, years: e.target.value })}
          />
        </label>
      </div>
      {(['fuels', 'drives'] as const).map((key) => (
        <fieldset className="work-controls" key={key}>
          <legend>{key === 'fuels' ? 'Acceptable powertrains' : 'Acceptable drivetrains'}</legend>
          {(key === 'fuels' ? fuels : drives).map((f) => (
            <label key={f}>
              <input
                type="checkbox"
                checked={choices[key].includes(f)}
                onChange={(e) =>
                  update({
                    ...choices,
                    [key]: e.target.checked
                      ? [...choices[key], f]
                      : choices[key].filter((x) => x !== f),
                  })
                }
              />
              {f}
            </label>
          ))}
        </fieldset>
      ))}
      {active && (
        <div className="verdict" aria-live="polite">
          <strong>{result}</strong>
          {result === 'Close call' ? (
            <p>
              Which matters more to you: the price gap or the equipment differences? Mark a deciding
              feature as mandatory to narrow the group.
            </p>
          ) : result === 'No confirmed match' ? (
            <p>
              {closest
                ? 'Smallest compromise to review: ' +
                  fullName(closest.car) +
                  '. ' +
                  [...closest.missing, ...closest.unknown].join(', ')
                : 'All choices are ruled out.'}{' '}
              Your requirements are unchanged.
            </p>
          ) : (
            <p>
              Based on your mandatory conditions and stated preferences. Review the compromises
              below.
            </p>
          )}
          {Object.entries(choices.preferences).map(([key, p]) => (
            <button
              className="text-button"
              key={key}
              onClick={() => {
                const next = { ...choices.preferences };
                delete next[key];
                update({ ...choices, preferences: next });
              }}
            >
              {p} · {key} ×
            </button>
          ))}
        </div>
      )}
      <p>
        Enter private prices on the same basis, including selected packages. These replace the
        decision price only and stay out of shared links.
      </p>
      {undo &&
        selected.some((c) => c.id === undo.next) &&
        !selected.some((c) => c.id === undo.old) && (
          <button
            className="button secondary"
            onClick={() => {
              replace(undo.next, undo.old);
              setUndo(null);
            }}
          >
            Undo configuration change
          </button>
        )}
      <div className="choice-grid">
        {rows.map((row) => {
          const c = row.car,
            annual = energyCost(c);
          return (
            <article key={c.id}>
              <h4>{fullName(c)}</h4>
              {(active || row.excluded) && (
                <>
                  <strong>{row.status}</strong>
                  <Reasons row={row} />
                </>
              )}
              <p>Base MSRP · {money(c.facts.msrpCad.value)}</p>
              {c.publishedPrice && (
                <p>
                  {c.publishedPrice.province} before tax · {money(c.publishedPrice.value)}.{' '}
                  {c.publishedPrice.note}
                </p>
              )}
              <label>
                Personal price (CAD)
                <input
                  type="number"
                  min="1"
                  max="10000000"
                  value={choices.prices[c.id] ?? ''}
                  onChange={(e) =>
                    update({ ...choices, prices: { ...choices.prices, [c.id]: e.target.value } })
                  }
                />
              </label>
              <p>
                <strong>{money(row.cost.amount)}</strong> · {row.cost.basis}
              </p>
              <p>{row === reference ? 'Comparison baseline' : gap(row, reference)}</p>
              <p>
                Energy over {choices.years || '—'} years ·{' '}
                {annual !== null && Number.isInteger(years) && years >= 1 && years <= 50
                  ? money(annual * years)
                  : 'Not available'}
              </p>
              <Alternatives
                row={row}
                selected={selected}
                choices={choices}
                ruled={ruled}
                replace={(id) => {
                  setUndo({ old: c.id, next: id });
                  replace(c.id, id);
                }}
              />
            </article>
          );
        })}
      </div>
      <p>
        Energy uses your annual distance and current rates held constant. Excludes financing,
        insurance, maintenance, depreciation, taxes and fees. Base MSRP excludes delivery and
        mandatory fees. Verify equipment and dealer terms.
      </p>
      {alternatives.length > 0 && (
        <details>
          <summary>Other options to explore</summary>
          {alternatives.map((r) => (
            <p key={r.car.id}>
              {fullName(r.car)} · {money(r.cost.amount)} {r.cost.basis}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
