/**
 * clientMessages.service.js
 * The one place that announces order, payment and vendor news to the WhatsApp pipeline.
 * Nothing here may stop the work it reports on, so every function swallows its own errors.
 */
const eventBus = require('../core/events/eventBus.service');
const events = require('../core/events/domainEvents');
const Vendor = require('../domains/vendors/vendor.model');

const publish = async (name, payload) => {
  try { await eventBus.publish(name, payload); } catch (err) { console.error(`[Messages] ${name}:`, err.message); }
};
const plain = (doc) => (doc?.toObject ? doc.toObject() : doc);
const time = (d) => (d ? new Date(d).getTime() : null);
const startOfTodayIST = () => { const s = 5.5 * 3600e3; return Math.floor((Date.now() + s) / 864e5) * 864e5 - s; };

/** Call after an order is saved. Only a confirmed order is announced, and only once. */
async function orderConfirmed(order) {
  if (order?.status !== 'Confirmed') return;
  await publish(events.ORDER_CREATED, plain(order));
}

/** job: { id, vendorId, work, date, place }. was: { vendorId, date } before the change. */
async function vendorAssigned(job, was = {}) {
  try {
    if (!job.vendorId) return;
    const same = String(was.vendorId || '') === String(job.vendorId) && time(was.date) === time(job.date);
    if (same) return;
    if (job.date && time(job.date) < startOfTodayIST()) return; // old work being written into the ledger
    const vendor = await Vendor.findById(job.vendorId).select('name contactPerson contactNumber').lean();
    if (vendor) await publish(events.VENDOR_ASSIGNED, { _id: job.id, vendor, work: job.work, date: job.date, place: job.place, changedAt: Date.now() });
  } catch (err) { console.error('[Messages] VENDOR_ASSIGNED:', err.message); }
}

async function vendorPaid(payment, work) {
  try {
    const vendor = await Vendor.findById(payment.vendor).select('name contactPerson contactNumber').lean();
    if (vendor) await publish(events.VENDOR_PAID, { _id: payment._id, vendor, amount: payment.amount, date: payment.paidDate || new Date(), paymentType: payment.paymentType, work });
  } catch (err) { console.error('[Messages] VENDOR_PAID:', err.message); }
}

module.exports = { orderConfirmed, vendorAssigned, vendorPaid };
