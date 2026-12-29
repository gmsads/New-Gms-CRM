// Where an order is in its journey, for the order cards.
const DESIGN_DONE = ['Completed', 'Client-Design Approved'];
const PRODUCTION_DONE = ['Completed', 'Production Completed', 'Ready For Service'];

export function getOrderProgress(order) {
  const items = order.lineItems || [];
  const total = Number(order.grandTotal ?? order.amount ?? 0) || 0;
  const paid = Number(order.totalPaid || 0);
  const due = Math.max(0, total - paid);
  const extra = order.status !== 'Cancelled' && paid - total > 1 ? Math.round(paid - total) : 0;
  const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;

  const designPending = items.some((it) => {
    const st = it.designerWorkflow?.currentStatus || it.designerStatus;
    if (!st) return order.designStatus === 'Need Design';
    return !DESIGN_DONE.includes(st);
  });
  const productionPending = items.length > 0 && items.some((it) => !PRODUCTION_DONE.includes(it.productionWorkflow?.status));
  const servicePending = items.length > 0 && items.some((it) => (it.serviceWorkflow?.status || it.serviceStatus) !== 'Service Completed');

  const verified = order.verificationStatus === 'Verified' || order.verificationStatus === undefined;
  const designDone = verified && !designPending;
  const productionDone = designDone && (items.length ? !productionPending : order.status === 'Completed');
  const serviceDone = productionDone && (items.length ? !servicePending : order.status === 'Completed');
  const paidDone = order.paymentStatus === 'Paid' || (total > 0 && due <= 0);

  const raw = [
    { key: 'verify', label: 'Verified', done: verified },
    { key: 'design', label: 'Design', done: designDone },
    { key: 'prod', label: 'Printing', done: productionDone },
    { key: 'service', label: 'Fitting', done: serviceDone },
    { key: 'paid', label: 'Paid', done: paidDone },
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
  if (order.verificationStatus === 'Pending') alerts.push('Order waiting for manager verification');

  const completed = steps.every((s) => s.done);
  let stageLabel;
  let tone = 'work';
  if (order.status === 'Cancelled') { stageLabel = 'Cancelled'; tone = 'warn'; }
  else if (completed) { stageLabel = 'Completed'; tone = 'done'; }
  else if (!verified) { stageLabel = 'Awaiting approval'; tone = 'warn'; }
  else if (!designDone) stageLabel = 'In design';
  else if (!productionDone) stageLabel = 'In printing';
  else if (!serviceDone) stageLabel = 'Fitting due';
  else { stageLabel = 'Payment due'; tone = 'warn'; }

  return { steps, total, paid, due, extra, paidPct, alerts, completed, stageLabel, tone, attention: alerts.length > 0 || tone === 'warn' };
}
