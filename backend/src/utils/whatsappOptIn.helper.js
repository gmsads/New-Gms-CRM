/**
 * whatsappOptIn.helper.js
 * Keeps whatsappOptInAt / whatsappOptInSource server-controlled.
 * Call on create/update bodies of Client and Prospect.
 *
 * @param {Object} data      incoming body (mutated copy is returned)
 * @param {Object|null} existing  current record (null on create)
 * @returns {Object}
 */
const applyWhatsAppOptIn = (data = {}, existing = null) => {
  const out = { ...data };
  const requestedSource = typeof out.whatsappOptInSource === 'string' ? out.whatsappOptInSource.trim().slice(0, 60) : '';
  delete out.whatsappOptInAt;
  delete out.whatsappOptInSource;

  if (!Object.prototype.hasOwnProperty.call(out, 'whatsappOptIn')) return out;

  const next = out.whatsappOptIn === true || out.whatsappOptIn === 'true';
  out.whatsappOptIn = next;
  const wasOptedIn = existing?.whatsappOptIn === true;

  if (next && !wasOptedIn) {
    out.whatsappOptInAt = new Date();
    out.whatsappOptInSource = requestedSource || 'manual';
  } else if (!next && wasOptedIn) {
    out.whatsappOptInAt = null;
    out.whatsappOptInSource = '';
  }
  return out;
};

module.exports = { applyWhatsAppOptIn };
