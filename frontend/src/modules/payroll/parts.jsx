import { ChevronLeft, ChevronRight } from 'lucide-react';
import MonthYearSelect from '../../components/ui/MonthYearSelect';
import { STATES, addMonths, plural, rs, thisMonth } from './payFormat';

/** Pick a month: arrows for the next one, or any month and year from the lists. Ends at this month unless `ahead` allows more. */
export function MonthPick({ month, onChange, ahead = 0 }) {
  const now = addMonths(thisMonth(), ahead);
  const years = Array.from({ length: +now.slice(0, 4) - 2019 }, (_, i) => +now.slice(0, 4) - i);
  const arrow = 'grid h-11 w-11 place-items-center rounded-xl text-ink-700 hover:bg-paper-50 disabled:opacity-30';
  return (
    <div className="inline-flex items-center rounded-xl bg-white ring-1 ring-paper-200">
      <button type="button" className={arrow} aria-label="Month before" disabled={month <= '2020-01'} onClick={() => onChange(addMonths(month, -1))}><ChevronLeft className="h-5 w-5" /></button>
      <MonthYearSelect year={+month.slice(0, 4)} month={+month.slice(5, 7) - 1} years={years} min="2020-01-01" max={`${now}-28`} onChange={(y, m) => onChange(`${y}-${String(m + 1).padStart(2, '0')}`)} />
      <button type="button" className={arrow} aria-label="Month after" disabled={month >= now} onClick={() => onChange(addMonths(month, 1))}><ChevronRight className="h-5 w-5" /></button>
    </div>
  );
}

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
/** The month as a calendar. With `onPick`, days can be chosen to change them. */
export function DayCalendar({ days, picked, onPick, canPick = () => true }) {
  if (!days?.length) return null;
  const lead = new Date(`${days[0].key}T00:00:00Z`).getUTCDay();
  const used = [...new Set(days.map((d) => d.state))].filter((s) => STATES[s]?.short);
  return (
    <div>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Days of the month">
        {WEEK.map((w, i) => <span key={i} aria-hidden="true" className="pb-1 text-center text-xs font-medium text-paper-500">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {days.map((d) => {
          const s = STATES[d.state] || STATES.UPCOMING;
          const on = picked?.has(d.key);
          const say = `${+d.key.slice(8)}: ${s.label}${d.late ? `, ${d.late} minutes late` : ''}${d.worked ? ', worked' : ''}${d.note ? `, ${d.note}` : ''}`;
          const body = (
            <>
              <span className="text-xs tabular-nums">{+d.key.slice(8)}</span>
              <span className="text-sm font-bold leading-4">{s.short || '\u00a0'}</span>
              {(d.late > 0 || d.fixed) && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-gold-600" />}
            </>
          );
          const cls = `relative flex h-12 min-w-0 flex-col items-center justify-center rounded-lg ring-1 ring-inset ${s.cls} ${on ? 'outline outline-2 outline-offset-1 outline-ink-600' : ''}`;
          return onPick && canPick(d)
            ? <button key={d.key} type="button" title={say} aria-label={say} aria-pressed={!!on} onClick={() => onPick(d.key)} className={`${cls} hover:brightness-95`}>{body}</button>
            : <span key={d.key} role="img" title={say} aria-label={say} className={cls}>{body}</span>;
        })}
      </div>
      <p className="mt-2 text-xs text-paper-600">
        {used.map((s) => `${STATES[s].short} ${STATES[s].label.toLowerCase()}`).join(', ')}. {days.some((d) => d.late > 0 || d.fixed) && 'A dot means late, or settled by HR.'}
      </p>
    </div>
  );
}

const Line = ({ label, sub, amount, minus, strong }) => (
  <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? 'border-t border-paper-200 pt-2 font-semibold text-ink-950' : 'text-paper-800'}`}>
    <span className="min-w-0 break-words text-sm">{label}{sub && <span className="text-paper-500"> {sub}</span>}</span>
    <span className={`shrink-0 text-sm tabular-nums ${minus ? 'text-stop-700' : ''}`}>{minus ? '−' : ''}{rs(amount)}</span>
  </div>
);

/** Salary, every cut with its reason, additions, deductions, and what is paid. */
export function PayLines({ p }) {
  const cuts = p.cuts || []; const adds = p.additions || []; const less = p.deductions || [];
  return (
    <div>
      <Line label="Monthly salary" amount={p.salary} />
      {cuts.map((c) => <Line key={c.code} label={c.label} sub={plural(c.days, 'day')} amount={c.amount} minus />)}
      {cuts.length > 0 && adds.length + less.length > 0 && <Line label="Salary earned" amount={p.earned} strong />}
      {adds.map((a, i) => <Line key={`a${i}`} label={a.label} amount={a.amount} />)}
      {less.map((d, i) => <Line key={`d${i}`} label={d.label} amount={d.amount} minus />)}
      <Line label="To pay" amount={p.net} strong />
    </div>
  );
}

export const Empty = ({ children }) => <p className="rounded-2xl bg-white p-6 text-center text-sm text-paper-600 ring-1 ring-paper-200">{children}</p>;
export const Chip = ({ tone = 'paper', children }) => {
  const cls = { paper: 'bg-paper-100 text-paper-700', gold: 'bg-gold-50 text-gold-800', go: 'bg-go-50 text-go-700', stop: 'bg-stop-50 text-stop-700', ink: 'bg-ink-50 text-ink-700' }[tone];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{children}</span>;
};
