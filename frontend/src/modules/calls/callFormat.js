export const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

/** 127 -> "2m 7s" */
export const talkText = (s) => {
  const n = Math.max(0, Math.round(Number(s) || 0));
  if (n < 60) return `${n}s`;
  const h = Math.floor(n / 3600); const m = Math.floor((n % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${n % 60}s`;
};
/** A guess, said as one: 127 -> "about 2 min" */
export const aboutText = (s) => (s < 60 ? `about ${Math.round(s)} sec` : s < 5400 ? `about ${Math.round(s / 60)} min` : `about ${(s / 3600).toFixed(1)} hours`);
/** Talk time of a group of calls. Exact and guessed time are both shown, never added. `picked`: how many calls were answered. */
export const talkLine = ({ talk = 0, timed = 0, about = 0, picked = 0 }) => {
  if (timed) return about ? `${talkText(talk)} + ${aboutText(about)}` : talkText(talk);
  if (about) return aboutText(about).replace(/^a/, 'A');
  return picked ? 'Not measured' : '0s';
};
/** 127 -> "2:07" */
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
export const showPhone = (p) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 5)} ${p.slice(5)}` : p || 'Hidden number');
export const nameOf = (c) => c.company || c.name || (c.hidden ? 'Another team’s client' : '') || showPhone(c.phone);

/** What happened, in words. */
export const resultOf = (c) => {
  if (c.live) return c.talking ? 'Talking now' : 'Ringing';
  if (c.connected) return c.direction === 'Inbound' ? 'Answered' : 'Picked up';
  if (c.status === 'Not Placed') return 'Call did not start';
  if (c.status === 'Dialled') return 'No result saved';
  if (c.status === 'No Answer') return 'Not picked up';
  return c.status;
};

/** Today in India, and days before it, as YYYY-MM-DD. */
export const dayKey = (back = 0) => new Date(Date.now() + 5.5 * 3600e3 - back * 864e5).toISOString().slice(0, 10);
export const PERIODS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month'], ['custom', 'Custom dates']];
export const datesOf = (p) => {
  if (p === 'yesterday') return { from: dayKey(1), to: dayKey(1) };
  if (p === 'week') return { from: dayKey(6), to: dayKey() };
  if (p === 'month') return { from: `${dayKey().slice(0, 7)}-01`, to: dayKey() };
  return { from: dayKey(), to: dayKey() };
};
