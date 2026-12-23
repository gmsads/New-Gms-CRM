// Words, colours and small helpers shared by the service screens.
import { Inbox, CalendarClock, Wrench, PenLine, CheckCircle2 } from 'lucide-react';

export const STAGES = [
  { key: 'waiting', label: 'To schedule', short: 'Schedule', path: 'queue', Icon: Inbox, tone: 'bg-paper-100 text-ink-800 ring-paper-200', empty: 'Jobs open here when printing is finished and checked.' },
  { key: 'scheduled', label: 'Visit booked', short: 'Booked', path: 'scheduled', Icon: CalendarClock, tone: 'bg-ink-50 text-ink-800 ring-ink-200', empty: 'No visits booked.' },
  { key: 'onsite', label: 'At site', short: 'At site', path: 'active', Icon: Wrench, tone: 'bg-gold-50 text-gold-800 ring-gold-200', empty: 'Nobody is fitting a job right now.' },
  { key: 'signoff', label: 'Client sign-off', short: 'Sign-off', path: 'signoff', Icon: PenLine, tone: 'bg-go-50 text-go-800 ring-go-200', empty: 'No finished work waiting for the client to accept it.' },
  { key: 'done', label: 'Done', short: 'Done', path: 'completed', Icon: CheckCircle2, tone: 'bg-paper-50 text-paper-600 ring-paper-200', empty: 'Nothing finished in the last 45 days.' },
];
export const stageInfo = (key) => STAGES.find((s) => s.key === key) || STAGES[0];

export const DELAY_REASONS = ['Site Not Ready', 'Client Not Available', 'Labour Unavailable', 'Vehicle Issue', 'Vendor Delay', 'Weather', 'Material Issue', 'Other'];
export const PHOTO_TYPES = [
  { key: 'BEFORE', label: 'Before', need: true },
  { key: 'DURING', label: 'During', need: false },
  { key: 'AFTER', label: 'After', need: true },
  { key: 'SIGNATURE', label: 'Signature', need: false },
];

export const clientName = (j) => j.client?.company || j.client?.name || 'Client';
export const jobKey = (j) => `${j.orderId}-${j.itemIndex}`;
export const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const timeOnly = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
export const isToday = (d) => !!d && new Date(d).toDateString() === new Date().toDateString();

const DAY = 864e5;
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export function dueText(job, now = new Date()) {
  if (!job.due) return { text: 'No date', tone: 'text-paper-400' };
  const date = new Date(job.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (job.stage === 'done') return { text: date, tone: 'text-paper-500', date };
  const diff = Math.round((dayStart(job.due) - dayStart(now)) / DAY);
  if (diff < 0) return { text: `Late by ${-diff} day${diff === -1 ? '' : 's'}`, tone: 'text-stop-700 font-semibold', date };
  if (diff === 0) return { text: 'Due today', tone: 'text-gold-800 font-semibold', date };
  if (diff === 1) return { text: 'Due tomorrow', tone: 'text-gold-800', date };
  return { text: `Due in ${diff} days`, tone: 'text-paper-600', date };
}

// "Today 3:00 pm", "Tomorrow 10:00 am", "16 Dec, 10:00 am"
export function visitText(d) {
  if (!d) return '';
  const diff = Math.round((dayStart(d) - dayStart(new Date())) / DAY);
  const t = timeOnly(d);
  if (diff === 0) return `Today ${t}`;
  if (diff === 1) return `Tomorrow ${t}`;
  if (diff === -1) return `Yesterday ${t}`;
  return when(d);
}

export const crewText = (j) => [j.fitter?.name, j.labour?.length ? `${j.labour.length} labour` : '', j.vendor?.name].filter(Boolean).join(', ');

// A manager can move a job to another person until the work is done.
export const canTransfer = (j) => ['waiting', 'scheduled', 'onsite'].includes(j.stage);

export function nextStep(job, role = 'manager') {
  if (job.stage === 'waiting') return { key: 'schedule', label: 'Book visit' };
  if (job.stage === 'scheduled') return { key: 'start', label: 'Start work' };
  if (job.stage === 'onsite') return job.ready.before && job.ready.after ? { key: 'signoff', label: 'Ask for sign-off' } : { key: 'photo', label: 'Add photos' };
  if (job.stage === 'signoff' && role !== 'exec') return { key: 'complete', label: 'Close job' };
  return null;
}

export const money = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
