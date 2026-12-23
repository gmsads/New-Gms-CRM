/**
 * messageSwitch.service.js
 * Which automatic WhatsApp messages are switched on. Every message starts off: Meta must approve
 * its text first, and each one that goes out reaches a real person and costs money.
 */
const MessageSwitch = require('../models/messageSwitch.model');
const IntegrationRegistry = require('../../integration/models/integrationRegistry.model');

const MESSAGES = [
  { event: 'ORDER_CREATED', label: 'Order confirmed', to: 'Client', when: 'When an order is confirmed. Includes the tracking link.' },
  { event: 'PAYMENT_VERIFIED', label: 'Payment received', to: 'Client', when: 'When accounts or a manager verifies a payment.' },
  { event: 'ORDER_DELAYED', label: 'Order delayed', to: 'Client', when: 'Only after a manager checks it and taps Send.' },
  { event: 'VENDOR_ASSIGNED', label: 'Work given to vendor', to: 'Vendor', when: 'When a vendor is given a job, or its date changes.' },
  { event: 'VENDOR_PAID', label: 'Vendor paid', to: 'Vendor', when: 'When accounts records a payment to a vendor.' },
];

const isKnown = (event) => MESSAGES.some((m) => m.event === event);

/** null when the message may go out, otherwise why not. Any doubt means it is not sent. */
async function whyOff(event) {
  if (!isKnown(event)) return 'This message is not in use';
  const [row, wa] = await Promise.all([
    MessageSwitch.findOne({ event }).lean(),
    IntegrationRegistry.findOne({ provider: 'WHATSAPP' }).select('status isActive').sort({ updatedAt: -1 }).lean(),
  ]);
  if (!row?.enabled) return 'This message is switched off';
  if (wa?.status === 'CONNECTED' && !wa.isActive) return 'WhatsApp sending is paused';
  return null;
}

async function list() {
  const rows = new Map((await MessageSwitch.find().lean()).map((r) => [r.event, r.enabled]));
  return MESSAGES.map((m) => ({ ...m, enabled: rows.get(m.event) === true }));
}

const set = (event, enabled, userId) => MessageSwitch.findOneAndUpdate(
  { event }, { $set: { enabled, updatedBy: userId } }, { upsert: true, new: true });

module.exports = { MESSAGES, isKnown, whyOff, list, set };
