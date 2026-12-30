/**
 * A client's payment record, like a credit score: what they ordered, paid, still owe and what was given up.
 * A new order from a client with old dues or an earlier settlement is held until someone approves it.
 *   stop  money not received after the delivery date or after the work ended, or an earlier settlement
 *   warn  a running order with a balance (still inside its delivery date), or only the business name matches
 * The same client is known by mobile number or GST number. A business name alone never stops an order.
 */
const Order = require('../domains/orders/order.model');
const { realGst } = require('../utils/customerDetails');
const escapeRegex = require('../utils/escapeRegex');
const { CANCELLED, NOT_HELD, isHeld } = require('./orderAttention');
const { r2, inr } = require('./settleRules');

const LIVE = { isDeleted: { $ne: true } };
const NOT_SOLD = ['Draft', ...CANCELLED];
const FINISHED = ['Completed', 'Delivered'];
const MADE_UP = ['9876543210', '1234567890', '0123456789'];
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/** Last 10 digits, or '' for a number that is missing or clearly made up (many clients could share it). */
const phoneKey = (v) => {
  const d = text(v).replace(/\D/g, '').slice(-10);
  return d.length === 10 && new Set(d).size > 2 && !MADE_UP.includes(d) ? d : '';
};
const gstKey = (v) => { const g = realGst(text(v)).replace(/\s/g, ''); return /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(g) ? g : ''; };
const nameKey = (v) => text(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const uniq = (list) => [...new Set(list.filter(Boolean))];

/** Everything that identifies the client on this order, with the numbers checked when it was held. */
const keysOf = (snap = {}, prospect = null, hold = null) => ({
  phones: uniq([snap.phone, snap.alternateMobile, prospect?.phone, prospect?.alternateMobile, ...(hold?.phones || [])].map(phoneKey)),
  gsts: uniq([snap.gstin, prospect?.gstNumber, ...(hold?.gsts || [])].map(gstKey)),
  name: text(snap.company),
});

const FIELDS = 'orderNumber status createdAt deliveryDate lineItems.deliveryDate grandTotal totalPaid balanceDue settledAmount settlements clientSnapshot.name clientSnapshot.company clientHold.status';
const find = (or, exclude) => Order.find({ ...LIVE, ...NOT_HELD, status: { $nin: NOT_SOLD }, $or: or, ...(exclude ? { _id: { $ne: exclude } } : {}) }).select(FIELDS).sort({ createdAt: -1 }).lean();

const dueOf = (o) => Math.max(0, r2((o.grandTotal || 0) - (o.totalPaid || 0) - (o.settledAmount || 0)));
/** The delivery day has ended in India, or the work is finished: the money should be here by now. */
const isOverdue = (o, now = Date.now()) => {
  if (dueOf(o) < 1) return false;
  if (FINISHED.includes(o.status)) return true;
  const days = [o.deliveryDate, ...(o.lineItems || []).map((l) => l.deliveryDate)].filter(Boolean).map((d) => new Date(d).getTime());
  return days.length > 0 && Math.max(...days) + 18.5 * 3600e3 < now;
};

/** Money given up on one order, split by whose fault it was. Smaller than typed when the client paid part later. */
const settledRows = (o) => {
  const live = (o.settlements || []).filter((s) => !s.undoneAt);
  const typed = live.reduce((s, x) => s + x.amount, 0);
  if (!(o.settledAmount > 0) || !typed) return [];
  return live.map((s) => ({ order: o._id, orderNumber: o.orderNumber, amount: r2(s.amount * (o.settledAmount / typed)), fault: s.fault || '', reason: s.reason, by: s.byName || '', at: s.at }));
};

/** The record made from a client's own orders. */
function recordOf(orders, now = Date.now()) {
  const sold = orders.filter((o) => !NOT_SOLD.includes(o.status) && !isHeld(o));
  const add = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));
  const rows = sold.flatMap(settledRows).sort((a, b) => new Date(b.at) - new Date(a.at));
  const owing = sold.filter((o) => dueOf(o) >= 1).map((o) => ({ order: o._id, orderNumber: o.orderNumber, due: dueOf(o), overdue: isOverdue(o, now), finished: FINISHED.includes(o.status), deliveryDate: o.deliveryDate || null }));
  const fault = (f) => add(rows.filter((s) => s.fault === f), (s) => s.amount);
  const r = {
    orders: sold.length, ordered: add(sold, (o) => o.grandTotal || 0), received: add(sold, (o) => o.totalPaid || 0),
    pending: add(owing, (o) => o.due), overdue: add(owing.filter((o) => o.overdue), (o) => o.due),
    settled: add(rows, (s) => s.amount), ours: fault('OURS'), client: fault('CLIENT'), both: fault('BOTH'), unknown: fault(''),
    settlements: rows, owing,
  };
  r.level = r.overdue > 0 || r.settled > 0 ? 'stop' : r.pending > 0 ? 'warn' : 'clear';
  return r;
}

async function lookUp(keys, exclude) {
  const or = [];
  for (const p of keys.phones) {
    const re = new RegExp(`${p.split('').join('\\D*')}\\D*$`); // saved with spaces or +91 as well
    or.push({ 'clientSnapshot.phone': re }, { 'clientSnapshot.alternateMobile': re });
  }
  for (const g of keys.gsts) or.push({ 'clientSnapshot.gstin': new RegExp(`^\\s*${g}\\s*$`, 'i') });
  return recordOf(or.length ? await find(or, exclude) : []);
}

/** Another client with the same business name who owes or was settled. Only ever a warning. */
async function sameName(name, exclude) {
  if (nameKey(name).length < 4) return false;
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(escapeRegex).join('[^\\p{L}\\p{N}]*');
  const rows = await find([{ 'clientSnapshot.company': new RegExp(`^[^\\p{L}\\p{N}]*${words}[^\\p{L}\\p{N}]*$`, 'iu') }], exclude);
  return recordOf(rows).level === 'stop';
}

/** For the order form. Amounts only: whose order it was and why stays with the people who approve. */
async function check(snap, { exclude, prospect } = {}) {
  const keys = keysOf(snap, prospect);
  const r = await lookUp(keys, exclude);
  const named = r.level === 'stop' ? false : await sameName(keys.name, exclude);
  return { level: r.level === 'clear' && named ? 'warn' : r.level, pending: r.pending, overdue: r.overdue, settled: r.settled, ours: r.ours, client: r.client, both: r.both, sameName: named };
}

/** Puts the order on hold when the client's record says so. Does not save. True when the order is held. */
async function holdIfNeeded(order, user, { prospect = null } = {}) {
  const keys = keysOf(order.clientSnapshot || {}, prospect, order.clientHold);
  const r = await lookUp(keys, order._id);
  if (r.level !== 'stop') { order.clientHold = undefined; return false; }
  order.clientHold = { status: 'Waiting', amount: r2(r.overdue + r.settled), overdue: r.overdue, settled: r.settled, ours: r.ours, orderValue: order.grandTotal || 0, phones: keys.phones, gsts: keys.gsts, askedBy: user._id, askedByName: user.name, askedAt: new Date() };
  return true;
}

const why = (h) => [h.overdue > 0 ? `${inr(h.overdue)} not paid on older orders` : '', h.settled > 0 ? `${inr(h.settled)} settled before${h.ours >= h.settled ? ' (our fault)' : h.ours > 0 ? ` (${inr(h.ours)} our fault)` : ''}` : ''].filter(Boolean).join(', ');

module.exports = { NOT_SOLD, settledRows, check, lookUp, keysOf, recordOf, holdIfNeeded, isOverdue, dueOf, phoneKey, why };
