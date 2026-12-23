// Period control for the Performance page: Month, Year or Custom dates.
// Month and Year step with arrows, and the label opens a grid to jump straight to one.
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import DatePicker from '../../../components/ui/DatePicker';
import { yearOptions } from '../../../utils/years';
import { monthKey, shiftMonth, MONTHS_SHORT } from './perfFormat';

const KINDS = [
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
  { key: 'custom', label: 'Custom' },
];

const todayKey = () => {
  const d = new Date();
  return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
};

function Popover({ open, onClose, children, label }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (ref.current && !ref.current.parentElement.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} role="dialog" aria-label={label} className="absolute left-1/2 top-full z-50 mt-2 w-[288px] -translate-x-1/2 rounded-2xl border border-paper-200 bg-white p-3 shadow-[0_18px_50px_-12px_rgba(32,35,90,0.35)]">
      {children}
    </div>
  );
}

const cell = (active, disabled) => `h-11 rounded-xl text-sm font-semibold tabular-nums transition-colors ${
  active ? 'bg-gradient-to-br from-ink-700 to-ink-900 text-white shadow-sm'
    : disabled ? 'text-paper-300 cursor-not-allowed'
      : 'text-ink-950 hover:bg-ink-50'}`;

function Stepper({ label, onPrev, onNext, nextDisabled, open, setOpen, unit, children }) {
  return (
    <div className="relative flex h-11 w-full shrink-0 sm:w-auto sm:flex-none items-center rounded-xl border border-paper-200 bg-white">
      <button type="button" onClick={onPrev} aria-label={`Previous ${unit}`} className="h-full px-2.5 text-paper-500 hover:text-ink-950"><ChevronLeft className="h-5 w-5" /></button>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex flex-1 items-center justify-center gap-1 px-1 sm:min-w-[136px] h-full text-sm font-semibold text-ink-950 tabular-nums hover:text-ink-700"
      >
        <span aria-live="polite">{label}</span>
        <ChevronDown className={`h-4 w-4 text-paper-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <button type="button" onClick={onNext} disabled={nextDisabled} aria-label={`Next ${unit}`} className="h-full px-2.5 text-paper-500 hover:text-ink-950 disabled:opacity-30 disabled:pointer-events-none"><ChevronRight className="h-5 w-5" /></button>
      {children}
    </div>
  );
}

export default function PeriodPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [gridYear, setGridYear] = useState(null);
  const thisMonth = monthKey();
  const thisYear = new Date().getFullYear();
  const close = () => setOpen(false);

  const pickKind = (kind) => {
    setOpen(false);
    if (kind === value.kind) return;
    if (kind === 'month') onChange({ kind, month: value.month || thisMonth });
    else if (kind === 'year') onChange({ kind, year: value.year || Number((value.month || thisMonth).slice(0, 4)) });
    else onChange({ kind, from: value.from || `${thisMonth}-01`, to: value.to || todayKey() });
  };

  const monthYear = Number((value.month || thisMonth).slice(0, 4));
  const shownYear = gridYear ?? monthYear;
  const monthLabel = (() => {
    const [y, m] = (value.month || thisMonth).split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  })();

  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
      <div role="tablist" aria-label="Show performance for" className="grid h-11 grid-cols-3 rounded-xl bg-paper-100 p-1 sm:w-[228px]">
        {KINDS.map((k) => (
          <button
            key={k.key}
            type="button"
            role="tab"
            aria-selected={value.kind === k.key}
            onClick={() => pickKind(k.key)}
            className={`rounded-lg text-sm font-semibold transition-all ${value.kind === k.key ? 'bg-white text-ink-900 shadow-sm ring-1 ring-paper-200' : 'text-paper-500 hover:text-ink-950'}`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {value.kind === 'month' && (
        <Stepper
          unit="month"
          label={monthLabel}
          onPrev={() => onChange({ kind: 'month', month: shiftMonth(value.month, -1) })}
          onNext={() => onChange({ kind: 'month', month: shiftMonth(value.month, 1) })}
          nextDisabled={value.month >= thisMonth}
          open={open}
          setOpen={(o) => { setGridYear(null); setOpen(o); }}
        >
          <Popover open={open} onClose={close} label="Choose a month">
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => setGridYear(shownYear - 1)} aria-label="Previous year" className="h-9 w-9 rounded-lg text-paper-500 hover:bg-paper-100 hover:text-ink-950 flex items-center justify-center"><ChevronLeft className="h-4 w-4" /></button>
              <select aria-label="Year" value={shownYear} onChange={(e) => setGridYear(Number(e.target.value))} className="h-9 cursor-pointer rounded-lg border-0 bg-transparent px-2 text-sm font-bold text-ink-950 tabular-nums hover:bg-paper-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-400">
                {yearOptions([shownYear]).map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <button type="button" onClick={() => setGridYear(shownYear + 1)} disabled={shownYear >= thisYear} aria-label="Next year" className="h-9 w-9 rounded-lg text-paper-500 hover:bg-paper-100 hover:text-ink-950 flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {MONTHS_SHORT.map((name, i) => {
                const key = `${shownYear}-${String(i + 1).padStart(2, '0')}`;
                const future = key > thisMonth;
                return (
                  <button key={key} type="button" disabled={future} onClick={() => { onChange({ kind: 'month', month: key }); close(); }} className={cell(key === value.month, future)}>
                    {name}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => { onChange({ kind: 'month', month: thisMonth }); close(); }} className="mt-2 w-full rounded-xl py-2 text-sm font-semibold text-ink-700 hover:bg-ink-50">This month</button>
          </Popover>
        </Stepper>
      )}

      {value.kind === 'year' && (
        <Stepper
          unit="year"
          label={String(value.year)}
          onPrev={() => onChange({ kind: 'year', year: value.year - 1 })}
          onNext={() => onChange({ kind: 'year', year: value.year + 1 })}
          nextDisabled={value.year >= thisYear}
          open={open}
          setOpen={setOpen}
        >
          <Popover open={open} onClose={close} label="Choose a year">
            <div className="grid grid-cols-3 gap-1.5">
              {yearOptions([value.year]).reverse().map((y) => (
                <button key={y} type="button" onClick={() => { onChange({ kind: 'year', year: y }); close(); }} className={cell(y === value.year, false)}>{y}</button>
              ))}
            </div>
          </Popover>
        </Stepper>
      )}

      {value.kind === 'custom' && (
        <DatePicker
          range
          label="Custom dates"
          from={value.from}
          to={value.to}
          max={todayKey()}
          onChange={({ from, to }) => {
            if (from && to) onChange({ kind: 'custom', from, to });
            else if (!from && !to) onChange({ kind: 'custom', from: `${thisMonth}-01`, to: todayKey() });
          }}
          className="w-full sm:w-[250px]"
          triggerClassName="!h-11 !rounded-xl"
          align="right"
        />
      )}
    </div>
  );
}
