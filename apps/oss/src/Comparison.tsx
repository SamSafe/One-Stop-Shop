import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent } from 'react';
import type { Car } from '@oss/car-catalog';
import { metricDefinitions } from '@oss/car-catalog';
import {
  fullName,
  modelYearLabel,
  configurationLabel,
  hasMatchingSpecification,
  scoreCar,
} from './domain';
import type { Weights, EnergySettings } from './domain';
import {
  Icon,
  SourcedFact,
  PublishedPrice,
  currency,
  reviewedDate,
  metricKeys,
} from './catalogView';
import { ComparisonSummary } from './ComparisonSummary';
import { EnergyInputs } from './EnergyInputs';
import { estimateEnergy, annualEnergyEstimate } from './energy';
import { EnergyCost } from './EnergyCost';
import type { EnergyInputs as Inputs } from './useEnergySettings';
import type { TestDriveReview } from './buying';
import { latestReview } from './buying';
import { TestDriveDetails } from './TestDriveJournal';
import { FitBreakdown } from './FitBreakdown';
import { Equipment } from './Equipment';
import { DecisionPanel } from './DecisionPanel';
import { SaveComparison } from './SavedComparisons';
import type { Choices } from './decisions';
import './workspace.css';

function revealKeyboardContext(event: FocusEvent<HTMLDivElement>) {
  if (!event.target.matches(':focus-visible')) return;
  const cell = event.target.closest('td, th[scope="col"]');
  const scroll = event.currentTarget;
  const label = scroll.querySelector('thead th');
  if (!cell || !label) return;
  const modal = scroll.closest('dialog');
  const toolbar = modal?.querySelector('.dialog-header');
  if (modal && toolbar) {
    const viewport = scroll.getBoundingClientRect();
    if (
      viewport.top < toolbar.getBoundingClientRect().bottom ||
      viewport.bottom > modal.getBoundingClientRect().bottom
    )
      scroll.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
  const box = scroll.getBoundingClientRect();
  const column = cell.getBoundingClientRect();
  const left = box.left + scroll.clientLeft + label.getBoundingClientRect().width;
  const right = box.left + scroll.clientLeft + scroll.clientWidth;
  if (column.width <= right - left + 1 && (column.left < left - 1 || column.right > right + 1))
    scroll.scrollLeft += column.left - left;
}

const availabilityLabels: Record<Car['availability']['status'], string> = {
  'manufacturer-listed': 'Listed by the manufacturer.',
  'not-checked': 'Availability not checked.',
  announced: 'Announced, not yet on sale.',
  discontinued: 'Discontinued.',
};

export function Comparison({
  choices,
  setChoices,
  onSelect,
  notice,
  selected,
  weights,
  open,
  onClose,
  onRemove,
  onShare,
  shareUrl,
  referenceId,
  onReferenceChange,
  energy,
  inputs,
  onInput,
  reviews,
}: {
  choices: Choices;
  setChoices: (choices: Choices) => void;
  onSelect: (ids: string[]) => void;
  notice: string;
  selected: Car[];
  weights: Weights;
  energy: EnergySettings;
  inputs: Inputs;
  onInput: (key: keyof Inputs, value: string) => void;
  reviews: TestDriveReview[];
  open: boolean;
  onClose: () => void;
  onRemove: (id: string) => void;
  onShare: () => void;
  shareUrl: string;
  referenceId: string;
  onReferenceChange: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeHeader = useRef<HTMLDivElement>(null);
  const tableScroll = useRef<HTMLDivElement>(null);
  const backToCars = useRef<HTMLButtonElement>(null);
  const removedIndex = useRef<number | null>(null);
  const tableHintId = useId();
  const [hideMatching, setHideMatching] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [pair, setPair] = useState<string[]>([]);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 740px)').matches);
  useEffect(() => {
    const media = matchMedia('(max-width: 740px)');
    const change = () => setMobile(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const focus = [...new Set([...pair, ...selected.map((c) => c.id)])]
    .flatMap((id) => selected.filter((c) => c.id === id))
    .slice(0, 2);
  const shown = mobile ? focus : selected;
  const columns = mobile ? [...focus, ...selected.filter((c) => !focus.includes(c))] : selected;
  useLayoutEffect(() => {
    if (tableScroll.current) tableScroll.current.scrollLeft = 0;
  }, [pair]);
  const jump = (id: string) =>
    dialog.current
      ?.querySelector<HTMLElement>('#' + id)
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
  const visibleMetrics = metricKeys.filter(
    (metric) => !hideMatching || !hasMatchingSpecification(selected, metric),
  );
  const matchingPowertrain =
    selected.length >= 2 &&
    selected.every(
      (car) =>
        car.fuel === selected[0]!.fuel &&
        car.drivetrain !== 'Not verified' &&
        car.drivetrain === selected[0]!.drivetrain,
    );
  const hiddenCount =
    metricKeys.length - visibleMetrics.length + Number(hideMatching && matchingPowertrain);
  const estimates = new Map(selected.map((car) => [car.id, estimateEnergy(car, energy)]));
  const energyCostFor = (car: Car) =>
    annualEnergyEstimate(estimates.get(car.id)!, energy.kilometres).cost;
  useEffect(() => {
    if (open && !dialog.current?.open) {
      dialog.current?.showModal();
      closeHeader.current?.querySelector<HTMLButtonElement>('.return-catalog')?.focus();
    }
    if (!open && dialog.current?.open) dialog.current?.close();
  }, [open]);
  useLayoutEffect(() => {
    const scroll = tableScroll.current;
    const header = scroll?.querySelector('thead');
    const modal = dialog.current;
    const toolbar = closeHeader.current;
    if (!open || !scroll || !header || !modal || !toolbar) return;
    let frame: number | null = null;
    const followDialog = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (!modal.open || scroll.clientHeight === 0) return;
        const tableTop = scroll.getBoundingClientRect().top + scroll.clientTop;
        const toolbarBottom = toolbar.getBoundingClientRect().bottom;
        const finalRow = scroll.querySelector('tbody tr:last-child');
        const readableSpace = finalRow instanceof HTMLElement ? finalRow.offsetHeight : 0;
        const offset = Math.max(
          0,
          Math.min(
            toolbarBottom - tableTop,
            scroll.clientHeight - header.offsetHeight - readableSpace,
          ),
        );
        const value = `${offset}px`;
        if (scroll.style.getPropertyValue('--comparison-heading-offset') !== value)
          scroll.style.setProperty('--comparison-heading-offset', value);
      });
    };
    const measure = () => {
      if (scroll.clientWidth > 0)
        scroll.style.setProperty('--comparison-viewport-width', `${scroll.clientWidth}px`);
      if (header.offsetHeight > 0)
        scroll.style.setProperty('--comparison-header-height', `${header.offsetHeight}px`);
      if (closeHeader.current && dialog.current)
        dialog.current.style.setProperty(
          '--comparison-toolbar-height',
          `${closeHeader.current.offsetHeight}px`,
        );
      followDialog();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    observer.observe(header);
    if (closeHeader.current) observer.observe(closeHeader.current);
    modal.addEventListener('scroll', followDialog, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      modal.removeEventListener('scroll', followDialog);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [open, selected.length]);
  useLayoutEffect(() => {
    if (removedIndex.current === null) return;
    const buttons = tableScroll.current?.querySelectorAll<HTMLButtonElement>('thead button');
    const next = buttons?.[Math.min(removedIndex.current, buttons.length - 1)];
    (next ?? backToCars.current)?.focus();
    removedIndex.current = null;
  }, [selected]);
  return (
    <dialog
      ref={dialog}
      className="comparison-dialog workspace"
      aria-labelledby="comparison-title"
      onClose={() => {
        if (open) onClose();
      }}
      onCancel={onClose}
    >
      <div ref={closeHeader} className="dialog-header">
        <div>
          <h2 id="comparison-title">Compare specifications</h2>
          <nav aria-label="Comparison sections" className="work-tabs">
            <button onClick={() => jump('equipment')}>Equipment</button>
            <button onClick={() => jump('comparison-summary-title')}>Gains &amp; losses</button>
            <button onClick={() => jump('decision')}>Prices &amp; priorities</button>
            <button onClick={() => jump('specs')}>Specs</button>
          </nav>
        </div>
        <button
          type="button"
          className="button secondary return-catalog"
          onClick={onClose}
          aria-label="Close comparison"
          autoFocus
        >
          Close comparison
        </button>
      </div>
      {notice && <p className="panel-note">{notice}</p>}
      <div className="workspace-share">
        <button type="button" className="button secondary" onClick={onShare}>
          <Icon name="link" size={17} />
          Copy comparison link
        </button>
      </div>
      {shareUrl && (
        <label className="share-fallback">
          Comparison link
          <input readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
      {selected.length < 2 ? (
        <div className="empty-state">
          <h3>Add another car to compare.</h3>
          <p>Select at least two configurations from the catalog.</p>
          <button ref={backToCars} type="button" className="button primary" onClick={onClose}>
            Back to cars
          </button>
        </div>
      ) : (
        <>
          {open && (
            <>
              {mobile && selected.length > 2 && (
                <div className="pair-picker">
                  <strong>Focus on two of {selected.length}</strong>
                  {focus.map((car, i) => (
                    <label key={i}>
                      Vehicle {i + 1}
                      <select
                        value={car.id}
                        onChange={(e) => {
                          const other = focus[1 - i]!;
                          setPair(
                            i === 0 ? [e.target.value, other.id] : [other.id, e.target.value],
                          );
                        }}
                      >
                        {selected.map((c) => (
                          <option key={c.id} disabled={c === focus[1 - i]} value={c.id}>
                            {fullName(c)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <small>{selected.map((c) => c.model).join(' · ')}</small>
                </div>
              )}
              <Equipment group={selected} shown={shown} choices={choices} update={setChoices} />
            </>
          )}
          <ComparisonSummary
            selected={selected}
            energyCost={energyCostFor}
            referenceId={referenceId}
            onReferenceChange={onReferenceChange}
          />
          {open && (
            <>
              <DecisionPanel
                selected={selected}
                referenceId={referenceId}
                onReferenceChange={onReferenceChange}
                choices={choices}
                update={setChoices}
                reviews={reviews}
                energyCost={energyCostFor}
                onSelect={(ids) => {
                  setPair(focus.map((c) => ids[selected.indexOf(c)]!));
                  onSelect(ids);
                }}
              />
              <SaveComparison
                selected={selected}
                reference={referenceId}
                choices={choices}
                weights={weights}
                energy={energy}
              />
            </>
          )}
          <h3 id="specs">Full specifications</h3>
          <p className="dialog-intro">
            Select a specification to open its source. Base prices exclude freight/PDI, taxes and
            fees.
          </p>
          {selected.length >= 2 && (
            <div className="comparison-tools spec-controls">
              <label className="matching-filter">
                <input
                  type="checkbox"
                  checked={hideMatching}
                  onChange={(event) => setHideMatching(event.target.checked)}
                />
                Hide matching specs
              </label>
              <label className="matching-filter">
                <input
                  type="checkbox"
                  checked={showNotes}
                  onChange={(event) => setShowNotes(event.target.checked)}
                />
                Show source notes
              </label>
              <span className="matching-status" role="status">
                {hideMatching
                  ? `${hiddenCount} matching ${hiddenCount === 1 ? 'row' : 'rows'} hidden · unverified values stay visible`
                  : 'All specifications shown'}
              </span>
            </div>
          )}
          <p id={tableHintId} className="comparison-table-hint">
            Scroll within the table for more specifications and vehicles. Vehicle names and
            specification labels stay in view. Focus the table to scroll with arrow keys.
          </p>
          <div
            ref={tableScroll}
            className="table-scroll"
            role="region"
            aria-label="Car specifications comparison"
            aria-describedby={tableHintId}
            onFocusCapture={revealKeyboardContext}
            style={{ '--comparison-columns': selected.length } as CSSProperties}
            tabIndex={0}
          >
            <table>
              <caption className="sr-only">
                Published Canadian vehicle specifications and rating variants
              </caption>
              <colgroup>
                <col className="comparison-label-column" />
                {columns.map((car) => (
                  <col key={car.id} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">The details</th>
                  {columns.map((car, index) => (
                    <th scope="col" key={car.id}>
                      <span className="car-make">
                        {car.make} · {modelYearLabel(car)}
                      </span>
                      <strong>{car.model}</strong>
                      {car.id ===
                        (selected.find((car) => car.id === referenceId) ?? selected[0])?.id && (
                        <span className="reference-label">Reference vehicle</span>
                      )}
                      <span>{configurationLabel(car)}</span>
                      <button
                        type="button"
                        className="text-button"
                        aria-label={`Remove ${fullName(car)} from comparison`}
                        onClick={() => {
                          removedIndex.current = index;
                          onRemove(car.id);
                        }}
                      >
                        Remove ×
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Record and availability</th>
                  {columns.map((car) => (
                    <td key={car.id}>
                      {car.recordKind === 'government-rating'
                        ? 'Government rating; retail trim not specified.'
                        : car.recordKind === 'manufacturer-offer'
                          ? 'Manufacturer offer; model year not verified.'
                          : 'Retail configuration.'}{' '}
                      {car.modelYearNote && `${car.modelYearNote} `}
                      <span>{availabilityLabels[car.availability.status]}</span>
                      <span className="availability-note" hidden={!showNotes}>
                        {' '}
                        {car.availability.note}
                      </span>
                    </td>
                  ))}
                </tr>
                <tr className="score-table-row">
                  <th scope="row">Your fit score</th>
                  {columns.map((car) => (
                    <td key={car.id}>
                      <strong>{scoreCar(car, weights, energy).score ?? 'Unscored'}</strong>
                      {scoreCar(car, weights, energy).score !== null && ' / 100'}
                      <FitBreakdown car={car} weights={weights} energy={energy} />
                    </td>
                  ))}
                </tr>
                {selected.some((car) => latestReview(reviews, car.id)) && (
                  <tr>
                    <th scope="row">Your latest test drive</th>
                    {columns.map((car) => (
                      <td key={car.id}>
                        <TestDriveDetails review={latestReview(reviews, car.id)} />
                      </td>
                    ))}
                  </tr>
                )}
                {(!hideMatching || !matchingPowertrain) && (
                  <tr>
                    <th scope="row">Powertrain</th>
                    {columns.map((car) => (
                      <td key={car.id}>
                        {car.fuel} · {car.drivetrain}
                      </td>
                    ))}
                  </tr>
                )}
                {visibleMetrics.map((metric) => (
                  <tr key={metric}>
                    <th scope="row">{metricDefinitions[metric].label}</th>
                    {columns.map((car) => (
                      <td key={car.id}>
                        <SourcedFact metric={metric} car={car} showNotes={showNotes} />
                      </td>
                    ))}
                  </tr>
                ))}
                {selected.some((car) => car.publishedPrice) && (
                  <tr>
                    <th scope="row">Published all-inclusive price</th>
                    {columns.map((car) => (
                      <td key={car.id}>
                        <PublishedPrice car={car} showNotes={showNotes} />
                      </td>
                    ))}
                  </tr>
                )}
                <tr>
                  <th scope="row">Estimated energy /100 km · CAD</th>
                  {columns.map((car) => (
                    <td key={car.id}>
                      <EnergyCost estimate={estimates.get(car.id)!} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Estimated annual energy</th>
                  {columns.map((car) => {
                    const cost = energyCostFor(car);
                    return (
                      <td key={car.id}>
                        {cost === null ? 'Not available' : currency.format(cost)}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
          <EnergyInputs inputs={inputs} onInput={onInput} vehicles={selected} />
        </>
      )}
      <p className="comparison-footnote">
        Reviewed {reviewedDate}. Cargo measurement methods and width conventions can differ between
        manufacturers; confirm real-world fit before buying. Engine versus total-system power
        depends on each source; check field notes. Fit scores reflect only your selected priorities.
      </p>
    </dialog>
  );
}
