// One rule for whose turn a job (one order line) is: design, then printing, then service.
// Production and service managers see every confirmed job from the start, but it stays locked
// for them until the step before is finished.
const DESIGN_DONE = ['Completed', 'Client-Design Approved'];
const PRINT_WAITING = ['Pending Production', 'Scheduled'];
const PRINT_DONE = ['Completed', 'Production Completed', 'Ready For Service'];
// Orders with no work left. Their lines are never "coming up".
const CLOSED = ['Draft', 'Pending_Approval', 'Cancelled', 'Completed', 'Delivered'];

/** Finished and nothing left to pay (paid, or settled for less): never shown as late. Under a rupee owed is only rounding. */
const settled = (order) => order.status === 'Completed' && (order.grandTotal || 0) - (order.totalPaid || 0) - (order.settledAmount || 0) < 1;

const idOf = (v) => (v ? String(v._id || v) : null);

/** Service may work on it: printing passed its check, or service has already begun. */
const serviceOpen = (item) => {
  const pw = item.productionWorkflow || {};
  const sw = item.serviceWorkflow || {};
  if (sw.status && sw.status !== 'Pending Service') return true;
  return PRINT_DONE.includes(pw.status) || ['Ready For Service', 'Handed Over'].includes(pw.handoverStatus);
};

/** Production may work on it: the design is finished, or the order needs no design. */
const productionOpen = (order, item) => {
  const status = item.productionWorkflow?.status || 'Pending Production';
  if (!PRINT_WAITING.includes(status)) return true;
  const design = item.designerWorkflow?.currentStatus;
  if (DESIGN_DONE.includes(design)) return true;
  if (['Completed', 'Not_Required'].includes(order.designStatus) && !design) return true;
  // No design needed: such an order goes straight to production once it is verified.
  return order.designStatus === 'Not_Required' && !order.designRequired && ['In_Production', 'Ready_To_Deliver'].includes(order.status);
};

/** Where a locked job is now, and with whom. Null when nothing is in the way. */
function lockOf(order, item, desk) {
  if (desk === 'production' ? productionOpen(order, item) : serviceOpen(item)) return null;
  if (!productionOpen(order, item)) {
    const dw = item.designerWorkflow || {};
    const designer = (dw.assignedDesigners || []).map((d) => d.userId).find((u) => u?.name) || (order.designAssignedTo?.name ? order.designAssignedTo : null);
    return { at: 'design', person: designer?.name || '', status: dw.currentStatus || 'Assigned' };
  }
  const pw = item.productionWorkflow || {};
  return { at: 'printing', person: pw.productionExecutiveId?.name || '', status: pw.status || 'Pending Production' };
}
const LOCKED_TEXT = {
  design: 'This job is still in design. It opens when the design is finished.',
  printing: 'This job is still in printing. It opens when printing is finished and checked.',
};

const LOCK_POPULATE = [
  ['designAssignedTo', 'name'],
  ['lineItems.designerWorkflow.assignedDesigners.userId', 'name'],
];

module.exports = { DESIGN_DONE, CLOSED, settled, idOf, serviceOpen, productionOpen, lockOf, LOCKED_TEXT, LOCK_POPULATE };
