// Calendar heading: pick any month and any year directly, no clicking through month by month.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const cls = 'h-9 cursor-pointer rounded-lg border-0 bg-transparent px-1 text-sm font-bold text-slate-900 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400';

/**
 * @param {number}   year, month   what the calendar shows (month 0-11)
 * @param {number[]} years         years to offer
 * @param {string}   [min], [max]  'YYYY-MM-DD' limits; months and years outside them can't be picked
 * @param {string}   [name]        "From" / "To", read out by screen readers
 */
export default function MonthYearSelect({ year, month, years, min, max, onChange, name = '' }) {
  const lo = min ? min.slice(0, 7) : '';
  const hi = max ? max.slice(0, 7) : '';
  const off = (y, m) => {
    const k = `${y}-${String(m + 1).padStart(2, '0')}`;
    return Boolean((lo && k < lo) || (hi && k > hi));
  };
  const list = [...new Set([...years, year])]
    .filter((y) => y === year || ((!lo || y >= Number(lo.slice(0, 4))) && (!hi || y <= Number(hi.slice(0, 4)))))
    .sort((a, b) => b - a);
  // Changing the year can land on a month outside the limits: move to the nearest allowed one.
  const pickYear = (y) => {
    let m = month;
    if (hi && off(y, m) && y === Number(hi.slice(0, 4))) m = Number(hi.slice(5, 7)) - 1;
    if (lo && off(y, m) && y === Number(lo.slice(0, 4))) m = Number(lo.slice(5, 7)) - 1;
    onChange(y, m);
  };
  const say = (what) => (name ? `${name}: ${what.toLowerCase()}` : what);
  return (
    <span className="inline-flex items-center gap-0.5">
      <select aria-label={say('Month')} value={month} onChange={(e) => onChange(year, Number(e.target.value))} className={cls}>
        {MONTHS.map((m, i) => <option key={m} value={i} disabled={off(year, i)}>{m}</option>)}
      </select>
      <select aria-label={say('Year')} value={year} onChange={(e) => pickYear(Number(e.target.value))} className={`${cls} tabular-nums`}>
        {list.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </span>
  );
}
