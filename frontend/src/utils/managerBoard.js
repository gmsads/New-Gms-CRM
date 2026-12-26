// Small helpers for the managers' Own / Team dashboards.
import { formatINRConcise } from './numberFormatters';

export const num = (v) => Math.round(v || 0).toLocaleString('en-IN');
export const inr = (v) => formatINRConcise(v || 0).replace(/\s+/g, '');
const plural = (n, one) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;

// Managers whose main dashboard has the switch. Production and service managers have it on their job dashboards.
export const SALES_MANAGERS = ['SALES_MANAGER', 'SR_SALES_MANAGER'];
export const SWITCH_ROLES = [...SALES_MANAGERS, 'BRANCH_HEAD', 'OPERATION_MANAGER'];

export const greeting = (name, now = new Date()) => {
  const h = now.getHours();
  const first = (name || '').split(' ')[0];
  return `${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}${first ? `, ${first}` : ''}`;
};

/** The sales counts. Money counts are null for roles that never see order money. */
export const salesWork = (t) => [
  { kind: 'call', label: 'Calls made', value: t.calls, note: `${num(t.connected)} connected` },
  { kind: 'followup', label: 'Follow-ups done', value: t.followupsDone, note: t.followupsMissed ? `${num(t.followupsMissed)} missed` : 'None missed' },
  { kind: 'meeting', label: 'Meetings held', value: t.met, note: `of ${num(t.meetings)} booked` },
  { kind: 'visit', label: 'Field visits', value: t.visits },
  { kind: 'prospect', label: 'Prospects added', value: t.prospects },
  t.quotations != null && { kind: 'quotation', label: 'Quotations made', value: t.quotations, note: t.quoteValue != null ? inr(t.quoteValue) : null },
  t.orders != null && { kind: 'order', label: 'Orders booked', value: t.orders, note: inr(t.orderValue) },
  t.cash != null && { kind: 'payment', label: 'Money collected', value: inr(t.cash), note: `${plural(t.payments, 'payment')} recorded` },
].filter(Boolean);
