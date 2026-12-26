// How a field visit reads on every screen.
const DAY = { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' };
export const visitDate = (d, opts = DAY) => (d ? new Date(d).toLocaleDateString('en-IN', opts) : '');
export const visitTime = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : '');

const OUTCOME = {
  'follow-up': { label: 'Follow-up', chip: 'bg-gold-50 text-gold-800 ring-gold-200', color: '#D99A1E' },
  'order confirmed': { label: 'Order confirmed', chip: 'bg-go-50 text-go-800 ring-go-200', color: '#23935F' },
  'not-interested': { label: 'Not interested', chip: 'bg-stop-50 text-stop-700 ring-stop-200', color: '#C2544A' },
  Completed: { label: 'Done', chip: 'bg-go-50 text-go-800 ring-go-200', color: '#23935F' },
  Cancelled: { label: 'Cancelled', chip: 'bg-paper-100 text-paper-600 ring-paper-200', color: '#858CA3' },
};
OUTCOME.Canceled = OUTCOME.Cancelled;
const PLANNED = { label: 'Planned', chip: 'bg-ink-50 text-ink-800 ring-ink-200', color: '#2559A7' };
/** An outcome only counts once the visit has been made; until then it is planned. */
export const outcomeOf = (status, made = true) => (made || /^cancel/i.test(status || '') ? OUTCOME[status] : null) || (made ? { ...PLANNED, label: status || 'Visit' } : PLANNED);

export const phoneDigits = (p) => String(p || '').replace(/\D/g, '').slice(-10);
export const waLink = (p) => `https://wa.me/91${phoneDigits(p)}`;
export const directionsLink = (v) => `https://www.google.com/maps/dir/?api=1&destination=${v.lat != null ? `${v.lat},${v.lng}` : encodeURIComponent([v.business, v.place].filter(Boolean).join(', '))}`;

/** A row of the visits list, in the shape the details screen uses. */
export const fromRow = (v) => ({
  id: v._id, business: v.businessName || v.clientName || v.title || 'Visit', contact: v.clientName || '', phone: v.phone || '',
  place: v.location || '', purpose: v.purpose || '', remark: v.remark || '', followUpDate: v.followUpDate || null,
});

/** The day's visits page for one person or everyone. Dates are 'YYYY-MM-DD'. */
export const dayVisitsPath = ({ from, to, person } = {}) => {
  const q = new URLSearchParams();
  if (from) q.set('from', from);
  if (to && to !== from) q.set('to', to);
  if (person) q.set('person', person);
  const s = q.toString();
  return `/reports/field-visits${s ? `?${s}` : ''}`;
};

/** Where this user finds a prospect: their own list, or the team list for sales managers. */
export const prospectPath = (user, phone, ownerId) => {
  const team = ['SALES_MANAGER', 'SR_SALES_MANAGER'].includes(user?.role) && String(ownerId) !== String(user?._id);
  return `${team ? '/manager/team-prospects' : '/prospects'}?find=${phoneDigits(phone)}`;
};
