/**
 * crmEvents.js
 * What can be sent to other services when something happens in the CRM.
 * Only the fields named here ever leave: never the whole order or lead.
 */
const { cleanPhone, str } = require('./leadSources');

const FIELDS = {
  event: 'What happened', time: 'Date and time',
  name: 'Name', phone: 'Phone (10 digits)', phone_91: 'Phone with +91', email: 'Email', company: 'Company', city: 'City',
  source: 'Lead source', requirement: 'Requirement', lead_number: 'Lead number', lead_id: 'Lead ID',
  order_number: 'Order number', items: 'Items', total: 'Order total', paid: 'Paid so far', balance: 'Balance', delivery_date: 'Delivery date', tracking_link: 'Tracking link',
  amount: 'Amount', method: 'Paid by', payment_number: 'Payment number',
  vendor: 'Vendor name', vendor_phone: 'Vendor phone', work: 'Work', work_date: 'Work date', place: 'Place',
};

const COMMON = ['event', 'time'];
const ORDER = ['name', 'phone', 'phone_91', 'company', 'order_number', 'items', 'total', 'paid', 'balance', 'delivery_date', 'tracking_link'];
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const withCode = (p) => (/^\d{10}$/.test(p) ? `+91${p}` : p);
const person = (phone) => { const p = cleanPhone(phone); return { phone: p, phone_91: withCode(p) }; };

function readLead(l) {
  return {
    name: str(l.contactPerson, 120), ...person(l.phone), email: str(l.email), company: str(l.companyName), city: str(l.city),
    source: str(l.source), requirement: str(l.requirement?.type) || str(l.businessCategory), lead_number: str(l.leadNumber), lead_id: String(l._id),
  };
}
function readOrder(o = {}) {
  let link = '';
  try { link = o._id ? require('../../services/trackingLink.service').trackUrl(o._id) : ''; } catch { /* no public address set */ }
  const c = o.clientSnapshot || {};
  return {
    name: str(c.name, 120), ...person(c.phone), company: str(c.company), order_number: str(o.orderNumber),
    items: (o.lineItems || []).map((i) => str(i.description, 80)).filter(Boolean).slice(0, 10).join(', '),
    total: Number(o.grandTotal) || 0, paid: Number(o.totalPaid) || 0, balance: Number(o.balanceDue) || 0, delivery_date: day(o.newDate || o.deliveryDate), tracking_link: link || '',
  };
}
const readVendor = (p) => ({ vendor: str(p.vendor?.name), vendor_phone: cleanPhone(p.vendor?.contactNumber), work: str(p.work) });

const EVENTS = {
  LEAD_ADDED: { title: 'New lead', fields: ['name', 'phone', 'phone_91', 'email', 'company', 'city', 'source', 'requirement', 'lead_number', 'lead_id'], read: readLead, key: (p) => p._id },
  ORDER_CREATED: { title: 'Order confirmed', fields: ORDER, read: readOrder, key: (p) => p._id },
  PAYMENT_VERIFIED: { title: 'Payment confirmed', fields: ['amount', 'method', 'payment_number', ...ORDER], read: (p) => ({ ...readOrder(p.order), amount: Number(p.amount) || 0, method: str(p.method), payment_number: str(p.paymentNumber) }), key: (p) => p._id },
  ORDER_DELAYED: { title: 'Order delayed', fields: ORDER, read: readOrder, key: (p) => p.decisionId || `${p._id}-${p.newDate}` },
  VENDOR_ASSIGNED: { title: 'Vendor given work', fields: ['vendor', 'vendor_phone', 'work', 'work_date', 'place'], read: (p) => ({ ...readVendor(p), work_date: day(p.date), place: str(p.place) }), key: (p) => `${p._id}-${p.changedAt}` },
  VENDOR_PAID: { title: 'Vendor paid', fields: ['vendor', 'vendor_phone', 'work', 'amount', 'work_date'], read: (p) => ({ ...readVendor(p), amount: Number(p.amount) || 0, work_date: day(p.date) }), key: (p) => p._id },
};

const read = (event, payload) => ({
  event: EVENTS[event].title,
  time: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }),
  ...EVENTS[event].read(payload),
});

const SAMPLE = {
  name: 'Test Client', email: 'test@example.com', company: 'Test Company', city: 'Hyderabad', source: 'Website', requirement: 'Flex banner', lead_number: 'LD-TEST', lead_id: 'test',
  order_number: 'ORD-TEST', items: 'Flex banner, Standee', total: 10000, paid: 5000, balance: 5000, delivery_date: '1 Jan 2027', tracking_link: 'https://example.com/track/test',
  amount: 5000, method: 'UPI', payment_number: 'PAY-TEST', vendor: 'Test Vendor', work: 'Printing', work_date: '1 Jan 2027', place: 'Hyderabad',
};
// The phone number is the admin's own: a calling service really rings the number in a test.
const sample = (event, phone = '') => {
  const all = { ...SAMPLE, phone, phone_91: withCode(phone), vendor_phone: phone };
  return { ...read(event, {}), ...Object.fromEntries(EVENTS[event].fields.map((f) => [f, all[f]])) };
};

const catalogue = () => ({
  events: Object.entries(EVENTS).map(([id, e]) => ({ id, title: e.title, fields: [...COMMON, ...e.fields] })),
  fields: FIELDS,
});

/** Puts CRM values into "Hello {{name}}". A lone {{total}} stays a number. */
function fill(text, data) {
  const one = /^\{\{\s*(\w+)\s*\}\}$/.exec(text);
  if (one) return Object.hasOwn(data, one[1]) ? data[one[1]] : '';
  return String(text).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (Object.hasOwn(data, k) ? data[k] : ''));
}

module.exports = { EVENTS, FIELDS, catalogue, read, sample, fill, withCode };
