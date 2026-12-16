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

/**
 * @param {Object} payload  domain event payload (order, payment+order, prospect...)
 * @param {string|null} rawPhone  recipient phone as found in the payload
 * @returns {Promise<boolean>}
 */
const isOptedIn = async (payload = {}, rawPhone = null) => {
  try {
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

module.exports = { isOptedIn };
