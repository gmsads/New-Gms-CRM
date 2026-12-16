// Helpers shared by the designer report pages.

export const DONE = ['Completed', 'Client-Design Approved'];

// Status words a designer would use, and the chip colour for each.
export const STATUS_LOOK = {
  Assigned: { label: 'Not started', cls: 'bg-paper-100 text-paper-600 ring-paper-200' },
  'In Progress': { label: 'Designing', cls: 'bg-ink-50 text-ink-700 ring-ink-100' },
  'Demo Shared': { label: 'With client', cls: 'bg-gold-50 text-gold-800 ring-gold-200' },
  'Revision Requested': { label: 'Changes asked', cls: 'bg-stop-50 text-stop-700 ring-stop-100' },
  Completed: { label: 'Done', cls: 'bg-go-50 text-go-700 ring-go-100' },
  'Client-Design Approved': { label: 'Client file approved', cls: 'bg-go-50 text-go-700 ring-go-100' },
  'Client-Design Rejected': { label: 'Client file rejected', cls: 'bg-stop-50 text-stop-700 ring-stop-100' },
};
export const statusLook = (s) => STATUS_LOOK[s] || { label: s || 'Unknown', cls: 'bg-paper-100 text-paper-600 ring-paper-200' };

export const PRIORITY_ORDER = ['Urgent', 'High', 'Normal', 'Low'];
export const PRIORITY_DOT = { Urgent: 'bg-stop-500', High: 'bg-gold-500', Normal: 'bg-ink-400', Low: 'bg-paper-300' };

// 3.5 -> "3.5 h", 30 -> "1.3 days"
export const turnaround = (h) => {
  if (h == null) return '–';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 24) return `${Math.round(h * 10) / 10} h`;
  return `${Math.round((h / 24) * 10) / 10} days`;
};

export const shortDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '–');
export const dateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–');

// "today", "yesterday", "3 days ago"
export const ago = (d, now) => {
  if (!d) return '–';
  const days = Math.floor((now - new Date(d)) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
};

export const fileSize = (b) => (!b ? '' : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const isImage = (url = '') => /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(url) || url.startsWith('data:image');

// Phone in a form WhatsApp accepts: digits only, with India's 91 in front of a 10-digit number.
export const waNumber = (phone = '') => {
  const d = String(phone).replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};

// Turns a table into a CSV download.
export const downloadCsv = (filename, header, rows) => {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Minutes as "45m", "3h", "2h 30m", "1d 2h" (a working day is 9 hours).
export function mins(m) {
  const v = Math.max(0, Math.round(Number(m) || 0));
  if (v < 60) return `${v}m`;
  const h = Math.floor(v / 60);
  const r = v % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

export const SIZE_LOOK = {
  Simple: { dot: 'bg-go-400', chip: 'bg-go-50 text-go-800 ring-go-200' },
  Medium: { dot: 'bg-ink-500', chip: 'bg-ink-50 text-ink-800 ring-ink-200' },
  Complex: { dot: 'bg-gold-500', chip: 'bg-gold-50 text-gold-900 ring-gold-200' },
};

// YYYY-MM-DD for today plus n days, in the viewer's time.
export function dayPlus(n = 0) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const weekdayShort = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short' });
export const dayNum = (key) => new Date(`${key}T12:00:00`).getDate();