// One place for a customer's address and tax details, shared by leads, prospects, orders and invoices.
// Every saved address carries country: 'India' by default, so an address object always "exists":
// use hasAddress() to know whether anything was really typed.
const PARTS = ['line1', 'line2', 'landmark', 'area', 'city', 'district', 'state', 'pincode'];
const text = (v) => String(v ?? '').trim();
const plain = (a) => (a && typeof a.toObject === 'function' ? a.toObject() : a) || {};

const hasAddress = (a) => {
  const o = plain(a);
  return ['line1', 'line2', 'landmark', 'city', 'pincode'].some((k) => text(o[k]));
};

/** Only the address parts, trimmed. */
const cleanAddress = (a) => {
  const o = plain(a);
  const out = {};
  for (const k of PARTS) if (text(o[k])) out[k] = text(o[k]);
  out.country = text(o.country) || 'India';
  return out;
};

/** "Plot 7, MG Road, Bengaluru, Karnataka - 560001" */
const addressText = (a) => {
  if (typeof a === 'string') return a.trim();
  const o = plain(a);
  const place = [text(o.city), text(o.state)].filter(Boolean).join(', ');
  const last = [place, text(o.pincode)].filter(Boolean).join(' - ');
  return [text(o.line1), text(o.line2), text(o.landmark), last].filter(Boolean).join(', ');
};

const realGst = (v) => (/^(unregistered|n\/?a)$/i.test(text(v)) ? '' : text(v).toUpperCase());

const FLAT = [['email', 'email'], ['alternateMobile', 'alternateMobile'], ['panNumber', 'panNumber'], ['company', 'company']];

/** Fills only what is empty on an order's client details from the prospect. */
const fillSnapshotFromProspect = (snap, prospect) => {
  const p = plain(prospect);
  const s = snap;
  if (!text(s.name)) s.name = p.name;
  if (!text(s.phone)) s.phone = p.phone;
  for (const [to, from] of FLAT) if (!text(s[to]) && text(p[from])) s[to] = p[from];
  if (!realGst(s.gstin) && realGst(p.gstNumber)) s.gstin = realGst(p.gstNumber);
  if (!hasAddress(s.billingAddress)) {
    if (hasAddress(p.billingAddress)) s.billingAddress = cleanAddress(p.billingAddress);
    else if (text(p.address)) s.billingAddress = { line1: text(p.address), country: 'India' };
  }
  if (!hasAddress(s.shippingAddress)) {
    const own = p.shippingSameAsBilling === false && hasAddress(p.shippingAddress);
    s.shippingAddress = cleanAddress(own ? p.shippingAddress : s.billingAddress);
  }
  return s;
};

/** Address line, state and place of supply always follow the billing address. */
const finishSnapshot = (s) => {
  if (hasAddress(s.billingAddress)) {
    s.address = addressText(s.billingAddress);
    if (text(s.billingAddress.state)) { s.state = text(s.billingAddress.state); s.placeOfSupply = s.state; }
    if (text(s.billingAddress.pincode)) s.pincode = text(s.billingAddress.pincode);
  }
  return s;
};

/** What a prospect is missing and the given details have. Never replaces anything already saved. */
const missingOnProspect = (prospect, d = {}) => {
  const p = plain(prospect);
  const set = {};
  for (const [k] of FLAT) if (!text(p[k]) && text(d[k])) set[k] = text(d[k]);
  if (!realGst(p.gstNumber) && realGst(d.gstNumber || d.gstin)) set.gstNumber = realGst(d.gstNumber || d.gstin);
  if (!hasAddress(p.billingAddress) && hasAddress(d.billingAddress)) {
    set.billingAddress = cleanAddress(d.billingAddress);
    const ship = hasAddress(d.shippingAddress) ? cleanAddress(d.shippingAddress) : set.billingAddress;
    set.shippingAddress = ship;
    set.shippingSameAsBilling = addressText(ship) === addressText(set.billingAddress);
  }
  return set;
};

module.exports = { hasAddress, cleanAddress, addressText, realGst, fillSnapshotFromProspect, finishSnapshot, missingOnProspect };
