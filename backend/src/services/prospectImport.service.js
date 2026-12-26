/**
 * Turns rows of a prospects Excel sheet into prospects ready to save. Understood layouts: our own
 * "Export to Excel" file, the old CRM's "Prospective Clients" export, and sheets with similar headings.
 * The phone number identifies a client, so repeated rows become one prospect: the newest row is
 * used and the older enquiries are kept in its history.
 */
const { readDate } = require('./orderImport.service');

const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// "N/A", "-" and "." mean an empty cell in these sheets
const text = (v) => { const s = String(v ?? '').trim(); return /^(n\/?a|nil|null|[-.\s]*)$/i.test(s) ? '' : s; };

// Every heading we accept for a field, best one first (compared without case, spaces or dots)
const HEADINGS = {
  date: ['Created Date', 'Created At', 'Enquiry Date', 'Lead Date', 'Date'],
  executive: ['Executive', 'Employee', 'Employee Name', 'Sales Executive', 'Executive Name', 'Sales Person', 'Assigned To'],
  company: ['Business Name', 'Company', 'Company Name', 'Business'],
  name: ['Contact Person', 'Client Name', 'Customer Name', 'Prospect Name', 'Name', 'Client', 'Customer'],
  phone: ['Phone Number', 'Phone', 'Mobile Number', 'Mobile', 'Contact Number', 'Contact No', 'Phone No', 'Mobile No', 'Contact', 'WhatsApp Number'],
  alternate: ['Alternate Mobile', 'Alternate Number', 'Alternate Phone', 'Second Mobile'],
  email: ['Email', 'Email ID', 'Email Address'],
  location: ['Location', 'City', 'Area', 'Place'],
  address: ['Business Address', 'Address'],
  gst: ['GST Number', 'GST No', 'GSTIN', 'GST'],
  source: ['Lead Source', 'Source'],
  requirement: ['Requirement', 'Requirements', 'Service', 'Product'],
  budget: ['Budget'],
  followUp: ['Follow-up Date', 'Next Follow-up', 'Next Follow-up Date', 'Followup'],
  status: ['Status'],
  priority: ['Prospect Type', 'Priority', 'Lead Type'],
  clientType: ['Client Type'],
  remark: ['Remark', 'Remarks', 'Last Contact', 'Notes', 'Comments'],
  cancelReason: ['Cancel Reason'],
};
const FIELDS = Object.entries(HEADINGS).map(([k, list]) => [k, list.map(squash)]);

function readRow(raw) {
  const cells = {};
  for (const [k, v] of Object.entries(raw || {})) if (typeof v !== 'object') cells[squash(k)] = v;
  const row = {};
  for (const [field, names] of FIELDS) {
    const hit = names.find((n) => text(cells[n]));
    if (hit) row[field] = text(cells[hit]).slice(0, 1000);
  }
  return row;
}

/** A 10-digit number, without +91 or a leading 0. Empty when it is not a phone number. */
function readPhone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 ? d : '';
}

const SOURCES = [
  [/india ?mart/i, 'India mart'], [/just ?dial/i, 'Just dial'], [/trade ?india/i, 'TradeIndia'], [/sulekha/i, 'Sulekha'],
  [/google ?ad/i, 'Google ads'], [/refer/i, 'Referral'], [/website/i, 'Website'],
  [/\bmeta\b|facebook|\binsta/i, 'Meta (Facebook/Instagram)'], [/walk ?-?in/i, 'Walk-in'], [/field ?visit/i, 'Field visit'],
];
const readSource = (v) => (SOURCES.find(([re]) => re.test(v || '')) || [])[1] || 'Other';

function readStatus(v) {
  const s = (v || '').toLowerCase();
  if (/cancel|not ?int|lost|reject|drop/.test(s)) return { status: 'Canceled', stage: 'Lost' };
  if (/order confirm/.test(s)) return { status: 'Order Confirmed', stage: 'Won' };
  if (/sale|\bwon\b|confirm/.test(s)) return { status: 'Sale Confirmed', stage: 'Won' };
  return { status: 'In-progress', stage: /follow/.test(s) ? 'Follow-up' : 'Lead' };
}

function readPriority(...words) {
  const s = words.join(' ').toLowerCase();
  if (/next month/.test(s)) return 'Expected in next month';
  if (/\bhot\b/.test(s)) return 'Hot';
  if (/\bwarm\b/.test(s)) return 'Warm';
  return 'Cold';
}

const isNumber = (s) => /^[\d\s+()-]+$/.test(s || '');
const label = (name, v) => (v ? `${name}: ${v}` : '');

/** Rows of one client, newest first -> the prospect's fields. */
function buildProspect(phone, rows) {
  const top = { ...rows[0] };
  for (const r of rows.slice(1)) for (const k of ['executive', 'company', 'name', 'alternate', 'email', 'location', 'address', 'gst', 'source', 'requirement', 'budget']) if (!top[k]) top[k] = r[k];

  const { status, stage } = readStatus(top.status);
  const open = !['Won', 'Lost'].includes(stage);
  const source = readSource(top.source);
  // Some sheets carry a second number in the contact person column.
  const second = readPhone(top.alternate) || (isNumber(top.name) ? readPhone(top.name) : '');
  const name = (!isNumber(top.name) && top.name) || top.company || phone;
  const followUp = readDate(top.followUp);
  const createdAt = rows[0].at || undefined;

  return {
    name, phone, source, status, stage,
    company: top.company || name,
    ...(second && second !== phone && { alternateMobile: second }),
    ...(top.email && { email: top.email }),
    ...(top.address && { address: top.address }),
    ...(top.gst && { gstNumber: top.gst.toUpperCase() }),
    clientType: top.clientType || 'Retail',
    priority: readPriority(top.priority, top.status),
    requirement: {
      service: top.requirement || '', location: top.location || '', budget: top.budget || '',
      notes: source === 'Other' ? label('Lead source in the sheet', top.source) : '',
    },
    ...(status === 'Canceled' && { cancelReason: top.cancelReason || top.status }),
    ...(open && followUp && { nextFollowUpDate: followUp }),
    ...(top.remark && { lastInteractionNote: top.remark }),
    ...(createdAt && { createdAt, createdDate: createdAt }),
    interactions: rows.slice(1).map((r) => ({
      type: 'Other', ...(r.at && { date: r.at }),
      notes: ['Earlier enquiry in the sheet', label('Business', r.company), label('Contact', r.name), label('Requirement', r.requirement),
        label('Source', r.source), label('Status', r.status), label('Executive', r.executive), label('Remark', r.remark)].filter(Boolean).join('. '),
    })),
    tags: [IMPORT_TAG],
  };
}

const IMPORT_TAG = 'Excel import';

/** @returns {{ hasPhoneColumn, prospects: [{ row, executive, data }], merged, errors }} */
function readProspects(rawRows) {
  const phoneNames = HEADINGS.phone.map(squash);
  const hasPhoneColumn = rawRows.some((r) => Object.keys(r || {}).some((k) => phoneNames.includes(squash(k))));
  const errors = [];
  const byPhone = new Map();
  rawRows.forEach((raw, i) => {
    const row = readRow(raw);
    if (!row.phone && !row.name && !row.company) return; // empty row
    const at = Number(raw.__row) || i + 2;
    const phone = readPhone(row.phone);
    if (!phone) {
      errors.push({ row: at, name: row.company || row.name || '', phone: row.phone || '', error: row.phone ? 'the phone number is not 10 digits' : 'the phone number is missing' });
      return;
    }
    if (!byPhone.has(phone)) byPhone.set(phone, []);
    byPhone.get(phone).push({ ...row, rowNumber: at, at: readDate(row.date) });
  });
  let merged = 0;
  const prospects = [...byPhone].map(([phone, rows]) => {
    rows.sort((a, b) => (b.at?.getTime() || 0) - (a.at?.getTime() || 0));
    merged += rows.length - 1;
    return { row: rows[0].rowNumber, executive: rows[0].executive || rows.map((r) => r.executive).find(Boolean) || '', data: buildProspect(phone, rows) };
  });
  return { hasPhoneColumn, prospects, merged, errors };
}

module.exports = { readProspects, IMPORT_TAG };
