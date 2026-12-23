// Words, colours and small helpers shared by the production manager screens.
import { Inbox, Printer, ShieldCheck, PackageCheck, Truck } from 'lucide-react';

export const STAGES = [
  { key: 'queue', label: 'In queue', short: 'Queue', path: 'queue', Icon: Inbox, tone: 'bg-paper-100 text-ink-800 ring-paper-200', dot: 'bg-paper-400', empty: 'Finished designs land here, ready to print.' },
  { key: 'printing', label: 'Printing', short: 'Printing', path: 'printing', Icon: Printer, tone: 'bg-ink-50 text-ink-800 ring-ink-200', dot: 'bg-ink-500', empty: 'Nothing on the machines right now.' },
  { key: 'qc', label: 'Quality check', short: 'Check', path: 'qc', Icon: ShieldCheck, tone: 'bg-gold-50 text-gold-800 ring-gold-200', dot: 'bg-gold-500', empty: 'No printed jobs waiting for your check.' },
  { key: 'ready', label: 'Ready to hand over', short: 'Ready', path: 'handover', Icon: PackageCheck, tone: 'bg-go-50 text-go-800 ring-go-200', dot: 'bg-go-500', empty: 'Jobs that pass the check wait here for the service team.' },
  { key: 'handed', label: 'Handed over', short: 'Handed', path: 'handover?tab=handed', Icon: Truck, tone: 'bg-paper-50 text-paper-600 ring-paper-200', dot: 'bg-paper-300', empty: 'Nothing handed over in the last 45 days.' },
];
export const stageInfo = (key) => STAGES.find((s) => s.key === key) || STAGES[0];

export const DELAY_REASONS = ['Material Shortage', 'Machine Failure', 'Labour Issue', 'Vendor Delay', 'Busy Schedule', 'Client Delay', 'Design Change', 'Other'];

export const clientName = (j) => j.client?.company || j.client?.name || 'Client';

const DAY = 864e5;
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
// "Late by 3 days", "Due today", "Due tomorrow", "Due in 4 days", plus how worried to be.
export function dueText(job, now = new Date()) {
  if (!job.due) return { text: 'No date', tone: 'text-paper-400' };
  const diff = Math.round((dayStart(job.due) - dayStart(now)) / DAY);
  const done = job.stage === 'ready' || job.stage === 'handed';
  const date = new Date(job.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (done) return { text: date, tone: 'text-paper-500', date };
  if (diff < 0) return { text: `Late by ${-diff} day${diff === -1 ? '' : 's'}`, tone: 'text-stop-700 font-semibold', date, chip: 'bg-stop-50 text-stop-700 ring-stop-200' };
  if (diff === 0) return { text: 'Due today', tone: 'text-gold-800 font-semibold', date, chip: 'bg-gold-50 text-gold-800 ring-gold-200' };
  if (diff === 1) return { text: 'Due tomorrow', tone: 'text-gold-800', date };
  return { text: `Due in ${diff} days`, tone: 'text-paper-600', date };
}

export const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const hoursText = (h) => (h === null || h === undefined ? '–' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h.toFixed(h < 10 ? 1 : 0)} h` : `${(h / 24).toFixed(1)} days`);
// A manager can move a job to another printer until it has passed the check.
export const canTransfer = (j) => ['queue', 'printing', 'qc'].includes(j.stage);
export const jobKey = (j) => `${j.orderId}-${j.itemIndex}`;

// The one thing to do next on a job, by stage. Printers ('exec') can't assign, check or hand over.
export function nextStep(job, role = 'manager') {
  if (role === 'exec') {
    if (job.stage === 'queue') return { key: 'start', label: job.exec ? 'Start printing' : 'Take this job' };
    if (job.stage !== 'printing') return null;
  }
  if (job.stage === 'queue') return job.exec ? { key: 'start', label: 'Start printing' } : { key: 'transfer', label: 'Transfer' };
  if (job.stage === 'printing') return job.photos.length && job.photoAfterRework ? { key: 'send-qc', label: 'Send to check' } : { key: 'photo', label: job.rework ? 'Add new photo' : 'Add photo' };
  if (job.stage === 'qc') return { key: 'check', label: 'Check' };
  if (job.stage === 'ready') return { key: 'handover', label: 'Hand over' };
  return null;
}
