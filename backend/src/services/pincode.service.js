// Pincode lookup: the post offices (areas / villages) under an Indian PIN code, with taluk,
// district and state. Uses an offline India Post list, so it works without any outside service.
// The list predates 2014, so PIN codes 500000–509999 are corrected to Telangana.

let byPin = null;

const titleCase = (s) => String(s || '').toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).trim();
const cleanOffice = (s) => String(s || '').replace(/\s+(B\.O|S\.O|H\.O|G\.P\.O|Sub Office|Branch Office)\.?$/i, '').trim();

function load() {
  if (byPin) return byPin;
  byPin = new Map();
  // eslint-disable-next-line global-require
  const rows = require('india-pincode-lookup/pincodes.json');
  for (const r of rows) {
    const pin = String(r.pincode);
    if (!/^\d{6}$/.test(pin)) continue;
    let list = byPin.get(pin);
    if (!list) { list = []; byPin.set(pin, list); }
    list.push([cleanOffice(r.officeName), r.taluk, r.districtName, r.stateName]);
  }
  return byPin;
}

function stateFor(pin, given) {
  if (/^50\d{4}$/.test(pin)) return 'Telangana';
  return titleCase(given);
}

/** { pincode, district, state, places: [{ name, taluk, district }] } or null when unknown. */
function lookup(pin) {
  const p = String(pin || '').trim();
  if (!/^[1-9]\d{5}$/.test(p)) return null;
  const list = load().get(p);
  if (!list || !list.length) return null;
  const seen = new Set();
  const places = [];
  for (const [name, taluk, district] of list) {
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    places.push({ name: titleCase(name), taluk: titleCase(taluk), district: titleCase(district) });
  }
  places.sort((a, b) => a.name.localeCompare(b.name));
  return {
    pincode: p,
    district: places[0]?.district || '',
    state: stateFor(p, list[0][3]),
    places,
  };
}

module.exports = { lookup };
