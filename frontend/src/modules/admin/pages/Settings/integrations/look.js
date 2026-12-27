// Settings > Integrations: shared styles, and what each connection's state is called.
import { AlertTriangle, CheckCircle2, Circle, PauseCircle } from 'lucide-react';

export const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

export const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
export const btn = `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors disabled:opacity-50 ${focus}`;
export const quiet = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
export const main = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
export const danger = `${btn} text-red-700 hover:bg-red-50`;
export const input = 'h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 sm:text-sm';

export const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const GOOD = { tone: 'text-emerald-700 bg-emerald-50', Icon: CheckCircle2 };
const PLAIN = { tone: 'text-slate-600 bg-slate-100', Icon: Circle };
export function statusOf(item) {
  if (item.kind === 'elsewhere') return item.status === 'CONNECTED' && item.isActive ? { ...GOOD, label: 'Set up' } : { ...PLAIN, label: 'Not set up' };
  if (item.status === 'NOT_CONNECTED') return { ...PLAIN, label: 'Not connected' };
  if (item.keyUnreadable || item.lastError) return { label: 'Needs attention', tone: 'text-red-700 bg-red-50', Icon: AlertTriangle };
  if (item.status !== 'CONNECTED') return { label: 'Finish setup', tone: 'text-amber-800 bg-amber-50', Icon: AlertTriangle };
  if (item.kind === 'ai') return item.isActive ? { ...GOOD, label: 'Answering on WhatsApp' } : { ...GOOD, label: 'Key saved' };
  if (!item.isActive) return { ...PLAIN, label: 'Off', Icon: PauseCircle };
  if (item.test) return { label: 'Test mode', tone: 'text-amber-800 bg-amber-50', Icon: AlertTriangle };
  if (item.lastLeadAt || ['pull', 'razorpay', 'outpero', 'exotel', 'custom'].includes(item.kind)) return { ...GOOD, label: 'Connected' };
  return { label: 'Waiting for first enquiry', tone: 'text-sky-800 bg-sky-50', Icon: Circle };
}
export function detailOf(item) {
  if (item.keyUnreadable) return 'A saved key cannot be read. Enter it again.';
  if (item.lastError) return item.lastError;
  if (item.kind === 'razorpay') return item.lastLeadAt ? `Last payment message ${when(item.lastLeadAt)}` : '';
  if (item.kind === 'exotel' && item.lastSentAt) return `Last call ${when(item.lastSentAt)}`;
  if (item.lastSentAt) return `Last sent ${when(item.lastSentAt)}`;
  if (item.lastLeadAt) return `Last enquiry ${when(item.lastLeadAt)}`;
  if (item.lastCheckAt) return `Last checked ${when(item.lastCheckAt)}`;
  return '';
}
