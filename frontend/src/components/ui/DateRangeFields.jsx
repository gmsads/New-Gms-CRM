import DateInput from './DateInput';

/**
 * Two calendars side by side: a From date and a To date.
 * Values are 'YYYY-MM-DD' strings ('' when empty). onChange gets { from, to }.
 * The To date can't be before the From date, and neither can be after `max` (today by default).
 */
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function DateRangeFields({ from = '', to = '', onChange, max, className = '', fieldClassName = '' }) {
  const top = max === null ? undefined : (max || todayKey());
  const setFrom = (v) => onChange?.({ from: v, to: to && v && to < v ? v : to });
  const setTo = (v) => onChange?.({ from: from && v && from > v ? v : from, to: v });
  return (
    <div className={`grid grid-cols-2 gap-2 ${className}`}>
      <label className="block min-w-0">
        <span className="mb-1 block text-[11px] font-semibold text-slate-500">From</span>
        <DateInput value={from} max={to || top} onChange={(e) => setFrom(e.target.value)} aria-label="From date" placeholder="From date"
          className={`w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm ${fieldClassName}`} />
      </label>
      <label className="block min-w-0">
        <span className="mb-1 block text-[11px] font-semibold text-slate-500">To</span>
        <DateInput value={to} min={from || undefined} max={top} onChange={(e) => setTo(e.target.value)} aria-label="To date" placeholder="To date"
          className={`w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm ${fieldClassName}`} />
      </label>
    </div>
  );
}
