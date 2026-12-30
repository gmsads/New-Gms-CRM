import { isHeld } from '../../../utils/settle';

// Where an order is in its journey, for the order cards.
const DESIGN_DONE = ['Completed', 'Client-Design Approved'];
const PRODUCTION_DONE = ['Completed', 'Production Completed', 'Ready For Service'];

export function getOrderProgress(order) {
  const items = order.lineItems || [];
  const total = Number(order.grandTotal ?? order.amount ?? 0) || 0;
  const paid = Number(order.totalPaid || 0);
  const settled = Math.min(Number(order.settledAmount || 0), Math.max(0, total - paid)); // given up, not received
  const due = Math.max(0, Math.round((total - paid - settled) * 100) / 100);
  const extra = order.status !== 'Cancelled' && paid - total > 1 ? Math.round(paid - total) : 0;
  const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;

  const closed = order.status === 'Completed'; // the whole order was closed, whatever its items say
  const designOf = (it) => it.designerWorkflow?.currentStatus || it.designerStatus;
  const designPending = !closed && items.some((it) => {
    const st = designOf(it);
    if (!st) return ['Need Design', 'Pending', 'In_Progress'].includes(order.designStatus);
    return !DESIGN_DONE.includes(st);
  });
  const productionPending = !closed && items.length > 0 && items.some((it) => !PRODUCTION_DONE.includes(it.productionWorkflow?.status));
  const servicePending = !closed && items.length > 0 && items.some((it) => (it.serviceWorkflow?.status || it.serviceStatus) !== 'Service Completed');

  const verified = order.verificationStatus === 'Verified' || order.verificationStatus === undefined;
  const designDone = verified && !designPending;
  const productionDone = designDone && (items.length ? !productionPending : order.status === 'Completed');
  const serviceDone = productionDone && (items.length ? !servicePending : order.status === 'Completed');
  const paidDone = ['Paid', 'Settled'].includes(order.paymentStatus) || (total > 0 && due < 1);

  const raw = [
    { key: 'verify', label: 'Verified', done: verified },
    { key: 'design', label: 'Design', done: designDone },
    { key: 'prod', label: 'Printing', done: productionDone },
    { key: 'service', label: 'Fitting', done: serviceDone },
    { key: 'paid', label: settled > 0 && due < 1 ? 'Settled' : 'Paid', done: paidDone },
  ];
  const currentIdx = raw.findIndex((s) => !s.done);
  const steps = raw.map((s, i) => ({
    ...s,
    first: i === 0,
    last: i === raw.length - 1,
    state: s.done ? 'done' : i === currentIdx ? 'current' : 'todo',
  }));

  const alerts = [];
  if ((order.paymentRecords || []).some((r) => r.status === 'Pending')) alerts.push('Payment waiting for accounts to verify');
  if (extra) alerts.push(`₹${extra.toLocaleString('en-IN')} received above the order value`);
  const held = isHeld(order) && order.status !== 'Cancelled';
  if (held) alerts.push(order.clientHold.status === 'Waiting' ? 'Client has old dues or an earlier settlement. Work starts after approval' : `Client not approved${order.clientHold.note ? `: ${order.clientHold.note}` : ''}`);
  if ((order.settleRequests || []).some((q) => q.status === 'Waiting')) alerts.push('Settlement waiting for CEO or MD approval');
  if (!held && order.verificationStatus === 'Pending') alerts.push('Order waiting for manager verification');

  // "Pending" until someone starts, then "In ..."
  const designStarted = items.some((it) => !['Assigned', undefined, null, ''].includes(designOf(it)) && !DESIGN_DONE.includes(designOf(it)));
  const printStarted = items.some((it) => { const st = it.productionWorkflow?.status; return st && !['Pending Production', 'Scheduled'].includes(st) && !PRODUCTION_DONE.includes(st); });

  const completed = steps.every((s) => s.done);
  let stageLabel;
  let tone = 'work';
  if (order.status === 'Cancelled') { stageLabel = 'Cancelled'; tone = 'warn'; }
  else if (held) { stageLabel = order.clientHold.status === 'Waiting' ? 'Client approval' : 'Not approved'; tone = 'due'; }
  else if (completed && settled > 0) { stageLabel = 'Settled'; tone = 'settled'; }
  else if (completed) { stageLabel = 'Completed'; tone = 'done'; }
  else if (!verified) { stageLabel = 'Awaiting approval'; tone = 'warn'; }
  else if (!designDone) stageLabel = designStarted ? 'In design' : 'Design pending';
  else if (!productionDone) stageLabel = printStarted ? 'In printing' : 'Printing pending';
  else if (!serviceDone) stageLabel = 'Service pending';
  else { stageLabel = 'Payment due'; tone = 'due'; }

  return { steps, total, paid, due, settled, extra, paidPct, alerts, completed, held, stageLabel, tone, attention: alerts.length > 0 || tone === 'warn' };
}
