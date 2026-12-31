// A customer's address and tax details, read the same way wherever they come from: a prospect, an
// order's saved client details, a search result or an old record that only has a line of text.
const PARTS = ['line1', 'line2', 'landmark', 'area', 'city', 'district', 'state', 'pincode'];
const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi'];
const text = (v) => { const s = String(v ?? '').trim(); return /^n\/?a$/i.test(s) ? '' : s; };

/** Saved addresses always carry country "India", so an empty one still looks filled. This checks what was typed. */
export const hasAddress = (a) => Boolean(a && typeof a === 'object' && ['line1', 'line2', 'landmark', 'city', 'pincode'].some((k) => text(a[k])));

const clean = (a) => {
  const out = {};
  for (const k of PARTS) if (text(a?.[k])) out[k] = text(a[k]);
  return out;
};

/** "Plot 7, MG Road, Bengaluru, Karnataka - 560001" */
export const addressText = (a) => {
  if (!a) return '';
  if (typeof a === 'string') return text(a);
  const place = [text(a.city), text(a.state)].filter(Boolean).join(', ');
  return [text(a.line1), text(a.line2), text(a.landmark), [place, text(a.pincode)].filter(Boolean).join(' - ')].filter(Boolean).join(', ');
};

/** Old records: the street typed as one line, with perhaps only the city in the boxes. Keep that street,
 *  unless the line only repeats what the boxes already say. */
export const withStreet = (a, typed) => {
  const line = typeof typed === 'string' ? text(typed) : '';
  if (text(a?.line1) || !line) return a;
  const known = addressText(a).toLowerCase();
  const isNew = line.toLowerCase().split(/[,\n]| - /).map((x) => x.trim()).some((x) => x && !known.includes(x));
  return isNew ? { ...a, line1: line } : a;
};

/** The best address a record has, as one line. */
export const customerAddress = (c) => (hasAddress(c?.billingAddress) ? addressText(withStreet(c.billingAddress, c.address)) : text(typeof c?.address === 'string' ? c.address : '') || text(c?.location) || text(c?.requirement?.location));

export const realGst = (v) => (/^unregistered$/i.test(text(v)) ? '' : text(v).toUpperCase());

/** A saved date as the "2026-12-31" a date box needs, on the user's own calendar day. */
export const dayValue = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-CA') : ''; };

/** The date typed on the order, or the day it was entered when none was. */
export const orderDay = (o) => o?.orderDate || o?.createdAt || o?.date;

/** The products of a requirement, one by one. The saved list is used only while it matches the text,
 *  because other places write the text alone. */
export const servicesOf = (r) => {
  const line = typeof r?.service === 'string' ? r.service : '';
  if (Array.isArray(r?.services) && r.services.length && r.services.join(', ') === line) return [...r.services];
  return line.split(', ').filter(Boolean);
};

// Old records: "Mysuru, Karnataka" is a place; anything longer goes in the first address line.
const fromPlace = (value) => {
  const parts = text(value).split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return {};
  const state = STATES.find((s) => s.toLowerCase() === parts[parts.length - 1].toLowerCase());
  const rest = state ? parts.slice(0, -1) : parts;
  if (rest.length > 1 || /\d/.test(rest[0] || '')) return { line1: rest.join(', '), ...(state && { state }) };
  return { ...(rest[0] && { city: rest[0] }), ...(state && { state }) };
};

const billingOf = (c) => {
  if (hasAddress(c?.billingAddress)) return clean(withStreet(c.billingAddress, c.address));
  const line = text(typeof c?.address === 'string' ? c.address : '');
  const place = text(c?.requirement?.location) || text(c?.location);
  const out = { ...fromPlace(place || line) };
  if (line && place && line !== place) out.line1 = line;
  if (!out.state && text(c?.state)) out.state = text(c.state);
  if (text(c?.pincode)) out.pincode = text(c.pincode);
  return out;
};

/** Starting values for the shared customer form. */
export const customerFormValues = (c) => {
  const billingAddress = billingOf(c);
  const ship = hasAddress(c?.shippingAddress) ? clean(c.shippingAddress) : null;
  const same = c?.shippingSameAsBilling ?? (!ship || addressText(ship) === addressText(billingAddress));
  return {
    company: text(c?.company || c?.businessName),
    name: text(c?.name || c?.contactPerson),
    phone: text(c?.phone),
    alternateMobile: text(c?.alternateMobile),
    email: text(c?.email),
    gstNumber: realGst(c?.gstNumber || c?.gstin),
    panNumber: text(c?.panNumber),
    birthDate: dayValue(c?.birthDate),
    anniversaryDate: dayValue(c?.anniversaryDate),
    location: text(c?.requirement?.location) || text(c?.location), // old records: a place typed as one line
    billingAddress,
    shippingSameAsBilling: same,
    shippingAddress: same || !ship ? { ...billingAddress } : ship,
  };
};

const FILLED = ['company', 'name', 'alternateMobile', 'email', 'gstNumber', 'panNumber', 'birthDate', 'anniversaryDate', 'location'];
const sameAddress = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
/**
 * Put a client's saved details in the order form when their number is typed.
 * `before` is what was filled earlier. A box still holding that follows the new client, so one client's GST or
 * address never stays on another's order; what a person typed is kept. `next` null means nobody has this number.
 */
export const refillCustomer = (form, next, before = {}, { sameClient = false } = {}) => {
  const out = { ...form };
  const v = next || {};
  for (const k of FILLED) {
    const untouched = !text(form[k]) || text(form[k]) === text(before[k]);
    if (untouched && (text(v[k]) || !sameClient)) out[k] = v[k] || '';
  }
  const typed = hasAddress(form.billingAddress) && !sameAddress(form.billingAddress, before.billingAddress);
  const shipTyped = form.shippingSameAsBilling === false && hasAddress(form.shippingAddress) && !sameAddress(form.shippingAddress, before.shippingAddress);
  if (!typed && !shipTyped && (hasAddress(v.billingAddress) || !sameClient)) {
    out.billingAddress = v.billingAddress || {};
    out.shippingAddress = v.shippingAddress || {};
    out.shippingSameAsBilling = v.shippingSameAsBilling ?? true;
  }
  return out;
};

/** What the form sends back, ready to save. */
export const customerAddresses = (form) => {
  const billingAddress = { ...clean(form.billingAddress), country: 'India' };
  const same = form.shippingSameAsBilling !== false || !hasAddress(form.shippingAddress);
  return {
    billingAddress,
    shippingAddress: same ? { ...billingAddress } : { ...clean(form.shippingAddress), country: 'India' },
    shippingSameAsBilling: same,
  };
};

/** GST goes by the client's GST number when there is one, otherwise by the state in the address. */
export const isOtherState = (form, home = { code: '36', name: 'telangana' }) => {
  const gst = realGst(form.gstNumber);
  if (/^\d{2}/.test(gst)) return gst.slice(0, 2) !== home.code;
  const state = text(form.billingAddress?.state).toLowerCase();
  return Boolean(state) && !state.includes(home.name);
};

// Who may create an order: the same list the server checks.
export const canCreateOrder = (user) => ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'FIELD_EXEC', 'ADMIN', 'MD_CEO'].includes(user?.role);

const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
/** Checks shared by the prospect and order forms. Only what was typed is checked. */
export const customerErrors = (form) => {
  const e = {};
  if (!text(form.company)) e.company = 'Required';
  if (!text(form.name)) e.name = 'Required';
  if (!form.phone) e.phone = 'Required';
  else if (form.phone.length !== 10) e.phone = 'Enter 10 digits';
  if (form.alternateMobile && form.alternateMobile.length !== 10) e.alternateMobile = 'Enter 10 digits';
  if (text(form.email) && !/^\S+@\S+\.\S+$/.test(text(form.email))) e.email = 'Check the email address';
  if (realGst(form.gstNumber) && !GST.test(realGst(form.gstNumber))) e.gstNumber = 'Check the GST number (15 characters)';
  if (text(form.panNumber) && !/^[A-Z]{5}\d{4}[A-Z]$/.test(text(form.panNumber).toUpperCase())) e.panNumber = 'Check the PAN number (10 characters)';
  if (!text(form.billingAddress?.city) && !text(form.location)) e.billingCity = 'Required';
  if (form.billingAddress?.pincode && form.billingAddress.pincode.length !== 6) e.billingPincode = 'Enter 6 digits';
  if (form.shippingSameAsBilling === false) {
    if (!text(form.shippingAddress?.city)) e.shippingCity = 'Required';
    if (form.shippingAddress?.pincode && form.shippingAddress.pincode.length !== 6) e.shippingPincode = 'Enter 6 digits';
  }
  return e;
};
