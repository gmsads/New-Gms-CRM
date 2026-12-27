// Words, dates and amounts shared by the payroll screens and the payslip.
export const ADMINS = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const rs = (n) => inrFmt.format(Number(n) || 0);
export const roleName = (r) => (r || '').replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).replace(/\b(Hr|It|Coo|Ceo|Md)\b/g, (w) => w.toUpperCase());
export const niceDay = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
export const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const thisMonth = () => istToday().slice(0, 7);
export const addMonths = (m, n) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
export const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Near the end of a month people work on that month's salary; before that, on the last one. */
export const usualMonth = () => (+istToday().slice(8) >= 25 ? thisMonth() : addMonths(thisMonth(), -1));

// Every day of the month is one of these. The letter shows it without relying on colour.
export const STATES = {
  PRESENT: { label: 'Present', short: 'P', cls: 'bg-go-50 text-go-800 ring-go-200' },
  HALF_DAY: { label: 'Half day', short: '½', cls: 'bg-gold-50 text-gold-800 ring-gold-200' },
  LEAVE: { label: 'Paid leave', short: 'L', cls: 'bg-ink-50 text-ink-700 ring-ink-200' },
  UNPAID_LEAVE: { label: 'Unpaid leave', short: 'UL', cls: 'bg-stop-50 text-stop-700 ring-stop-200' },
  ABSENT: { label: 'Absent', short: 'A', cls: 'bg-stop-50 text-stop-700 ring-stop-200' },
  NOT_MARKED: { label: 'Not marked', short: '?', cls: 'bg-gold-100 text-gold-900 ring-gold-400' },
  WEEKLY_OFF: { label: 'Weekly off', short: 'Off', cls: 'bg-paper-100 text-paper-600 ring-paper-200' },
  HOLIDAY: { label: 'Holiday', short: 'H', cls: 'bg-ink-50 text-ink-700 ring-ink-200' },
  OFF_UNPAID: { label: 'Day off, not paid', short: 'Off', cls: 'bg-stop-50 text-stop-700 ring-stop-200' },
  NOT_JOINED: { label: 'Before joining', short: '', cls: 'bg-white text-paper-400 ring-paper-100' },
  LEFT: { label: 'After leaving', short: '', cls: 'bg-white text-paper-400 ring-paper-100' },
  UPCOMING: { label: 'Still to come', short: '', cls: 'bg-white text-paper-500 ring-paper-200' },
};
export const MARK_AS = [['PRESENT', 'Present'], ['HALF_DAY', 'Half day'], ['PAID_LEAVE', 'Paid leave'], ['HOLIDAY', 'Holiday'], ['ABSENT', 'Absent (cut)']];
