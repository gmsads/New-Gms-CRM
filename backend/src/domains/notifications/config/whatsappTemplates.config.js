/**
 * whatsappTemplates.config.js
 * One entry per domain event that can send an automatic WhatsApp message.
 *
 * Every templateName here must be created and APPROVED in Meta WhatsApp Manager
 * with exactly the body text and number of {{n}} variables shown in `body`
 * (see docs/whatsapp-templates.md). Language: en_US unless changed below.
 *
 * vars(p)  -> ordered values for {{1}}, {{2}}, ...
 * key(p)   -> business id used for duplicate protection (same event + same key + same phone = sent once)
 */

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDate = (v, fallback = 'To be confirmed') => {
  if (!v) return fallback;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
const customerName = (p) =>
  p?.clientSnapshot?.name || p?.client?.name || p?.prospect?.name || p?.order?.clientSnapshot?.name || p?.contactPerson || p?.name || 'Customer';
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
  const balance = Math.max(0, (Number(order.grandTotal) || 0) - paid);
  return { order, paid, balance };
};

const TEMPLATES = {
  ORDER_CREATED: {
    templateName: 'order_created_confirmation',
    category: 'UTILITY', priority: 'MEDIUM',
    body: 'Hello {{1}}, your order #{{2}} has been created.\nItems: {{3}}\nOrder total: {{4}}\nExpected delivery: {{5}}\nThank you for choosing us.',
    vars: (p) => [customerName(p), orderNo(p), itemsSummary(p.lineItems), inr(p.grandTotal), p.deliveryDate ? fmtDate(p.deliveryDate) : (p.deliveryTimeline || 'Standard timeline')],
    key: (p) => idOf(p),
    title: (p) => `Order Confirmed: #${orderNo(p)}`,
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
