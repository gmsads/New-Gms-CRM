// Date helpers for the DatePicker. Values are local 'YYYY-MM-DD' strings, like <input type="date">.

export const pad = (n) => String(n).padStart(2, '0');
export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (s) => {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
export const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);

export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/** 6 weeks of days for the month containing `month`, Sunday first. */
export function monthGrid(month) {
  const first = startOfMonth(month);
  const start = addDays(first, -first.getDay());
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export const fmtShort = (s) => {
  const d = fromKey(s);
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
};
export const fmtLong = (s) => {
  const d = fromKey(s);
  return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

export const fmtNumeric = (s) => {
  const d = fromKey(s);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '';
};

export function rangeLabel(from, to) {
  if (from && to) {
    if (from === to) return fmtLong(from);
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    return `${sameYear ? fmtShort(from) : fmtLong(from)} – ${fmtLong(to)}`;
  }
  if (from) return `From ${fmtLong(from)}`;
  if (to) return `Until ${fmtLong(to)}`;
  return '';
}

/** Quick ranges, worked out from `today`. */
export function rangePresets(today) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const weekStart = addDays(t, -t.getDay());
  const lastMonthStart = addMonths(t, -1);
  return [
    { key: 'today', label: 'Today', from: t, to: t },
    { key: 'yesterday', label: 'Yesterday', from: addDays(t, -1), to: addDays(t, -1) },
    { key: 'week', label: 'This week', from: weekStart, to: t },
    { key: '7', label: 'Last 7 days', from: addDays(t, -6), to: t },
    { key: 'month', label: 'This month', from: startOfMonth(t), to: t },
    { key: 'lastmonth', label: 'Last month', from: lastMonthStart, to: addDays(startOfMonth(t), -1) },
    { key: '30', label: 'Last 30 days', from: addDays(t, -29), to: t },
  ].map((p) => ({ ...p, from: toKey(p.from), to: toKey(p.to) }));
}
