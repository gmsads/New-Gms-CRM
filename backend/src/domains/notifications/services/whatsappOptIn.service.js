/**
 * whatsappOptIn.service.js
 * Checks whether the recipient of an automatic WhatsApp message has opted in
 * (Client.whatsappOptIn or Prospect.whatsappOptIn). Fails safe: if the record
 * can't be found or the lookup errors, the recipient is treated as NOT opted in.
 */

const mongoose = require('mongoose');

const idOf = (v) => {
  if (!v) return null;
  const id = typeof v === 'object' && v._id ? v._id : v;
  return mongoose.isValidObjectId(id) ? String(id) : null;
};

const getModel = (name) => {
  try {
    return mongoose.model(name);
  } catch {
    return null;
  }
};

/** The person on this phone sent STOP on WhatsApp. Only their own START undoes it. */
const hasStopped = async (phone) => {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return false;
  const Conversation = getModel('WhatsAppConversation') || require('../../whatsapp/conversation.model');
  return !!await Conversation.exists({ tail: digits, stoppedAt: { $ne: null } });
};

/**
 * @param {Object} payload  domain event payload (order, payment+order, prospect...)
 * @param {string|null} rawPhone  recipient phone as found in the payload
 * @returns {Promise<boolean>}
 */
const isOptedIn = async (payload = {}, rawPhone = null) => {
  try {
    if (await hasStopped(rawPhone)) return false;
    // A vendor message needs the vendor's own permission.
    if (payload.vendor) {
      const Vendor = getModel('Vendor') || require('../../vendors/vendor.model');
      const vendor = await Vendor.findById(idOf(payload.vendor)).select('whatsappOptIn').lean();
      return vendor?.whatsappOptIn === true;
    }

    const Client = getModel('Client') || require('../../sales/client.model');
    const Prospect = getModel('Prospect') || require('../../sales/prospects/prospect.model');

    const clientIds = [payload.client, payload.order?.client, payload.relatedClient].map(idOf).filter(Boolean);
    const prospectIds = [payload.prospect, payload.order?.prospect].map(idOf).filter(Boolean);

    const found = [];
    if (clientIds.length) found.push(...await Client.find({ _id: { $in: clientIds } }).select('whatsappOptIn').lean());
    if (prospectIds.length) found.push(...await Prospect.find({ _id: { $in: prospectIds } }).select('whatsappOptIn').lean());

    // No linked record: match by the last 10 digits of the phone number.
    if (!found.length && rawPhone) {
      const digits = String(rawPhone).replace(/\D/g, '');
      if (digits.length >= 10) {
        const tail = new RegExp(`${digits.slice(-10)}$`);
        found.push(...await Client.find({ phone: tail }).select('whatsappOptIn').limit(5).lean());
        found.push(...await Prospect.find({ phone: tail }).select('whatsappOptIn').limit(5).lean());
      }
    }

    return found.some((r) => r.whatsappOptIn === true);
  } catch (err) {
    console.warn('[WhatsAppOptIn] Opt-in lookup failed; treating recipient as not opted in:', err.message);
    return false;
  }
};

/**
 * Saves the client's yes or no on the records isOptedIn reads for this order.
 * @returns {Promise<boolean>} false when the order has no client or prospect record
 */
const setForOrder = async (order, optIn, source) => {
  const Client = getModel('Client') || require('../../sales/client.model');
  const Prospect = getModel('Prospect') || require('../../sales/prospects/prospect.model');
  const change = optIn
    ? { $set: { whatsappOptIn: true, whatsappOptInAt: new Date(), whatsappOptInSource: source } }
    : { $set: { whatsappOptIn: false }, $unset: { whatsappOptInAt: 1, whatsappOptInSource: 1 } };
  const linked = await Promise.all([[Client, order.client], [Prospect, order.prospect]]
    .filter(([, ref]) => idOf(ref))
    .map(([Model, ref]) => Model.updateOne({ _id: idOf(ref) }, change)));
  // Taking permission back covers every record with this phone, so no other order still messages them.
  if (optIn && linked.some((r) => r.matchedCount)) return true;
  const digits = String(order.clientSnapshot?.phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return linked.some((r) => r.matchedCount);
  const phone = new RegExp(`${digits}$`);
  const byPhone = await Promise.all([Client, Prospect].map((Model) => Model.updateMany({ phone }, change)));
  return [...linked, ...byPhone].some((r) => r.matchedCount);
};

// "Send again" on an old message: is this phone still marked as agreed?
const phoneStillAgreed = async (eventName, phone) => {
  if (!String(eventName).startsWith('VENDOR_')) return isOptedIn({}, phone);
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10 || await hasStopped(phone)) return false;
  const Vendor = getModel('Vendor') || require('../../vendors/vendor.model');
  return !!await Vendor.exists({ contactNumber: new RegExp(`${digits}$`), whatsappOptIn: true, isDeleted: { $ne: true } });
};
module.exports = { hasStopped, isOptedIn, setForOrder, phoneStillAgreed };
