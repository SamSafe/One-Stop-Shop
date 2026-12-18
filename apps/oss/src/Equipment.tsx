import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { catalog } from '@oss/car-catalog';
import type { Car } from '@oss/car-catalog';
import { equipment, priorities, changes, price } from './decisions';
import type { Choices, Priority } from './decisions';
import { fullName, configurationLabel } from './domain';
import { currency } from './catalogView';

const sources = new Map(catalog.sources.map((s) => [s.id, s]));
const baseline: [string, string][] = [
  ['Third seating row', 'Seating'],
  ['Ventilated front seats', 'Seating'],
  ['Heated rear seats', 'Seating'],
  ['Heated steering wheel', 'Interior'],
  ['Panoramic sunroof', 'Exterior'],
  ['Heated wiper blades', 'Exterior'],
  ['Heated exterior mirrors', 'Exterior'],
  ['Rain-sensing wipers', 'Exterior'],
  ['Automatic transmission', 'Powertrain'],
];
function Evidence({ car, name }: { car: Car; name: string }) {
  const item = equipment(car, name);
  if (!item)
    return (
      <span className="uncertain">
        {car.equipment?.some((x) => x.name === name) ? 'Conflicting evidence' : 'Unverified'}
      </span>
    );
  const source = sources.get(item.source);
  const detail = item.wording !== name && item.wording.length < 80 ? item.wording : '';
  return (
    <details className="proof">
      <summary>
        <span className={item.state === 'Standard' || item.state === 'Included' ? 'present' : ''}>
          {item.state}
        </span>
        {detail && <small>{detail}</small>}
        {item.package && item.package !== name && <small>{item.package}</small>}
        {item.extra !== undefined && (
          <small>
            {currency.format(item.extra)}{' '}
            {item.state === 'Included' ? 'included in price' : 'extra'}
          </small>
        )}
      </summary>
      <p>{fullName(car)}</p>
      <p>{item.wording}</p>
      {item.conditions?.map((condition) => (
        <p key={condition}>{condition}</p>
      ))}
      {source && (
        <>
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.publisher} ↗
          </a>
          <p>Reviewed {source.reviewedAt}</p>
          <p>{source.locator}</p>
        </>
      )}
    </details>
  );
}
export function Equipment({
  group,
  shown,
  choices,
  update,
}: {
  group: Car[];
  shown: Car[];
  choices: Choices;
  update: (next: Choices) => void;
}) {
  const [query, setQuery] = useState(''),
    [category, setCategory] = useState('All categories'),
    [shared, setShared] = useState(false);
  const rows = useMemo(() => {
    const features = new Map(baseline);
    for (const car of group)
      for (const item of car.equipment ?? [])
        if (!features.has(item.name)) features.set(item.name, item.category);
    for (const name of Object.keys(choices.preferences))
      if (!features.has(name)) features.set(name, 'Other');
    return [...features]
      .map(([name, category]) => {
        const evidence = group.map((car) => equipment(car, name));
        const known = evidence.filter((item) => item !== undefined);
        const signatures = new Set(
          known.map((item) => JSON.stringify([item.state, item.wording, item.package, item.extra])),
        );
        const kind =
          signatures.size > 1
            ? 'Difference'
            : known.length === 0
              ? 'Unknown'
              : known.length !== group.length
                ? 'Partial'
                : 'Shared';
        return {
          name,
          category,
          kind,
          text: [name, ...known.map((i) => i.wording)].join(' ').toLowerCase(),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [group, choices.preferences]);
  const search = query.trim().toLowerCase();
  const filtered = rows.filter(
    (r) =>
      (category === 'All categories' || r.category === category) &&
      search.split(/\s+/).every((term) => r.text.includes(term)),
  );
  const groups = [
    ['Difference', 'Confirmed differences'],
    ['Partial', 'Check remaining vehicles'],
    ['Shared', 'Shared equipment'],
    ['Unknown', 'Unverified across the group'],
  ] as const;
  return (
    <section className="equipment work-section" id="equipment" aria-label="Equipment differences">
      <div className="work-heading">
        <div>
          <h3>Equipment differences</h3>
          <p>Across {group.length} vehicles · Open a value for its Canadian source.</p>
        </div>
        <div className="work-controls">
          <label>
            Find a feature
            <input
              type="search"
              placeholder="Try heated seats"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {['All categories', ...new Set(rows.map((r) => r.category).sort())].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="work-controls">
        <label>
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{' '}
          Include shared equipment
        </label>
        <span>
          {filtered.filter((r) => r.kind === 'Difference').length} confirmed ·{' '}
          {filtered.filter((r) => r.kind === 'Partial').length} partially verified
        </span>
      </div>
      {!filtered.length && (
        <p className="panel-note">
          No matching equipment in this selection. Absence from the catalog does not establish
          unavailability.
        </p>
      )}
      {filtered.length > 0 && (
        <div
          className="feature-scroll"
          tabIndex={0}
          role="region"
          aria-label="Equipment by configuration"
          style={{ '--count': shown.length } as CSSProperties}
        >
          <div className="feature-line feature-head">
            <strong>Feature</strong>
            {shown.map((c) => {
              const cost = price(c, choices);
              return (
                <div key={c.id}>
                  <strong>
                    {c.year ?? 'Year unverified'} {c.make} {c.model}
                  </strong>
                  <small>{c.make === 'Genesis' ? c.trim : configurationLabel(c)}</small>
                  <small>
                    {cost.amount === null
                      ? 'Price unverified'
                      : currency.format(cost.amount) + ' · ' + cost.basis}
                  </small>
                </div>
              );
            })}
          </div>
          {!shared && !search && filtered.every((r) => r.kind === 'Shared') && (
            <p>These features match. Select Include shared equipment to see them.</p>
          )}
          {groups.map(([kind, label]) => {
            const list = filtered.filter((r) => r.kind === kind);
            if (!list.length || (kind === 'Shared' && !shared && !search)) return null;
            const body = list.map((r) => (
              <div className="feature-line" key={r.name}>
                <div>
                  <strong>{r.name}</strong>
                  <select
                    aria-label={'Priority for ' + r.name}
                    value={choices.preferences[r.name] ?? priorities[0]}
                    onChange={(e) => {
                      const next = { ...choices.preferences };
                      if (e.target.value === priorities[0]) delete next[r.name];
                      else next[r.name] = e.target.value as Priority;
                      update({ ...choices, preferences: next });
                    }}
                  >
                    {priorities.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </div>
                {shown.map((car) => (
                  <div key={car.id}>
                    <Evidence car={car} name={r.name} />
                  </div>
                ))}
              </div>
            ));
            return kind === 'Unknown' && !search ? (
              <details key={kind}>
                <summary className="group-title">
                  {label} ({list.length})
                </summary>
                {body}
              </details>
            ) : (
              <div key={kind}>
                <h4 className="group-title">
                  {label} ({list.length})
                </h4>
                {body}
              </div>
            );
          })}
        </div>
      )}
      <p>
        Unverified equipment may be available. Check the exact year, trim and package with the
        manufacturer.
      </p>
    </section>
  );
}

export function ChangeList({ from, to }: { from: Car; to: Car }) {
  const diff = changes(from, to);
  return (
    <div className="change-list">
      {(
        [
          ['Gains', diff.added],
          ['Losses', diff.removed],
          ['Changed', diff.changed],
          ['Check availability', diff.check],
        ] as const
      ).map(
        ([label, items]) =>
          items.length > 0 && (
            <details key={label} open={label !== 'Check availability' && items.length <= 4}>
              <summary>
                {label} ({items.length})
              </summary>
              <ul>
                {items.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </details>
          ),
      )}
    </div>
  );
}
