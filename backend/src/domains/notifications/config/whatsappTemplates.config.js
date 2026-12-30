/**
 * whatsappTemplates.config.js
 * One entry per domain event that can send an automatic WhatsApp message.
 *
 * Every templateName here must be created and APPROVED in Meta WhatsApp Manager
 * with exactly the body text and number of {{n}} variables shown in `body`
 * (see docs/whatsapp-templates.md). Language: en_US unless changed below.
 *
 * vars(p)  -> ordered values for {{1}}, {{2}}, ...
 * sample() -> a made-up payload, used for the test message and the examples Meta asks for
 * key(p)   -> business id used for duplicate protection (same event + same key + same phone = sent once)
 */

const { trackUrl } = require('../../../services/trackingLink.service');

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (v, fallback = 'To be confirmed') => {
  if (!v) return fallback;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
};
const customerName = (p) =>
  p?.clientSnapshot?.name || p?.client?.name || p?.prospect?.name || p?.order?.clientSnapshot?.name || p?.contactPerson || p?.name || 'Customer';
const vendorName = (p) => p?.vendor?.contactPerson || p?.vendor?.name || 'there';
const orderNo = (p) => p?.orderNumber || p?.order?.orderNumber || p?.orderId || (p?._id ? String(p._id).slice(-6) : 'N/A');
const idOf = (p) => String(p?._id || p?.id || p?.orderId || p?.orderNumber || '');
const itemsSummary = (items, max = 3) => {
  if (!Array.isArray(items) || !items.length) return 'Your requirement';
  const names = items.map((li) => li.description || li.productName || 'Item').slice(0, max);
  return names.join(', ') + (items.length > max ? ` (+${items.length - max} more)` : '');
};
const paymentTotals = (p) => {
  const order = p.order || {};
  let paid = 0;
  if (Array.isArray(order.paymentRecords)) {
    paid = order.paymentRecords.filter((r) => r.status === 'Verified').reduce((s, r) => s + (Number(r.amount) || 0), 0);
  } else if (order.totalPaid) paid = Number(order.totalPaid);
  else paid = Number(p.amount) || 0;
  const balance = Math.max(0, (Number(order.grandTotal) || 0) - paid - (Number(order.settledAmount) || 0));
  return { order, paid, balance };
};

const TEMPLATES = {
  ORDER_CREATED: {
    templateName: 'order_confirmed_tracking',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, your order #{{2}} is confirmed.\nItems: {{3}}\nOrder total: {{4}}\nExpected delivery: {{5}}\nSee how your order is going: {{6}}\nThank you for choosing us.',
    sample: () => ({ _id: '0'.repeat(24), clientSnapshot: { name: 'Ravi' }, orderNumber: 'GMS1001', lineItems: [{ description: 'Flex banner' }], grandTotal: 12500, deliveryDate: Date.now() + 5 * 864e5 }),
    vars: (p) => [customerName(p), orderNo(p), itemsSummary(p.lineItems), inr(p.grandTotal), p.deliveryDate ? fmtDate(p.deliveryDate) : (p.deliveryTimeline || 'Standard timeline'), trackUrl(p._id)],
    key: (p) => idOf(p),
    title: (p) => `Order Confirmed: #${orderNo(p)}`,
  },
  ORDER_DELAYED: {
    templateName: 'order_delayed_new_date',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, your order #{{2}} is taking longer than planned.\nNew expected date: {{3}}\nSee how your order is going: {{4}}\nWe are sorry for the wait.',
    sample: () => ({ _id: '0'.repeat(24), clientSnapshot: { name: 'Ravi' }, orderNumber: 'GMS1001', newDate: Date.now() + 7 * 864e5 }),
    vars: (p) => [customerName(p), orderNo(p), fmtDate(p.newDate), trackUrl(p._id)],
    key: (p) => String(p.decisionId || ''),
    title: (p) => `Order Delayed: #${orderNo(p)}`,
  },
  VENDOR_ASSIGNED: {
    templateName: 'vendor_work_assigned',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, there is new work for you.\nWork: {{2}}\nDate: {{3}}\nPlace: {{4}}\nPlease call us if you cannot do it.',
    sample: () => ({ _id: 'sample', vendor: { name: 'Sri Sai Printers' }, work: 'Flex printing', date: Date.now() + 864e5, place: 'Auto Nagar, Hyderabad' }),
    vars: (p) => [vendorName(p), p.work || 'New job', fmtDate(p.date), p.place || 'We will share the address'],
    key: (p) => `${idOf(p)}:${p.changedAt || ''}`,
    title: (p) => `Work Given: ${p.vendor?.name || 'Vendor'}`,
  },
  VENDOR_PAID: {
    templateName: 'vendor_payment_sent',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, we have paid you {{2}} on {{3}}.\nFor: {{4}}\nPayment type: {{5}}\nPlease call us if anything does not match.',
    sample: () => ({ _id: 'sample', vendor: { name: 'Sri Sai Printers' }, amount: 8000, date: Date.now(), work: 'Flex printing', paymentType: 'Partial' }),
    vars: (p) => [vendorName(p), inr(p.amount), fmtDate(p.date), p.work || 'Your work with us', p.paymentType || 'Payment'],
    key: (p) => idOf(p),
    title: (p) => `Vendor Paid: ${p.vendor?.name || 'Vendor'}`,
  },
  ORDER_APPROVED: {
    templateName: 'order_approved',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, your order #{{2}} has been approved and is moving to the next stage. We will keep you updated.',
    vars: (p) => [customerName(p), orderNo(p)],
    key: (p) => idOf(p),
    title: (p) => `Order Approved: #${orderNo(p)}`,
  },
  PAYMENT_RECEIVED: {
    templateName: 'order_payment_received',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, we have received your payment of {{2}} for order #{{3}} ({{4}}).\nOrder total: {{5}}\nPaid so far: {{6}}\nBalance: {{7}}\nThank you.',
    sample: () => ({ _id: 'sample', amount: 5000, order: { clientSnapshot: { name: 'Ravi' }, orderNumber: 'GMS1001', lineItems: [{ description: 'Flex banner' }], grandTotal: 12500, totalPaid: 5000 } }),
    vars: (p) => { const t = paymentTotals(p); return [customerName(p), inr(p.amount), orderNo(p), itemsSummary(t.order.lineItems, 2), inr(t.order.grandTotal), inr(t.paid), inr(t.balance)]; },
    key: (p) => idOf(p),
    title: (p) => `Payment Received: ${inr(p.amount)}`,
  },
  DELIVERY_DATE_UPDATED: {
    templateName: 'order_delivery_date_updated',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, the delivery date for your order #{{2}} has changed from {{3}} to {{4}}.\nNote: {{5}}',
    vars: (p) => [customerName(p), orderNo(p), fmtDate(p.oldDeliveryDate || p.oldTimeline, 'Standard timeline'), fmtDate(p.newDeliveryDate || p.newTimeline || p.deliveryDate, 'Standard timeline'), p.reason || p.notes || 'Revised as per production schedule.'],
    key: (p) => `${idOf(p)}:${fmtDate(p.newDeliveryDate || p.newTimeline || p.deliveryDate, '')}`,
    title: (p) => `Delivery Date Updated: #${orderNo(p)}`,
  },
  DESIGN_APPROVED: {
    templateName: 'design_approved',
    category: 'UTILITY', priority: 'MEDIUM',
    body: 'Hello {{1}}, the design for your order #{{2}} is approved. Production will start shortly.',
    vars: (p) => [customerName(p), orderNo(p)],
    key: (p) => idOf(p),
    title: (p) => `Design Approved: #${orderNo(p)}`,
  },
  PRODUCTION_STARTED: {
    templateName: 'production_started',
    category: 'UTILITY', priority: 'MEDIUM',
    body: 'Hello {{1}}, production has started for your order #{{2}}. Expected delivery: {{3}}.',
    vars: (p) => [customerName(p), orderNo(p), fmtDate(p.deliveryDate || p.order?.deliveryDate)],
    key: (p) => idOf(p),
    title: (p) => `Production Started: #${orderNo(p)}`,
  },
  PRODUCTION_COMPLETED: {
    templateName: 'production_completed',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, production for your order #{{2}} is complete. Our team will contact you about delivery / installation.',
    vars: (p) => [customerName(p), orderNo(p)],
    key: (p) => idOf(p),
    title: (p) => `Production Completed: #${orderNo(p)}`,
  },
  SERVICE_STARTED: {
    templateName: 'service_started',
    category: 'UTILITY', priority: 'MEDIUM',
    body: 'Hello {{1}}, our team has started work on your order #{{2}}. We will update you once it is done.',
    vars: (p) => [customerName(p), orderNo(p)],
    key: (p) => idOf(p),
    title: (p) => `Service Started: #${orderNo(p)}`,
  },
  SERVICE_COMPLETED: {
    templateName: 'service_completed',
    category: 'UTILITY', priority: 'HIGH',
    body: 'Hello {{1}}, the work on your order #{{2}} is complete. Thank you for choosing us. Please reply here if you need anything.',
    vars: (p) => [customerName(p), orderNo(p)],
    key: (p) => idOf(p),
    title: (p) => `Service Completed: #${orderNo(p)}`,
  },
  LEAD_CREATED: {
    templateName: 'lead_welcome',
    category: 'MARKETING', priority: 'LOW',
    body: 'Hello {{1}}, thank you for your enquiry about {{2}}. Our team will contact you shortly.',
    vars: (p) => [customerName(p), p.requirement?.service || p.requirement || p.service || 'our services'],
    key: (p) => idOf(p),
    title: (p) => `Lead Welcome: ${customerName(p)}`,
  },
  LEAD_ASSIGNED: {
    templateName: 'lead_assigned',
    category: 'UTILITY', priority: 'MEDIUM',
    body: 'Hello {{1}}, {{2}} from our team will be your point of contact and will reach out to you soon.',
    vars: (p) => [customerName(p), p.assignedToName || p.assignedTo?.name || 'an executive'],
    key: (p) => `${idOf(p)}:${String(p.assignedTo?._id || p.assignedTo || '')}`,
    title: (p) => `Lead Assigned: ${customerName(p)}`,
  },
  LEAD_IMPORTED: {
    templateName: 'lead_welcome',
    category: 'MARKETING', priority: 'LOW',
    body: 'Hello {{1}}, thank you for your enquiry about {{2}}. Our team will contact you shortly.',
    vars: (p) => [customerName(p), p.requirement?.service || p.requirement || p.service || 'our services'],
    key: (p) => idOf(p),
    title: (p) => `Lead Welcome: ${customerName(p)}`,
  },
  CUSTOMER_CREATED: {
    templateName: 'customer_welcome',
    category: 'UTILITY', priority: 'MEDIUM',
    body: 'Hello {{1}}, welcome! Your customer account has been created. We look forward to working with you.',
    vars: (p) => [customerName(p)],
    key: (p) => idOf(p),
    title: (p) => `Welcome: ${customerName(p)}`,
  },
};
// PAYMENT_VERIFIED uses the same approved template as PAYMENT_RECEIVED.
TEMPLATES.PAYMENT_VERIFIED = { ...TEMPLATES.PAYMENT_RECEIVED };

module.exports = { TEMPLATES, inr, fmtDate };
