// Shared helpers for the lead pop-ups (call outcome, remark, follow-up).

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Quick picks for "when next". Each returns { date, time } in the user's local time. */
export function quickTimes(kind = 'followup') {
  const now = new Date();
  const at = (days, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d; };
  const inHours = (h) => { const d = new Date(now.getTime() + h * 3600000); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d; };
  const evening = now.getHours() < 17 ? at(0, 18) : at(1, 11);
  const nextMonday = (() => { const d = at(0, 11); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return d; })();
  const picks = kind === 'retry'
    ? [['In 2 hours', inHours(2)], [now.getHours() < 17 ? 'This evening' : 'Tomorrow 11 am', evening], ['Tomorrow 10 am', at(1, 10)]]
    : [['Tomorrow 11 am', at(1, 11)], ['In 3 days', at(3, 11)], ['Next Monday', nextMonday], ['In 2 weeks', at(14, 11)]];
  return picks.map(([label, d]) => ({ label, date: isoDate(d), time: hhmm(d) }));
}

export const whenLabel = (date, time) => {
  if (!date) return '';
  const d = new Date(`${date}T${time || '10:00'}:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

export const isPast = (date, time) => {
  if (!date) return false;
  const d = new Date(`${date}T${time || '10:00'}:00`);
  return d.getTime() < Date.now() - 5 * 60000;
};

export const NEEDS = ['Boards', 'Banners', 'Hoarding', 'Standees', 'Brochures', 'Digital Marketing', 'Social Media', 'Video Ads', 'Other'];
export const LOST_REASONS = ['Price too high', 'Already has a vendor', 'No need right now', 'Not the decision maker', 'Bad past experience', 'Other'];
export const WHEN_NEEDED = ['This week', 'This month', 'Next month', 'Not decided'];

export const fieldCls = 'w-full rounded-xl border border-paper-200 bg-white px-3 py-2.5 text-sm text-paper-900 placeholder:text-paper-400 focus:outline-none focus:ring-2 focus:ring-ink-500/30 focus:border-ink-400';
