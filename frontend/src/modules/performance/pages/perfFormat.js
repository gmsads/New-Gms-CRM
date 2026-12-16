// Helpers for the Performance page.

// ₹ in Indian units: ₹950, ₹12.5 K, ₹3.1 L, ₹1.2 Cr.
export const money = (n, { exact = false } = {}) => {
  const v = Math.round(Number(n) || 0);
  if (exact || Math.abs(v) < 1000) return `₹${v.toLocaleString('en-IN')}`;
  const a = Math.abs(v);
  const [d, u] = a >= 1e7 ? [1e7, 'Cr'] : a >= 1e5 ? [1e5, 'L'] : [1e3, 'K'];
  const x = v / d;
  return `₹${(Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toLocaleString('en-IN')} ${u}`;
};

export const num = (n) => (Number(n) || 0).toLocaleString('en-IN');

// Level look: ring/accent colour and the words shown under the score.
export const LEVEL_STYLE = {
  star: { ring: '#EDA52E', text: 'text-gold-300', chip: 'bg-gold-400/15 text-gold-200 ring-gold-300/30', line: 'An outstanding month. You are setting the pace for the team.', other: 'An outstanding month, setting the pace for the team.' },
  strong: { ring: '#46AF7E', text: 'text-go-300', chip: 'bg-go-400/15 text-go-200 ring-go-300/30', line: 'Solid work. You are on track, keep the rhythm going.', other: 'Solid work and on track this month.' },
  building: { ring: '#A5A9E2', text: 'text-ink-200', chip: 'bg-white/10 text-ink-100 ring-white/20', line: 'Good progress. Close the biggest gap below to reach the next level.', other: 'Good progress, with room to reach the next level.' },
  push: { ring: '#EA7070', text: 'text-stop-300', chip: 'bg-stop-400/15 text-stop-200 ring-stop-300/30', line: 'Every call counts. Start with the next step below and build from there.', other: 'Needs support this month. The next step below is the place to start.' },
};

export const LEVELS = [
  { min: 90, key: 'star', label: 'Star performer' },
  { min: 75, key: 'strong', label: 'On track' },
  { min: 50, key: 'building', label: 'Building momentum' },
  { min: 0, key: 'push', label: 'Needs a push' },
];

// Points needed to reach the next level, or null at the top.
export const nextLevel = (score) => {
  if (score == null) return null;
  const up = [...LEVELS].reverse().find((l) => l.min > score);
  return up ? { label: up.label, points: Math.ceil(up.min - score) } : null;
};

export const scoreTone = (s) => (s == null ? 'paper' : s >= 90 ? 'gold' : s >= 75 ? 'go' : s >= 50 ? 'ink' : 'stop');

export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const shiftMonth = (key, by) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + by, 1));
};

// Period chosen on the page: { kind: 'month', month } | { kind: 'year', year } | { kind: 'custom', from, to }
export const periodQuery = (p) => (p.kind === 'year' ? `year=${p.year}` : p.kind === 'custom' ? `from=${p.from}&to=${p.to}` : `month=${p.month}`);
// Wording for the period the report covers (unit from the server: month, year or period).
export const THIS_UNIT = { month: 'this month', year: 'this year', period: 'in these dates' };
export const LAST_UNIT = { month: 'last month', year: 'last year', period: 'the previous period' };
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const ROLE_LABEL =(r) => (r || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace('Exec', 'Executive').replace('Sr ', 'Senior ');

export const ATTENDANCE_LOOK = {
  PRESENT: { label: 'Present', cls: 'bg-go-500 text-white' },
  WORK_FROM_HOME: { label: 'Work from home', cls: 'bg-go-300 text-go-950' },
  HALF_DAY: { label: 'Half day', cls: 'bg-gold-300 text-gold-950' },
  LEAVE: { label: 'Leave', cls: 'bg-ink-200 text-ink-900' },
  HOLIDAY: { label: 'Holiday', cls: 'bg-ink-100 text-ink-700' },
  ABSENT: { label: 'Absent', cls: 'bg-stop-500 text-white' },
  OFF: { label: 'Weekly off', cls: 'bg-paper-100 text-paper-400' },
};

// Desk time (from the Lead Desk working-session bar) is shown to these roles only.
export const DESK_LEADER_ROLES = [
  'ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR',
  'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER',
];

// Colours from the logo palette: working time in blues, time away in amber / brick / grey.
export const DESK_COLORS = {
  Calling: '#2559A7', AfterCallWork: '#1479C2', Available: '#7DB9E8', Meeting: '#393185',
  Break: '#D99A1E', Lunch: '#C2544A', Idle: '#CBD0DD',
};

// 5400 -> "1h 30m", 300 -> "5m", 40 -> "40s"
export const duration = (secs) => {
  const s = Math.max(0, Math.round(Number(secs) || 0));
  if (s < 60) return s ? `${s}s` : '0m';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
};

// "2026-12-13" -> "Sun, 13 Dec"
export const dayLabel = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });