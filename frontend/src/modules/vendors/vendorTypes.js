// The three kinds of vendor, and what the form asks for each one.
// The server checks the same fields: backend/src/domains/vendors/vendorTypes.js
import { Printer, Wrench, Boxes } from 'lucide-react';

export const VENDOR_TYPES = [
  {
    key: 'Printing',
    label: 'Printing vendor',
    plural: 'Printing',
    hint: 'Prints flex, vinyl, boards and more',
    Icon: Printer,
    workLabel: 'What do they print?',
    work: ['Flex', 'Vinyl', 'Sunboard', 'One-way vision', 'Standee', 'UV print', 'Offset / brochures', 'Digital print', 'Screen print', 'Acrylic / LED letters', 'Fabric'],
    details: [
      { key: 'machines', label: 'Machines', placeholder: 'e.g. Konica 10 ft, Epson eco-solvent' },
      { key: 'maxWidthFt', label: 'Widest print', unit: 'feet', number: true },
      { key: 'dailyCapacitySqft', label: 'Printing per day', unit: 'sq ft', number: true },
      { key: 'turnaroundDays', label: 'Days to finish a job', unit: 'days', number: true },
    ],
    flags: [{ key: 'deliversToSite', label: 'Delivers to us or the site' }],
    rates: ['Per Sq Ft', 'Per Job', 'Fixed'],
  },
  {
    key: 'Service',
    label: 'Service vendor',
    plural: 'Service',
    hint: 'Fits, pastes, welds or removes at the site',
    Icon: Wrench,
    workLabel: 'What work do they do?',
    work: ['Installation', 'Flex mounting', 'Vinyl pasting', 'Wall painting', 'Fabrication / welding', 'Electrical / LED', 'Hoarding work', 'Removal', 'Pamphlet distribution', 'Transport'],
    team: true,
    details: [],
    flags: [
      { key: 'ownTools', label: 'Has own tools and ladder' },
      { key: 'worksAtHeight', label: 'Works at height with safety gear' },
      { key: 'nightWork', label: 'Can work at night' },
    ],
    rates: ['Per Day', 'Per Job', 'Per Sq Ft', 'Fixed'],
  },
  {
    key: 'Materials',
    label: 'Materials vendor',
    plural: 'Materials',
    hint: 'Supplies media, boards, frames and hardware',
    Icon: Boxes,
    workLabel: 'What do they supply?',
    work: ['Flex media', 'Vinyl media', 'Sunboard', 'ACP sheets', 'Acrylic sheets', 'MS / iron frames', 'LED and power supply', 'Wood / plywood', 'Standees', 'Gum and tapes', 'Screws and hardware', 'Paint'],
    details: [
      { key: 'brands', label: 'Brands', placeholder: 'e.g. 3M, Avery, Star flex' },
      { key: 'minimumOrder', label: 'Minimum order', unit: '₹', number: true },
      { key: 'deliveryDays', label: 'Days to deliver', unit: 'days', number: true },
      { key: 'creditDays', label: 'Credit given to us', unit: 'days', number: true },
    ],
    flags: [{ key: 'deliversToSite', label: 'Delivers to us or the site' }],
    rates: ['Per Unit', 'Per Sq Ft', 'Per Kg', 'Fixed'],
  },
];
export const typeInfo = (key) => VENDOR_TYPES.find((t) => t.key === key) || null;

// Vendors added before kinds existed only have a category name
export const typeOf = (v) => v.vendorType || VENDOR_TYPES.find((t) => new RegExp(`^${t.key.replace(/s$/, '')}`, 'i').test(v.category?.name || ''))?.key || '';

export const VEHICLE_TYPES = ['Bike', 'Auto', 'Van', 'Mini-Truck', 'Truck', 'Crane / Lift'];
export const VEHICLE_STATUS = ['Available', 'In Transit', 'Maintenance', 'Unavailable'];

export const approvalOf = (d) => d.approvalStatus || 'Approved';
export const isApprover = (role) => ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'COO', 'BRANCH_HEAD'].includes(role);

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Every filled-in detail as [label, value], for cards and the approval screen. */
export function vendorFacts(v) {
  const t = typeInfo(typeOf(v));
  const d = v.typeDetails || {};
  const unit = (f) => (f.unit === '₹' ? rupees(d[f.key]) : `${Number(d[f.key]).toLocaleString('en-IN')} ${f.unit}`);
  return [
    ['Contact person', v.contactPerson],
    ['Second number', v.alternateNumber],
    ['Rate', v.baseCost > 0 && `${rupees(v.baseCost)} ${(v.costType || '').toLowerCase()}`],
    ['Team', t?.team && v.teamSize > 0 && `${v.teamSize} ${v.teamSize === 1 ? 'person' : 'people'}`],
    ...(t?.details || []).map((f) => [f.label, d[f.key] !== undefined && d[f.key] !== '' && (f.number ? unit(f) : d[f.key])]),
    ['Also', (t?.flags || []).filter((f) => d[f.key]).map((f) => f.label).join(', ')],
    ['Works in', (v.workingAreas || []).join(', ')],
    ['Address', [v.address, v.pincode].filter(Boolean).join(', ')],
    ['GST number', v.gstNumber],
    ['Payment terms', v.paymentTerms],
    ['Note', v.notes],
  ].filter(([, x]) => x);
}
export function vehicleFacts(v) {
  return [
    ['Belongs to', v.ownership === 'Vendor' ? (v.vendor?.name || 'Vendor') : 'Our company'],
    ['Driver', [v.driverName, v.driverMobile].filter(Boolean).join(', ')],
    ['Can carry', v.capacity],
    ['Rate', v.ratePerDay > 0 && `${rupees(v.ratePerDay)} per day`],
    ['Note', v.notes],
  ].filter(([, x]) => x);
}
