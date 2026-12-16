// Shared look and helpers for attendance, branches and check-in.

// Who can set up branches, and who can open the attendance board.
export const BRANCH_ADMIN_ROLES = ['ADMIN', 'HR', 'MD_CEO', 'CEO', 'COO'];
export const BOARD_ROLES = [
  ...BRANCH_ADMIN_ROLES,
  'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER',
];
// Mirrors the server: these roles may check in from anywhere; these don't check in at all.
export const FIELD_ROLES = ['SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'FIELD_EXEC'];
export const EXEMPT_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'VENDOR', 'AGENT'];

export const STATE_LOOK = {
  ON_TIME: { label: 'On time', chip: 'bg-go-50 text-go-700 ring-go-200', dot: '#23935F' },
  MARKED: { label: 'Marked by HR', chip: 'bg-go-50 text-go-700 ring-go-200', dot: '#23935F' },
  LATE: { label: 'Late', chip: 'bg-gold-50 text-gold-700 ring-gold-200', dot: '#D99A1E' },
  NOT_IN: { label: 'Not checked in', chip: 'bg-paper-100 text-paper-600 ring-paper-200', dot: '#858CA3' },
  ABSENT: { label: 'Absent', chip: 'bg-stop-50 text-stop-700 ring-stop-200', dot: '#C2544A' },
  LEAVE: { label: 'On leave', chip: 'bg-ink-50 text-ink-700 ring-ink-200', dot: '#2559A7' },
  HOLIDAY: { label: 'Holiday', chip: 'bg-ink-50 text-ink-700 ring-ink-200', dot: '#2559A7' },
};

export const distance = (m) => (m == null ? '' : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

// Opens the spot in Google Maps in a new tab; nothing is sent anywhere until it is clicked.
export const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;

// "17.4486, 78.3908", a Google Maps link with @lat,lng or ?q=lat,lng → { lat, lng } or null.
export function parseCoords(text) {
  const s = String(text || '');
  const m = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    || s.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)
    || s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]); const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

// "09:30" → "9:30 am"
export function clock(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
export const clockOf = (date) => (date ? new Date(date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');

export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const lateText = (min) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m late` : `${min} min late`);
