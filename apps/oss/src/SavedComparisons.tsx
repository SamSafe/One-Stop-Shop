import { useState, useEffect } from 'react';
import { z } from 'zod';
import { catalog } from '@oss/car-catalog';
import type { Car } from '@oss/car-catalog';
import { fullName, comparisonLimit } from './domain';
import type { EnergySettings, Weights } from './domain';
import { priorities, provinces } from './decisions';
import type { Choices } from './decisions';
import { downloadFile } from './download';

const key = 'oss-comparisons-v1';
const changed = 'oss-comparisons-changed';
const word = z.string().min(1).max(500);
const input = z
  .string()
  .max(20)
  .regex(/^(?:\d+(?:\.\d+)?)?$/);
const weight = z.number().int().min(0).max(5);
const gas = z.number().min(0.01).max(5);
const schema = z
  .strictObject({
    version: z.literal(1),
    name: word,
    ids: z
      .array(word)
      .min(2)
      .max(comparisonLimit)
      .refine((a) => new Set(a).size === a.length),
    names: z.record(word, z.string().max(800)),
    snapshot: z.record(word, z.string().max(100)),
    reference: word,
    choices: z.strictObject({
      preferences: z.record(word, z.enum(priorities)),
      fuels: z.array(word).max(10),
      drives: z.array(word).max(5),
      province: z.enum(['', ...provinces]),
      budget: input,
      strict: z.boolean(),
      prices: z.record(word, input),
      years: input,
    }),
    weights: z.strictObject({
      price: weight,
      efficiency: weight,
      cargo: weight,
      room: weight,
      power: weight,
    }),
    energy: z.strictObject({
      kilometres: z.number().min(0).max(200000),
      fuelPrice: gas,
      electricityPrice: z.number().min(0).max(2),
      electricFraction: z.number().min(0).max(1),
      premiumPrice: gas.optional(),
      dieselPrice: gas.optional(),
      e85Price: gas.optional(),
    }),
  })
  .refine((s) => s.ids.includes(s.reference));
type Saved = z.infer<typeof schema>;
const list = z.array(schema).max(100);
function read() {
  const raw = localStorage.getItem(key);
  return raw === null ? [] : list.parse(JSON.parse(raw));
}
function write(records: Saved[]) {
  localStorage.setItem(key, JSON.stringify(list.parse(records)));
  window.dispatchEvent(new Event(changed));
}
function fingerprint(car: Car) {
  const facts = JSON.stringify([
    fullName(car),
    car.publishedPrice,
    car.equipment,
    car.availability,
    Object.values(car.facts).map((f) => [f.value, f.qualifier, f.note]),
  ]);
  let hash = 0;
  for (let i = 0; i < facts.length; i++) hash = (Math.imul(hash, 31) + facts.charCodeAt(i)) | 0;
  return String(hash);
}
export function SaveComparison({
  selected,
  reference,
  choices,
  energy,
  weights,
}: {
  selected: Car[];
  reference: string;
  choices: Choices;
  energy: EnergySettings;
  weights: Weights;
}) {
  const [name, setName] = useState(''),
    [message, setMessage] = useState('');
  return (
    <details className="work-panel">
      <summary>Save on this device</summary>
      <p>
        Includes your preferences, energy assumptions and private prices. Open saved comparisons
        from the catalog.
      </p>
      <form
        className="work-controls"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const ids = selected.map((c) => c.id);
            const entry = schema.parse({
              version: 1,
              name: name.trim(),
              ids,
              reference,
              choices: {
                ...choices,
                prices: Object.fromEntries(
                  Object.entries(choices.prices).filter(([id]) => ids.includes(id)),
                ),
              },
              energy,
              weights,
              names: Object.fromEntries(selected.map((c) => [c.id, fullName(c)])),
              snapshot: Object.fromEntries(selected.map((c) => [c.id, fingerprint(c)])),
            });
            write([...read(), entry]);
            setMessage('Saved ' + entry.name + ' on this device.');
            setName('');
          } catch {
            setMessage(
              'Could not save. Check inputs, storage access and the 100 comparison limit.',
            );
          }
        }}
      >
        <label>
          Comparison name
          <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="button primary">Save comparison</button>
      </form>
      <p aria-live="polite">{message}</p>
    </details>
  );
}
export function SavedComparisons({
  onRestore,
}: {
  onRestore: (record: Saved, notice: string) => void;
}) {
  const [records, setRecords] = useState<Saved[]>([]),
    [message, setMessage] = useState('');
  useEffect(() => {
    function refresh() {
      try {
        setRecords(read());
      } catch {
        setMessage('Saved comparisons unavailable. You can still compare without saving.');
      }
    }
    refresh();
    window.addEventListener(changed, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(changed, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return (
    <details className="saved-comparisons">
      <summary>Saved comparisons ({records.length})</summary>
      {records.map((s, i) => (
        <div className="work-controls" key={i}>
          <button
            className="text-button"
            onClick={() => {
              const notices = s.ids.flatMap((id) => {
                const c = catalog.cars.find((c) => c.id === id);
                return !c
                  ? ['Unavailable: ' + (s.names[id] ?? id)]
                  : fingerprint(c) !== s.snapshot[id]
                    ? ['Check updated details for ' + fullName(c)]
                    : [];
              });
              onRestore(s, notices.join(' · '));
            }}
          >
            Open {s.name}
          </button>
          <button
            className="text-button"
            onClick={() => {
              if (confirm('Remove ' + s.name + ' from this device?'))
                try {
                  write(
                    read().filter(
                      (entry, j) => j !== i || JSON.stringify(entry) !== JSON.stringify(s),
                    ),
                  );
                } catch {
                  setMessage('Unable to update saved comparisons.');
                }
            }}
          >
            Remove saved comparison
          </button>
        </div>
      ))}
      <p>Private backups include your entered prices. Import adds comparisons to this device.</p>
      <div className="work-controls">
        <button
          className="button secondary"
          disabled={!records.length}
          onClick={() => downloadFile(JSON.stringify(records), 'vehicle-comparisons.json')}
        >
          Export comparisons
        </button>
        <label>
          Import comparisons
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                if (file.size > 4000000) throw Error();
                const entries = list.parse(JSON.parse(await file.text()));
                write([...read(), ...entries]);
                setMessage('Imported ' + entries.length + ' comparisons.');
              } catch {
                setMessage(
                  'Import failed. Check the file, storage access and the 100 comparison limit.',
                );
              }
            }}
          />
        </label>
      </div>
      <p aria-live="polite">{message}</p>
    </details>
  );
}
