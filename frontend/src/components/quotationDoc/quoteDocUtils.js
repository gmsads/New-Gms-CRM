import { hasAddress, withStreet } from '../../utils/customer';
// Turns a saved quotation + company branding into one clean model that the
// quotation document renders. No invented values: if admin hasn't saved a
// GSTIN or bank account, the document simply leaves that line out.

export const SHEET_WIDTH = 794; // A4 width at 96 dpi

export const DOC_STYLES = [
  { id: 'classic', name: 'Classic', hint: 'Clean header, thin coloured rules' },
  { id: 'band', name: 'Colour band', hint: 'Bold coloured header strip' },
  { id: 'minimal', name: 'Minimal', hint: 'Black and white, colour only on totals' },
];

export const ACCENTS = [
  { name: 'Royal blue', hex: '#1d4ed8' },
  { name: 'Ocean', hex: '#0369a1' },
  { name: 'Teal', hex: '#0f766e' },
  { name: 'Forest', hex: '#15803d' },
  { name: 'Maroon', hex: '#9f1239' },
  { name: 'Burnt orange', hex: '#c2410c' },
  { name: 'Charcoal', hex: '#1f2937' },
];

export const DEFAULT_ACCENT = '#1d4ed8';

const GST_STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export const stateFromGstin = (gstin) => {
  const code = String(gstin || '').trim().slice(0, 2);
  return GST_STATES[code] || '';
};

export const isHexColor = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

export const money = (n) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const clean = (v) => (typeof v === 'string' ? v.trim() : v);

const formatDate = (val) => {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(val.trim())) return val.trim();
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const parseDate = (val) => {
  if (!val) return null;
  if (typeof val === 'string') {
    const m = val.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`);
  }
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
};

const formatAddress = (addr) => {
  if (!addr) return '';
  if (typeof addr === 'string') return addr.trim();
  const cityLine = [addr.city, addr.state].filter(Boolean).join(', ');
  return [
    addr.line1,
    addr.line2,
    addr.landmark && `Landmark: ${addr.landmark}`,
    cityLine && (addr.pincode ? `${cityLine} - ${addr.pincode}` : cityLine),
    !cityLine && addr.pincode && `PIN ${addr.pincode}`,
  ].filter(Boolean).join(', ');
};

const termsList = (value) => {
  if (!value) return [];
  const arr = Array.isArray(value) ? value : String(value).split(/\r?\n/);
  return arr
    .map((t) => String(t || '').trim().replace(/^\d+[.)]\s*/, ''))
    .filter(Boolean);
};

/** Company branding, as the document needs it. */
export const brandFrom = (profile = {}, snapshot = {}) => {
  const b = { ...profile, ...snapshot };
  const banks = Array.isArray(b.bankAccounts) ? b.bankAccounts : [];
  const acct = banks.find((x) => x?.active !== false && x?.isDefault)
    || banks.find((x) => x?.active !== false && x?.accountNumber)
    || null;
  const bank = acct
    ? { name: acct.accountName, bankName: acct.bankName, number: acct.accountNumber, ifsc: acct.ifsc || acct.ifscCode, branch: acct.branch }
    : { name: b.bankDetails?.accountName, bankName: b.bankDetails?.bankName, number: b.bankDetails?.accountNumber, ifsc: b.bankDetails?.ifscCode || b.bankDetails?.ifsc, branch: b.bankDetails?.branch };
  const gstin = clean(b.gstin || b.gstNumber || '').toUpperCase();
  const upiId = clean(acct?.upiId || b.qrCode?.upiId || '');

  return {
    name: clean(b.companyName) || 'Your company',
    tagline: clean(b.tagline),
    logo: b.logoUrl || '/logo.png', // company logo in public/ when admin hasn't uploaded one
    address: clean(b.address),
    phone: clean(b.contactPhone || b.mobile),
    email: clean(b.contactEmail || b.email),
    website: clean(b.website),
    gstin,
    state: stateFromGstin(gstin) || clean(b.state),
    pan: clean(b.panNumber || '').toUpperCase(),
    cin: clean(b.cin || b.regNumber),
    bank: bank.number ? bank : null,
    upiId: b.qrCode?.enabled === false ? '' : upiId,
    qrImage: b.qrCode?.enabled === false ? '' : (b.qrCode?.imageUrl || acct?.qrCodeUrl || ''),
    signature: b.authorizedSignatureUrl || b.signatureUrl || '',
    terms: termsList(b.termsAndConditions),
    footer: clean(b.footerNotes || b.footerText),
    validityDays: Number(b.defaultValidityDays || b.quotationSettings?.validityDays) || 15,
    sac: clean(b.taxSettings?.sacCode || b.taxSettings?.hsnCode),
    style: DOC_STYLES.some((s) => s.id === b.docStyle) ? b.docStyle : 'classic',
    accent: isHexColor(b.accentColor) ? b.accentColor : DEFAULT_ACCENT,
    letterhead: b.letterhead?.enabled && b.letterhead?.imageUrl
      ? {
        image: b.letterhead.imageUrl,
        topMm: Math.min(150, Math.max(0, Number(b.letterhead.topMm ?? 40))),
        bottomMm: Math.min(120, Math.max(0, Number(b.letterhead.bottomMm ?? 25))),
      }
      : null,
  };
};

/** The prospect's details, with anything changed on this quotation in place of them. */
const clientOf = ({ prospect, clientSnapshot }) => {
  const typed = Object.fromEntries(Object.entries(clientSnapshot || {}).filter(([, v]) => typeof v === 'string'));
  if (!prospect || typeof prospect !== 'object') return typed;
  const p = { ...prospect, ...typed };
  if ('contactPerson' in typed) p.name = typed.contactPerson;
  if ('gstin' in typed) p.gstNumber = typed.gstin;
  if ('address' in typed) p.billingAddress = undefined; // the typed address replaces the saved one
  return p;
};

/** Quotation figures and client, as the document needs them. */
export const quoteFrom = (quotation = {}, brand) => {
  const p = clientOf(quotation);
  const company = clean(p.company || p.companyName || p.businessName) || '';
  const person = clean(p.contactPerson || p.contactPersonName || p.name) || '';
  const billTo = formatAddress(hasAddress(p.billingAddress) ? withStreet(p.billingAddress, p.address) : (p.address || p.location || p.requirement?.location));
  const shipRaw = hasAddress(p.shippingAddress) ? formatAddress(p.shippingAddress) : '';
  const gstin = clean(p.gstin || p.gstNumber || '').toUpperCase();

  const items = (quotation.items || []).map((it) => {
    const qty = Number(it.quantity ?? it.qty ?? 1) || 0;
    const rate = Number(it.unitCost ?? it.unitPrice ?? it.rate ?? 0) || 0;
    const amount = Number(it.totalCost ?? it.amount ?? qty * rate) || 0;
    const name = clean(it.name || it.description) || 'Item';
    const desc = [it.description, it.details, it.notes]
      .map(clean)
      .filter((d) => d && d !== name)
      .filter((d, i, a) => a.indexOf(d) === i)
      .join(' · ');
    return { name, desc, qty, unit: clean(it.unit) || '', rate, amount, hsn: clean(it.hsn || it.sac) || '' };
  });

  const itemsTotal = items.reduce((s, it) => s + it.amount, 0);
  const subtotal = Number(quotation.subtotal) || itemsTotal;
  const discount = Number(quotation.discount?.amount) || 0;
  const charges = (quotation.additionalCharges || [])
    .filter((c) => c && Number(c.amount))
    .map((c) => ({ name: c.name || 'Other charges', amount: Number(c.amount) }));
  const taxable = subtotal - discount + charges.reduce((s, c) => s + c.amount, 0);

  const taxOn = quotation.tax?.enabled !== false && (quotation.tax?.amount === undefined || Number(quotation.tax.amount) > 0);
  const taxRate = Number(quotation.tax?.rate) || 18;
  const taxAmount = !taxOn ? 0 : (quotation.tax?.amount !== undefined ? Number(quotation.tax.amount) : (taxable * taxRate) / 100);

  const clientState = stateFromGstin(gstin) || clean(p.placeOfSupply || p.state || p.billingAddress?.state) || '';
  const interState = Boolean(brand.state && clientState && clientState.toLowerCase() !== brand.state.toLowerCase());

  const exact = taxable + taxAmount;
  const total = quotation.totalAmount !== undefined ? Number(quotation.totalAmount) : Math.round(exact);
  const roundOff = Math.abs(total - exact) < 1 ? total - exact : 0;

  const date = parseDate(quotation.quotationDate || quotation.date || quotation.createdAt) || new Date();
  const validUntil = parseDate(quotation.validUntil) || new Date(date.getTime() + brand.validityDays * 86400000);
  const notes = clean(quotation.notes);
  const quoteTerms = termsList(quotation.terms);

  return {
    number: quotation.quotationId || quotation.quotationNumber || (quotation._id ? String(quotation._id).slice(-6).toUpperCase() : 'DRAFT'),
    date: formatDate(date),
    validUntil: formatDate(validUntil),
    client: {
      company: company || person,
      person: company && person && person !== company ? person : '',
      address: billTo,
      shipTo: shipRaw && shipRaw !== billTo ? shipRaw : '',
      phone: clean(p.phone || p.mobile || p.mobileNumber) || '',
      email: clean(p.email) || '',
      gstin,
      state: clientState || brand.state,
    },
    items,
    showHsn: items.some((i) => i.hsn) || Boolean(brand.sac),
    subtotal,
    discount,
    charges,
    taxable,
    taxOn,
    taxRate,
    taxAmount,
    interState,
    roundOff,
    total,
    notes: notes && !brand.terms.includes(termsList(notes)[0]) ? notes : '',
    terms: quoteTerms.length ? quoteTerms : brand.terms,
  };
};

/** Example quotation used by the admin design page preview. */
export const SAMPLE_QUOTATION = {
  quotationId: 'QT-SAMPLE',
  prospect: {
    company: 'Sri Balaji Textiles',
    contactPerson: 'Ramesh Gupta',
    address: 'Shop 12, Main Road, Dilsukhnagar, Hyderabad - 500060',
    phone: '98480 12345',
    state: 'Telangana',
  },
  items: [
    { name: 'ACP sign board with LED letters', description: '12 × 3 ft, front-lit, aluminium frame', quantity: 1, unit: 'Nos', unitCost: 42000, totalCost: 42000 },
    { name: 'Flex banner, star flex', description: '10 × 4 ft, eyelets on all sides', quantity: 4, unit: 'Nos', unitCost: 1800, totalCost: 7200 },
    { name: 'Installation and transport', quantity: 1, unit: 'Job', unitCost: 3500, totalCost: 3500 },
  ],
  subtotal: 52700,
  tax: { enabled: true, rate: 18 },
  notes: '',
};
