import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  WEEKDAYS, addMonths, fmtLong, fmtNumeric, fromKey, monthGrid, rangeLabel, rangePresets, startOfMonth, toKey,
} from './calendarUtils';
import MonthYearSelect from './MonthYearSelect';
import { FIRST_YEAR } from '../../utils/years';

/**
 * Branded date picker. Opens a calendar under the field on wide screens and as a
 * bottom sheet on phones.
 *
 * Single date:  <DatePicker value="2026-12-13" onChange={(v) => ...} />
 * Date range:   <DatePicker range from={a} to={b} onChange={({ from, to }) => ...} />
 * Values are 'YYYY-MM-DD' strings ('' when empty), the same as <input type="date">.
 *
 * The calendar is drawn on top of the page, so a scrolling pop-up never cuts it off.
 * `plain` keeps only layout classes on the field, for callers that style it themselves.
 */
export default function DatePicker({
  value = '', onChange, range = false, from = '', to = '',
  placeholder, label, min, max, className = '', triggerClassName = '', align = 'auto',
  plain = false, disabled: fieldDisabled = false, id, numeric = false,
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => startOfMonth(new Date()));
  const [draft, setDraft] = useState({ from: '', to: '' });
  const [hover, setHover] = useState('');
  const [pos, setPos] = useState(null);
  const wrapRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();

  const todayKey = toKey(new Date());
  const presets = range && open ? rangePresets(new Date()) : [];

  // Wide screens: place the calendar under the field, or above it when there is no room.
  // Phones (pos = null): bottom sheet.
  const place = useCallback(() => {
    const el = wrapRef.current;
    if (!el || window.innerWidth < 640) { setPos(null); return; }
    const r = el.getBoundingClientRect();
    const W = range ? 520 : 320;
    const H = range ? 420 : 410;
    const alignRight = align === 'right' || (align === 'auto' && r.left + W > window.innerWidth - 8);
    const left = alignRight ? Math.max(8, r.right - W) : Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    const below = window.innerHeight - r.bottom >= H + 12 || r.top < H + 12;
    setPos(below ? { left, top: r.bottom + 8, width: W } : { left, bottom: window.innerHeight - r.top + 8, width: W });
  }, [range, align]);

  const openPicker = () => {
    const anchor = range ? (from || to) : value;
    setView(startOfMonth(fromKey(anchor) || new Date()));
    setDraft({ from: range ? from : value, to: range ? to : '' });
    setHover('');
    place();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    const onDown = (e) => {
      if (wrapRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  const disabled = (k) => (min && k < min) || (max && k > max);

  const pick = (k) => {
    if (disabled(k)) return;
    if (!range) { onChange?.(k); setOpen(false); return; }
    if (!draft.from || draft.to) setDraft({ from: k, to: '' });
    else if (k < draft.from) setDraft({ from: k, to: draft.from });
    else setDraft({ from: draft.from, to: k });
  };

  const applyRange = (r = draft) => {
    onChange?.({ from: r.from || '', to: r.to || r.from || '' });
    setOpen(false);
  };
  const clear = () => {
    if (range) onChange?.({ from: '', to: '' }); else onChange?.('');
    setOpen(false);
  };

  // Range being shown (with hover preview while choosing the end date).
  const lo = draft.from;
  const hi = draft.to || (range && draft.from && hover && hover >= draft.from ? hover : '');

  const triggerText = range ? rangeLabel(from, to) : numeric ? fmtNumeric(value) : fmtLong(value);
  const hasValue = range ? !!(from || to) : !!value;
  const days = monthGrid(view);
  const month = view.getMonth();
  // Every year can be picked directly. A single date can be a birthday or a due date, so its
  // list goes further back and ahead than a date range used for reports.
  const thisYear = new Date().getFullYear();
  const oldest = range ? FIRST_YEAR : 1950;
  const pickableYears = open ? Array.from({ length: thisYear + (range ? 1 : 10) - oldest + 1 }, (_, i) => oldest + i) : [];

  const calendar = (
    <div className="w-full">
      <div className="flex items-center justify-between px-1">
        <button type="button" onClick={() => setView(addMonths(view, -1))} aria-label="Previous month" className="flex h-9 w-9 items-center justify-center rounded-full text-paper-600 hover:bg-paper-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"><ChevronLeft className="h-5 w-5" /></button>
        <MonthYearSelect year={view.getFullYear()} month={month} years={pickableYears} min={min} max={max} onChange={(y, m) => setView(new Date(y, m, 1))} />
        <button type="button" onClick={() => setView(addMonths(view, 1))} aria-label="Next month" className="flex h-9 w-9 items-center justify-center rounded-full text-paper-600 hover:bg-paper-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-[11px] font-semibold text-paper-400">
        {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
      </div>
      <div className="grid grid-cols-7" role="grid" onMouseLeave={() => setHover('')}>
        {days.map((d) => {
          const k = toKey(d);
          const inMonth = d.getMonth() === month;
          const isStart = k === lo;
          const isEnd = range ? k === hi : false;
          const selected = range ? (isStart || isEnd) : k === value;
          const between = range && lo && hi && k > lo && k < hi;
          const off = disabled(k);
          return (
            <div
              key={k}
              className={`relative flex h-10 items-center justify-center ${between ? 'bg-ink-50' : ''} ${range && isStart && hi && hi !== lo ? 'bg-gradient-to-r from-transparent from-50% to-ink-50 to-50%' : ''} ${range && isEnd && lo && hi !== lo ? 'bg-gradient-to-l from-transparent from-50% to-ink-50 to-50%' : ''}`}
            >
              <button
                type="button"
                role="gridcell"
                aria-selected={selected}
                aria-label={d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                disabled={off}
                onClick={() => pick(k)}
                onMouseEnter={() => setHover(k)}
                className={`relative h-9 w-9 rounded-full text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400
                  ${selected ? 'bg-ink-700 font-bold text-white shadow-sm' : between ? 'text-ink-800 hover:bg-ink-100' : inMonth ? 'text-paper-800 hover:bg-paper-100' : 'text-paper-300 hover:bg-paper-50'}
                  ${off ? 'cursor-not-allowed opacity-30 hover:bg-transparent' : ''}`}
              >
                {d.getDate()}
                {k === todayKey && !selected && <span aria-hidden className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-ink-600" />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  const panel = (
    <div
      id={panelId}
      ref={panelRef}
      role="dialog"
      aria-label={label || (range ? 'Choose dates' : 'Choose a date')}
      style={pos || undefined}
      className={pos
        ? 'fixed z-[1001] rounded-2xl border border-paper-200 bg-white p-3 text-left font-normal normal-case tracking-normal shadow-[0_12px_40px_-12px_rgb(20_22_58/0.35)]'
        : 'fixed inset-x-0 bottom-0 z-[1001] rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-left font-normal normal-case tracking-normal shadow-2xl'}
    >
      {!pos && <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-paper-200" />}
      {range && !pos && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-paper-50 p-2 text-xs">
          <span className={`flex-1 rounded-lg px-2 py-1.5 ${draft.from && !draft.to ? 'bg-white ring-1 ring-ink-300' : ''}`}><span className="block text-[10px] text-paper-500">From</span><b className="text-paper-900">{fmtLong(draft.from) || 'Pick a day'}</b></span>
          <span className="flex-1 rounded-lg px-2 py-1.5"><span className="block text-[10px] text-paper-500">To</span><b className="text-paper-900">{fmtLong(draft.to) || '–'}</b></span>
        </div>
      )}
      <div className={range && pos ? 'flex gap-3' : ''}>
        {range && (
          <ul className={pos
            ? 'w-36 shrink-0 space-y-0.5 border-r border-paper-100 pr-3'
            : '-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1'}
          >
            {presets.map((p) => {
              const active = draft.from === p.from && draft.to === p.to;
              return (
                <li key={p.key} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => { setDraft({ from: p.from, to: p.to }); setView(startOfMonth(fromKey(p.from))); }}
                    className={`w-full whitespace-nowrap px-3 text-left text-xs font-semibold ${pos ? 'rounded-lg py-2' : 'rounded-full py-1.5'} ${active ? 'bg-ink-700 text-white' : pos ? 'text-paper-700 hover:bg-ink-50 hover:text-ink-700' : 'bg-paper-100 text-paper-700'}`}
                  >
                    {p.label}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex-1">{calendar}</div>
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-paper-100 pt-3">
        {!range && (
          <button type="button" onClick={() => { onChange?.(todayKey); setOpen(false); }} className="h-10 rounded-xl px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50">Today</button>
        )}
        {range && pos && <p className="flex-1 truncate text-xs text-paper-500">{draft.from ? rangeLabel(draft.from, draft.to || draft.from) : 'Pick a start date'}</p>}
        <button type="button" onClick={clear} className="ml-auto h-10 rounded-xl px-3 text-sm font-semibold text-paper-600 hover:bg-paper-100">Clear</button>
        {range ? (
          <button type="button" disabled={!draft.from} onClick={() => applyRange()} className="h-10 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white shadow-sm hover:bg-ink-800 disabled:opacity-40">Apply</button>
        ) : !pos && (
          <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-xl px-4 text-sm font-semibold text-paper-600 hover:bg-paper-100">Close</button>
        )}
      </div>
    </div>
  );

  const baseTrigger = 'group flex w-full items-center gap-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        type="button"
        id={id}
        disabled={fieldDisabled}
        onClick={() => (open ? setOpen(false) : openPicker())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={label ? `${label}: ${triggerText || 'not set'}` : undefined}
        className={plain
          ? `${baseTrigger} ${triggerClassName} ${hasValue && !fieldDisabled ? '!pr-9' : ''} ${open ? '!border-ink-500 ring-1 ring-ink-500' : ''}`
          : `${baseTrigger} h-10 rounded-xl border bg-white pl-3 ${hasValue ? 'pr-9' : 'pr-3'} text-sm ${open ? 'border-ink-500 ring-1 ring-ink-500' : 'border-paper-200 hover:border-paper-300'} ${triggerClassName}`}
      >
        <Calendar className={`h-4 w-4 shrink-0 ${hasValue ? 'text-ink-600' : 'text-paper-400'}`} />
        <span className={`min-w-0 flex-1 truncate ${hasValue ? 'text-paper-900' : 'text-paper-400 font-normal'}`}>
          {triggerText || placeholder || (range ? 'Pick dates' : 'Pick a date')}
        </span>
      </button>
      {hasValue && !fieldDisabled && (
        <button type="button" aria-label="Clear date" onClick={clear} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-paper-400 hover:bg-paper-100 hover:text-paper-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {open && createPortal(
        <>
          {!pos && <div aria-hidden className="fixed inset-0 z-[1000] modal-backdrop" onClick={() => setOpen(false)} />}
          {panel}
        </>,
        document.body,
      )}
    </div>
  );
}
