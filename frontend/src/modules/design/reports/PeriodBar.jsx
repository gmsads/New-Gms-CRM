// Period buttons (this month, last month...) and "Pick dates" for report pages.
import { useState } from 'react';
import DateRangeFields from '../../../components/ui/DateRangeFields';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function range(key) {
  const now = new Date();
  if (key === 'last-month') return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (key === '7') return { from: ymd(new Date(now.getTime() - 6 * 864e5)), to: ymd(now) };
  if (key === '30') return { from: ymd(new Date(now.getTime() - 29 * 864e5)), to: ymd(now) };
  return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
}
const RANGES = [['month', 'This month'], ['last-month', 'Last month'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['custom', 'Pick dates']];

export default function PeriodBar({ onChange, children }) {
  const [key, setKey] = useState('month');
  const [custom, setCustom] = useState(() => range('month'));
  const pick = (k) => { setKey(k); onChange(k === 'custom' ? custom : range(k)); };
  const pickDates = (v) => { setCustom(v); if (v.from && v.to) onChange(v); };
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="radiogroup" aria-label="Period">
        {RANGES.map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={key === k} onClick={() => pick(k)}
            className={`h-10 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold ${key === k ? 'bg-ink-700 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>{label}</button>
        ))}
      </div>
      {key === 'custom' && <DateRangeFields from={custom.from} to={custom.to} onChange={pickDates} className="w-full sm:w-[320px]" fieldClassName="!rounded-xl" />}
      {children}
    </div>
  );
}
