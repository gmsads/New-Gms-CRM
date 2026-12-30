/**
 * clientStatement.service — one client's ledger: every order with its services, payments and balance.
 * The ledger page, its PDF, print and Excel all read this, so their totals are always the same.
 *
 * The orders and who may open them come from the client history, the pop-up's own source.
 * Staff names, fault and settlement reasons are never put on an order here: the ledger is given to the client.
 */
const Order = require('../orders/order.model');
const Payment = require('../payments/payment.model');
const Template = require('./quotations/template.model');
const { getClientHistory } = require('./clientHistory.service');
const { settledRows, NOT_SOLD, dueOf } = require('../../services/clientRisk.service');
const { isHeld, CANCELLED } = require('../../services/orderAttention');
const { addressText, realGst } = require('../../utils/customerDetails');
const { normalizeCompanyName } = require('../../utils/normalization');
const { r2 } = require('../../services/settleRules');

const num = (v) => Number(v) || 0;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
/** The calendar day in India, 'YYYY-MM-DD'. */
const day = (d) => {
  const x = d ? new Date(d) : null;
  return x && !Number.isNaN(x.getTime()) ? new Date(x.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : '';
};

const FIELDS = 'orderNumber status orderDate createdAt deliveryDate deliveredAt orderType poNumber subtotal totalDiscount totalGST grandTotal totalPaid settledAmount settlements paymentRecords clientSnapshot clientHold.status verificationStatus designStatus '
  + 'lineItems.description lineItems.customization lineItems.quantity lineItems.unit lineItems.unitPrice lineItems.discount lineItems.gstRate lineItems.amount lineItems.designerStatus lineItems.serviceStatus '
  + 'lineItems.designerWorkflow.currentStatus lineItems.productionWorkflow.status lineItems.serviceWorkflow.status lineItems.serviceWorkflow.completedAt';

const DESIGN_DONE = ['Completed', 'Client-Design Approved'];
const PRINT_DONE = ['Completed', 'Production Completed', 'Ready For Service'];
/** Where one service of an order is, in the words the order cards use. */
const stageOf = (o, l) => {
  if (['Completed', 'Delivered'].includes(o.status) || l.serviceWorkflow?.status === 'Service Completed') return 'Completed';
  if (PRINT_DONE.includes(l.productionWorkflow?.status)) return 'Service pending';
  const design = l.designerWorkflow?.currentStatus || l.designerStatus;
  const designing = design ? !DESIGN_DONE.includes(design) : ['Pending', 'In_Progress'].includes(o.designStatus);
  return designing ? 'Design' : 'Printing';
};

function paymentsOf(o, docs) {
  const rows = (o.paymentRecords || []).map((p) => {
    const doc = docs.get(String(p.paymentId)) || {};
    const ref = text(doc.reference) || text(p.chequeNumber);
    return { id: String(p._id), number: doc.paymentNumber || '', date: day(p.receivedAt || p.createdAt), amount: r2(num(p.amount)), method: p.method || '', reference: ref, status: p.status || 'Pending' };
  });
  // Money on the order that has no payment row of its own: the ledger must still add up.
  const missing = r2(num(o.totalPaid) - rows.filter((p) => p.status === 'Verified').reduce((s, p) => s + p.amount, 0));
  if (Math.abs(missing) >= 0.01) rows.push({ id: `${o._id}-rest`, number: '', date: '', amount: missing, method: '', reference: '', status: 'Verified' });
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

function orderOf(o, docs) {
  const s = o.clientSnapshot || {};
  const cancelled = CANCELLED.includes(o.status);
  const value = r2(num(o.grandTotal));
  const received = r2(num(o.totalPaid));
  const settled = r2(num(o.settledAmount));
  const business = text(s.company) || text(s.name) || 'Client';
  return {
    id: String(o._id), number: o.orderNumber || '', date: day(o.orderDate || o.createdAt), status: o.status, type: text(o.orderType), poNumber: text(o.poNumber),
    business, businessKey: normalizeCompanyName(business) || 'client',
    counted: !NOT_SOLD.includes(o.status) && !isHeld(o), // the same orders as the client's payment record
    why: cancelled ? 'Cancelled' : isHeld(o) ? (o.clientHold?.status === 'Rejected' ? 'Client not approved' : 'Waiting for client approval') : o.status === 'Draft' ? 'Draft' : '',
    deliveryDate: day(o.deliveryDate), deliveredAt: day(o.deliveredAt),
    subtotal: r2(num(o.subtotal)), discount: r2(num(o.totalDiscount)), gst: r2(num(o.totalGST)),
    value, received, settled, due: cancelled ? 0 : r2(dueOf(o)), extra: r2(Math.max(0, received - value)),
    services: (o.lineItems || []).map((l) => ({
      name: text(l.description), note: text(l.customization), quantity: num(l.quantity), unit: text(l.unit) || 'pcs', price: num(l.unitPrice), discount: num(l.discount), gstRate: num(l.gstRate),
      amount: r2(num(l.amount) || num(l.quantity) * num(l.unitPrice) * (1 - num(l.discount) / 100) * (1 + num(l.gstRate) / 100)),
      stage: stageOf(o, l), doneOn: day(l.serviceWorkflow?.completedAt),
    })),
    payments: paymentsOf(o, docs),
    settlements: settledRows(o).map((x) => ({ date: day(x.at), amount: x.amount })),
    billTo: { name: text(s.name), company: text(s.company), phone: text(s.phone), email: text(s.email), gst: realGst(s.gstin), address: addressText(s.billingAddress || {}) || text(s.address) },
  };
}

/** Only what the company saved itself: a client must never get a made-up phone or bank number. */
const COMPANY = 'companyName logoUrl address gstNumber gstin contactEmail contactPhone email mobile website tagline state bankDetails bankAccounts qrCode authorizedSignatureUrl';

async function getClientStatement(phone, user) {
  const h = await getClientHistory(phone, user);
  if (h.status !== 200) return h;
  const { profile, record, orders: mine } = h.data;
  const ids = mine.map((o) => o._id);
  const [orders, docs, company] = await Promise.all([
    Order.find({ _id: { $in: ids } }).select(FIELDS).lean(),
    Payment.find({ order: { $in: ids }, isDeleted: { $ne: true } }).select('paymentNumber reference').lean(),
    Template.findOne({ isDefault: true }).select(COMPANY).lean(),
  ]);
  const byId = new Map(docs.map((p) => [String(p._id), p]));
  const people = new Map(mine.map((o) => [String(o._id), o.people]));
  const rows = orders.map((o) => orderOf(o, byId)).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'en', { numeric: true }));
  const businesses = [...rows.reduce((m, o) => {
    const b = m.get(o.businessKey) || { key: o.businessKey, name: o.business, orders: 0 };
    return m.set(o.businessKey, { ...b, name: o.business, orders: b.orders + 1 }); // the newest spelling
  }, new Map()).values()];
  return { status: 200, data: { profile, record, businesses, company: company || {}, orders: rows, people: Object.fromEntries(people), today: day(new Date()) } };
}

module.exports = { getClientStatement };
