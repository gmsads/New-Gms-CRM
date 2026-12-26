// Filters the dashboard puts in a list page's URL when a chart is clicked.
// The list pages read them, apply them, and show a note with a way to clear them.
export const DASH_KEYS = ['from', 'to', 'label', 'product', 'stage', 'pay', 'clientGroup', 'live', 'priority', 'minStage', 'appt', 'age', 'late', 'client', 'owed', 'mine', 'person', 'waiting'];

/** The person a dashboard link is limited to: one team member, or the viewer themselves. */
export const dashPerson = (dash, user) => dash.person || (dash.mine ? user?._id : '') || '';

/** Builds `/path?from=..&to=..&label=..&extra..` skipping empty values. */
export const dashLink = (path, period, extra = {}) => {
  const q = new URLSearchParams();
  if (period?.from) q.set('from', period.from.toISOString());
  if (period?.to) q.set('to', period.to.toISOString());
  Object.entries({ ...extra, label: extra.label || period?.label }).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, String(v)); });
  const s = q.toString();
  return s ? `${path}?${s}` : path;
};

/** Reads the dashboard filters from a location.search string. */
export const readDash = (search) => {
  const q = new URLSearchParams(search || '');
  const out = {};
  DASH_KEYS.forEach((k) => { const v = q.get(k); if (v) out[k] = v; });
  return out;
};

export const hasDash = (search) => Object.keys(readDash(search)).some((k) => k !== 'label');

/** The search string without the dashboard filters (for the Clear button). */
export const withoutDash = (search) => {
  const q = new URLSearchParams(search || '');
  DASH_KEYS.forEach((k) => q.delete(k));
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** True when the date falls in [from, to). Missing bounds are open. */
export const inDashPeriod = (date, dash) => {
  if (!dash.from && !dash.to) return true;
  const d = date ? new Date(date) : null;
  if (!d || isNaN(d)) return false;
  if (dash.from && d < new Date(dash.from)) return false;
  if (dash.to && d >= new Date(dash.to)) return false;
  return true;
};

// Appointment status groups shown on the dashboard.
export const APPT_GROUPS = {
  completed: ['SALE_CONFIRMED', 'LOST', 'COMPLETED', 'Completed'],
  pending: ['PENDING', 'SCHEDULED', 'RESCHEDULED', 'Upcoming'],
  progress: ['IN_PROGRESS', 'FOLLOWUP_REQUIRED'],
  cancelled: ['CANCELLED', 'CLIENT_NOT_AVAILABLE', 'CANCELED', 'Canceled'],
};

/** Prospect likelihood group: hot first, then expected, everything else cold. */
export const prospectGroup = (p) => {
  if (p.priority === 'Hot') return 'hot';
  if (p.priority === 'Expected in next month' || p.priority === 'Warm' || p.stage === 'Negotiation') return 'expected';
  return 'cold';
};

// Plain names for the unpaid-money age groups (the server's keys stay the same).
export const AGE_NAMES = { '0-30': 'Up to 1 month', '31-60': '1 to 2 months', '61-90': '2 to 3 months', '90+': 'Over 3 months' };

export const PROSPECT_STAGES =['Lead', 'Prospect', 'Follow-up', 'Appointment', 'Proposal', 'Negotiation', 'Won'];
