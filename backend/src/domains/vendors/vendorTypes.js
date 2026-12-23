/**
 * The three kinds of vendor and the details each one needs.
 * The form in frontend/src/modules/vendors/vendorTypes.js asks for the same fields.
 */
const mongoose = require('mongoose');

const VENDOR_TYPES = {
  Printing: {
    category: 'Printing Vendors',
    workLabel: 'type of printing',
    numbers: ['maxWidthFt', 'dailyCapacitySqft', 'turnaroundDays'],
    texts: ['machines'],
    flags: ['deliversToSite'],
    rates: ['Per Sq Ft', 'Per Job', 'Fixed'],
  },
  Service: {
    category: 'Service Vendors',
    workLabel: 'type of work',
    numbers: [],
    texts: [],
    flags: ['ownTools', 'worksAtHeight', 'nightWork'],
    needsTeam: true,
    rates: ['Per Day', 'Per Job', 'Per Sq Ft', 'Fixed'],
  },
  Materials: {
    category: 'Materials Vendors',
    workLabel: 'material they supply',
    numbers: ['creditDays', 'deliveryDays', 'minimumOrder'],
    texts: ['brands'],
    flags: ['deliversToSite'],
    rates: ['Per Unit', 'Per Sq Ft', 'Per Kg', 'Fixed'],
  },
};

const text = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const list = (v, n = 30) => (Array.isArray(v) ? v : String(v ?? '').split(','))
  .map((x) => text(x, 60)).filter(Boolean).slice(0, n);
const digits = (v) => String(v ?? '').replace(/\D/g, '');

/** Indian mobile as 10 digits, or null when it isn't one. */
function mobile(v) {
  let d = digits(v);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

const bad = (message) => Object.assign(new Error(message), { status: 400 });

function number(v, label) {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e8) throw bad(`${label} must be a number, 0 or more.`);
  return n;
}

const LABELS = {
  maxWidthFt: 'Widest print', dailyCapacitySqft: 'Printing per day', turnaroundDays: 'Days to finish',
  creditDays: 'Credit days', deliveryDays: 'Delivery days', minimumOrder: 'Minimum order',
};

/** Checks the form and returns only the fields that belong to that kind of vendor. */
function readVendor(b = {}) {
  const type = VENDOR_TYPES[b.vendorType] && Object.hasOwn(VENDOR_TYPES, b.vendorType) ? VENDOR_TYPES[b.vendorType] : null;
  if (!type) throw bad('Pick the kind of vendor: Printing, Service or Materials.');
  const name = text(b.name, 120);
  if (name.length < 2) throw bad('Enter the vendor or shop name.');
  const contactNumber = mobile(b.contactNumber);
  if (!contactNumber) throw bad('Enter a 10-digit mobile number.');
  let alternateNumber = '';
  if (text(b.alternateNumber)) {
    alternateNumber = mobile(b.alternateNumber);
    if (!alternateNumber) throw bad('The second number must be a 10-digit mobile number.');
  }
  const baseLocation = text(b.baseLocation, 120);
  if (!baseLocation) throw bad('Enter the area where the vendor is.');
  const pincode = digits(b.pincode);
  if (pincode && pincode.length !== 6) throw bad('A PIN code has 6 digits.');
  const gstNumber = text(b.gstNumber, 15).toUpperCase();
  if (gstNumber && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstNumber)) throw bad('That GST number is not right. It has 15 letters and numbers.');
  const servicesOffered = list(b.servicesOffered);
  if (!servicesOffered.length) throw bad(`Pick at least one ${type.workLabel}.`);
  const teamSize = number(b.teamSize, 'Team size');
  if (type.needsTeam && !(teamSize >= 1)) throw bad('Enter how many people are in the team.');
  const costType = b.costType || type.rates[0];
  if (!type.rates.includes(costType)) throw bad('Pick how the rate is charged.');

  const d = b.typeDetails || {};
  const typeDetails = {};
  type.numbers.forEach((k) => { const n = number(d[k], LABELS[k]); if (n !== undefined) typeDetails[k] = n; });
  type.texts.forEach((k) => { const t = text(d[k]); if (t) typeDetails[k] = t; });
  type.flags.forEach((k) => { typeDetails[k] = d[k] === true; });

  return {
    vendorType: b.vendorType,
    name,
    contactPerson: text(b.contactPerson, 80),
    contactNumber,
    whatsappOptIn: b.whatsappOptIn === true,
    alternateNumber,
    baseLocation,
    city: text(b.city, 80),
    address: text(b.address, 300),
    pincode,
    workingAreas: list(b.workingAreas),
    gstNumber,
    servicesOffered,
    teamSize: type.needsTeam ? teamSize : 1,
    baseCost: number(b.baseCost, 'Rate') || 0,
    costType,
    paymentTerms: text(b.paymentTerms, 120),
    notes: text(b.notes, 500),
    typeDetails,
  };
}

const VEHICLE_TYPES = ['Bike', 'Auto', 'Van', 'Mini-Truck', 'Truck', 'Crane / Lift'];
const VEHICLE_STATUS = ['Available', 'In Transit', 'Maintenance', 'Unavailable'];
/** "ap 39-ab 1234" -> "AP39AB1234" */
const plate = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function readDriver(b) {
  const out = { driverName: text(b.driverName, 80), driverMobile: '' };
  if (text(b.driverMobile)) {
    out.driverMobile = mobile(b.driverMobile);
    if (!out.driverMobile) throw bad('The driver number must be a 10-digit mobile number.');
  }
  return out;
}

function readVehicle(b = {}) {
  const vehicleNumber = plate(b.vehicleNumber);
  // AP39AB1234 (state series) or 22BH1234AA (Bharat series)
  if (!/^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/.test(vehicleNumber)) throw bad('Enter the full vehicle number, like AP39AB1234.');
  if (!VEHICLE_TYPES.includes(b.vehicleType)) throw bad('Pick the kind of vehicle.');
  const ownership = b.ownership === 'Vendor' ? 'Vendor' : 'Own';
  if (ownership === 'Vendor' && !mongoose.isValidObjectId(b.vendor)) throw bad('Pick the vendor who owns this vehicle.');
  const status = b.status || 'Available';
  if (!VEHICLE_STATUS.includes(status)) throw bad('Pick a status from the list.');
  return {
    vehicleNumber,
    vehicleType: b.vehicleType,
    ownership,
    vendor: ownership === 'Vendor' ? b.vendor : null,
    ...readDriver(b),
    capacity: text(b.capacity, 60),
    ratePerDay: ownership === 'Vendor' ? number(b.ratePerDay, 'Rate per day') || 0 : 0,
    status,
    notes: text(b.notes, 500),
  };
}

module.exports = { VENDOR_TYPES, VEHICLE_TYPES, VEHICLE_STATUS, readVendor, readVehicle, readDriver, plate };
