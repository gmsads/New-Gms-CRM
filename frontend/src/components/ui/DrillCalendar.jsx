// One period control with two modes.
//  • Year · Month · Day: drills down. Picking a year shows that year and opens its months;
//    picking a month shows that month and opens its days; tapping a day shows that day.
//    Every pick applies at once.
//  • Custom dates: a From calendar and a To calendar side by side, then Apply.
//
// value / onChange: { type: 'all' } | { type: 'year', year } | { type: 'month', year, month (0-11) }
//                 | { type: 'custom', from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import MonthYearSelect from './MonthYearSelect';
import { FIRST_YEAR, yearOptions } from '../../utils/years';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return { y, m: m - 1, d }; };
const short = (k) => { const { y, m, d } = parse(k); return `${d} ${MONTHS[m]} ${y}`; };

/** Text for the trigger button. */
const drillLabel = (v) => {
  if (v.type === 'all') return 'All years';
  if (v.type === 'year') return String(v.year);
  if (v.type === 'month') return `${MONTHS_LONG[v.month]} ${v.year}`;
  if (v.from === v.to) return short(v.from);
  return `${short(v.from).replace(/ \d{4}$/, parse(v.from).y === parse(v.to).y ? '' : ` ${parse(v.from).y}`)} – ${short(v.to)}`;
};

const cellCls = (on, off, between) => `rounded-xl text-sm font-semibold tabular-nums transition-colors ${
  on ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/25'
    : off ? 'text-slate-300 cursor-not-allowed'
      : between ? 'bg-indigo-100/80 text-indigo-900'
        : 'text-slate-800 hover:bg-white'}`;

const NavBtn = ({ dir, onClick, disabled, label }) => (
  <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
    className="h-9 w-9 grid place-items-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:pointer-events-none">
    {dir < 0 ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
  </button>
);

/** One month of days. Days outside [minKey, maxKey] can't be picked. */
const MonthGrid = ({ y, m, onPick, picked, rangeFrom, rangeTo, minKey, maxKey, todayKey, name }) => {
  const first = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const days = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => keyOf(y, m, i + 1))];
  return (
    <div className="grid grid-cols-7 gap-0.5 text-center">
      {WEEK.map((w) => <span key={w} className="py-1 text-[11px] font-semibold text-slate-400">{w}</span>)}
      {days.map((k, i) => {
        if (!k) return <span key={`b${i}`} />;
        const off = (maxKey && k > maxKey) || (minKey && k < minKey);
        const on = k === picked || k === rangeFrom || k === rangeTo;
        const between = rangeFrom && rangeTo && k > rangeFrom && k < rangeTo;
        return (
          <button key={k} type="button" disabled={off} onClick={() => onPick(k)} aria-label={`${name ? `${name} ` : ''}${short(k)}`} aria-pressed={on}
            className={`relative h-10 ${cellCls(on, off, between)}`}>
            {parse(k).d}
            {k === todayKey && !on && <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-indigo-500" />}
          </button>
        );
      })}
    </div>
  );
};

export default function DrillCalendar({ value, onChange, years = [], className = '' }) {
  const today = new Date();
  const thisYear = today.getFullYear();
  const todayKey = keyOf(thisYear, today.getMonth(), today.getDate());
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('drill'); // 'drill' | 'custom'
  const [view, setView] = useState('years'); // drill level: 'years' | 'months' | 'days'
  const [y, setY] = useState(thisYear);
  const [m, setM] = useState(today.getMonth());
  // Custom mode: the two dates being chosen, and the month each calendar shows.
  const [cFrom, setCFrom] = useState('');
  const [cTo, setCTo] = useState('');
  const [fromCal, setFromCal] = useState({ y: thisYear, m: today.getMonth() });
  const [toCal, setToCal] = useState({ y: thisYear, m: today.getMonth() });
  const wrap = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const startCustom = (from, to) => {
    const f = from || keyOf(thisYear, today.getMonth(), 1);
    const t = to || todayKey;
    setCFrom(from || ''); setCTo(to || '');
    setFromCal({ y: parse(f).y, m: parse(f).m });
    setToCal({ y: parse(t).y, m: parse(t).m });
    setMode('custom');
  };

  // Opening starts where the current pick lives: custom dates open the two calendars,
  // a year shows its months, a month its days.
  const openPicker = () => {
    if (value.type === 'custom') startCustom(value.from, value.to);
    else {
      setMode('drill');
      if (value.type === 'all') { setY(thisYear); setView('years'); }
      else if (value.type === 'month') { setY(value.year); setM(value.month); setView('days'); }
      else { setY(value.year); setView('months'); }
    }
    setOpen(true);
  };

  const minYear = Math.min(FIRST_YEAR, ...years.filter(Boolean));
  const yearList = Array.from({ length: thisYear - minYear + 1 }, (_, i) => minYear + i);

  const pickYear = (yr) => { onChange({ type: 'year', year: yr }); setY(yr); setView('months'); };
  const pickMonth = (mo) => { onChange({ type: 'month', year: y, month: mo }); setM(mo); setView('days'); };
  const pickDay = (k) => { onChange({ type: 'custom', from: k, to: k }); setOpen(false); };
  const quick = (v) => { onChange(v); setOpen(false); };

  const stepMonth = (d) => { const t = new Date(y, m + d, 1); setY(t.getFullYear()); setM(t.getMonth()); };
  const futureMonth = (yr, mo) => yr > thisYear || (yr === thisYear && mo > today.getMonth());
  const shift = (cal, d) => { const t = new Date(cal.y, cal.m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; };

  const pickFrom = (k) => { setCFrom(k); if (cTo && cTo < k) setCTo(''); };
  const applyCustom = () => { if (cFrom && cTo) quick({ type: 'custom', from: cFrom, to: cTo }); };

  const lastMonth = new Date(thisYear, today.getMonth() - 1, 1);
  const ago30 = new Date(thisYear, today.getMonth(), today.getDate() - 29);
  const tabCls = (on) => `flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl h-9 text-sm font-semibold transition-colors ${on ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;

  return (
    <div ref={wrap} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPicker())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Period: ${drillLabel(value)}. Change period`}
        className="flex h-11 w-full items-center gap-2.5 rounded-2xl border border-white/80 bg-white/65 pl-3.5 pr-3 text-left shadow-sm backdrop-blur-md hover:bg-white/85 focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
      >
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shrink-0"><CalendarDays className="h-4 w-4" /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 leading-none">{value.type === 'all' ? 'Period' : value.type === 'year' ? 'Year' : value.type === 'month' ? 'Month' : 'Custom dates'}</span>
          <span className="block truncate text-sm font-semibold text-slate-900 leading-tight mt-0.5">{drillLabel(value)}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="dialog" aria-label="Choose a period"
          className={`absolute left-0 sm:left-auto sm:right-0 top-full z-50 mt-2 rounded-3xl border border-white/80 bg-white/85 p-3 shadow-[0_24px_60px_-18px_rgba(49,46,129,0.45)] backdrop-blur-xl max-h-[calc(100vh-9rem)] overflow-y-auto ${
            mode === 'custom' ? 'w-[min(660px,calc(100vw-2.5rem))]' : 'w-[min(340px,calc(100vw-2.5rem))]'}`}>
          <div role="tablist" aria-label="Period type" className="mb-3 flex gap-1 rounded-2xl bg-slate-100/80 p-1">
            <button type="button" role="tab" aria-selected={mode === 'drill'} onClick={() => { setMode('drill'); setView(view || 'months'); }} className={tabCls(mode === 'drill')}>
              <CalendarDays className="h-4 w-4" />Year · Month · Day
            </button>
            <button type="button" role="tab" aria-selected={mode === 'custom'} onClick={() => startCustom(value.type === 'custom' ? value.from : '', value.type === 'custom' ? value.to : '')} className={tabCls(mode === 'custom')}>
              <CalendarRange className="h-4 w-4" />Custom dates
            </button>
          </div>

          {mode === 'drill' && (
            <>
              {/* Breadcrumb: tap a level to go back up */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className={view === 'years' ? 'invisible' : ''}>
                  <NavBtn dir={-1} label="Previous" onClick={() => (view === 'days' ? stepMonth(-1) : setY(y - 1))} />
                </span>
                <div className="flex items-center gap-1 text-sm font-bold text-slate-900">
                  <button type="button" onClick={() => setView('years')} className={`rounded-lg px-2 py-1 ${view === 'years' ? 'text-indigo-700' : 'hover:bg-white'}`}>
                    {view === 'years' ? 'Pick a year' : y}
                  </button>
                  {view !== 'years' && (
                    <>
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      <button type="button" onClick={() => setView('months')} className={`rounded-lg px-2 py-1 ${view === 'months' ? 'text-indigo-700' : 'hover:bg-white'}`}>
                        {view === 'months' ? 'Pick a month' : MONTHS_LONG[m]}
                      </button>
                    </>
                  )}
                </div>
                <span className={view === 'years' ? 'invisible' : ''}>
                  <NavBtn dir={1} label="Next" onClick={() => (view === 'days' ? stepMonth(1) : setY(y + 1))}
                    disabled={view === 'months' ? y >= thisYear : futureMonth(y, m + 1)} />
                </span>
              </div>

              {view === 'years' && (
                <>
                  <button type="button" onClick={() => quick({ type: 'all' })}
                    className={`mb-2 w-full h-10 ${cellCls(value.type === 'all', false, false)} bg-white/60`}>All years</button>
                  <div className="grid grid-cols-3 gap-1.5">
                    {yearList.map((yr) => (
                      <button key={yr} type="button" onClick={() => pickYear(yr)}
                        className={`h-12 ${cellCls(value.type === 'year' && value.year === yr, false, false)}`}>{yr}</button>
                    ))}
                  </div>
                </>
              )}

              {view === 'months' && (
                <>
                  <button type="button" onClick={() => quick({ type: 'year', year: y })}
                    className={`mb-2 w-full h-10 ${cellCls(value.type === 'year' && value.year === y, false, false)} bg-white/60`}>Whole {y}</button>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MONTHS.map((name, i) => {
                      const off = futureMonth(y, i);
                      return (
                        <button key={name} type="button" disabled={off} onClick={() => pickMonth(i)}
                          className={`h-12 ${cellCls(value.type === 'month' && value.year === y && value.month === i, off, false)}`}>{name}</button>
                      );
                    })}
                  </div>
                </>
              )}

              {view === 'days' && (
                <>
                  <button type="button" onClick={() => quick({ type: 'month', year: y, month: m })}
                    className={`mb-2 w-full h-10 ${cellCls(value.type === 'month' && value.year === y && value.month === m, false, false)} bg-white/60`}>Whole {MONTHS_LONG[m]}</button>
                  <MonthGrid y={y} m={m} onPick={pickDay} todayKey={todayKey} maxKey={todayKey}
                    picked={value.type === 'custom' && value.from === value.to ? value.from : null} />
                  <p className="mt-2 text-center text-xs text-slate-500">Tap a day to see just that day. For a range, use Custom dates.</p>
                </>
              )}

              <div className="mt-3 pt-3 border-t border-slate-200/70 flex flex-wrap gap-1.5">
                {[
                  ['This month', { type: 'month', year: thisYear, month: today.getMonth() }],
                  ['Last month', { type: 'month', year: lastMonth.getFullYear(), month: lastMonth.getMonth() }],
                  ['Last 30 days', { type: 'custom', from: keyOf(ago30.getFullYear(), ago30.getMonth(), ago30.getDate()), to: todayKey }],
                  ['This year', { type: 'year', year: thisYear }],
                  ['All years', { type: 'all' }],
                ].map(([label, v]) => (
                  <button key={label} type="button" onClick={() => quick(v)}
                    className="rounded-full border border-white bg-white/70 px-3 h-8 text-xs font-semibold text-slate-700 hover:bg-white hover:text-indigo-700">{label}</button>
                ))}
              </div>
            </>
          )}

          {mode === 'custom' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  { name: 'From', cal: fromCal, setCal: setFromCal, picked: cFrom, onPick: pickFrom, min: null, max: todayKey },
                  { name: 'To', cal: toCal, setCal: setToCal, picked: cTo, onPick: setCTo, min: cFrom || null, max: todayKey },
                ].map((c) => (
                  <section key={c.name} aria-label={`${c.name} date`} className="rounded-2xl bg-white/60 p-2.5">
                    <div className="mb-1 flex items-center justify-between">
                      <NavBtn dir={-1} label={`${c.name}: previous month`} onClick={() => c.setCal(shift(c.cal, -1))} />
                      <div className="text-center leading-tight">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">{c.name} date</div>
                        <MonthYearSelect name={c.name} year={c.cal.y} month={c.cal.m} years={yearOptions(years)} max={todayKey}
                          onChange={(yr, mo) => c.setCal({ y: yr, m: mo })} />
                      </div>
                      <NavBtn dir={1} label={`${c.name}: next month`} onClick={() => c.setCal(shift(c.cal, 1))} disabled={futureMonth(c.cal.y, c.cal.m + 1)} />
                    </div>
                    <MonthGrid name={c.name} y={c.cal.y} m={c.cal.m} onPick={c.onPick} todayKey={todayKey}
                      minKey={c.min} maxKey={c.max} picked={c.picked} rangeFrom={cFrom} rangeTo={cTo} />
                  </section>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200/70 flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[180px] text-sm text-slate-600">
                  <span className="font-semibold text-slate-900">{cFrom ? short(cFrom) : 'Pick a from date'}</span>
                  <span className="mx-1.5 text-slate-400">→</span>
                  <span className="font-semibold text-slate-900">{cTo ? short(cTo) : 'Pick a to date'}</span>
                </div>
                <button type="button" onClick={() => { setCFrom(''); setCTo(''); }} className="h-10 px-3 rounded-xl text-sm font-semibold text-slate-600 hover:bg-white">Clear</button>
                <button type="button" onClick={applyCustom} disabled={!cFrom || !cTo}
                  className="h-10 px-5 rounded-xl text-sm font-semibold text-white bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/25 disabled:opacity-40 disabled:shadow-none">
                  Apply
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
