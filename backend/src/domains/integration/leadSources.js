/**
 * leadSources.js
 * One entry per company that sends enquiries: its name in the CRM, what must be saved to
 * connect it, and how to read what it sends.
 *
 * Formats: IndiaMART, Google Ads and Meta follow their published documents. Justdial, Sulekha
 * and TradeIndia publish none, so they are read by trying the names each field is known by.
 */
const crypto = require('crypto');
const { isEncrypted } = require('../../utils/secretBox');

const str = (v, max = 300) => (v == null || typeof v === 'object' ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, max);

/** Flattens nested data to { lowercasekeywithoutsymbols: value }. The outermost value wins. */
function flatten(data, out = {}, depth = 0) {
  if (!data || typeof data !== 'object' || depth > 4) return out;
  const inner = [];
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object') { inner.push(v); continue; }
    const key = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key && !(key in out) && str(v)) out[key] = str(v, 2000);
  }
  inner.forEach((v) => flatten(v, out, depth + 1));
  return out;
}

const NAMES = {
  id: ['leadid', 'rfiid', 'inquiryid', 'enquiryid', 'queryid', 'uniqueid', 'submissionid', 'entryid', 'id'],
  name: ['name', 'fullname', 'sendername', 'customername', 'username', 'contactname', 'contactperson', 'buyername', 'yourname', 'leadname'],
  phone: ['mobile', 'mobileno', 'mobilenumber', 'sendermobile', 'sendermobileno', 'customermobile', 'usermobile', 'contactnumber', 'contactno', 'phone', 'phoneno', 'phonenumber', 'senderphone', 'landlinenumber', 'landline', 'whatsapp', 'whatsappnumber', 'yourphone'],
  email: ['email', 'emailid', 'emailaddress', 'senderemail', 'customeremail', 'useremail', 'youremail'],
  company: ['company', 'companyname', 'senderco', 'sendercompany', 'businessname', 'organization'],
  city: ['city', 'sendercity', 'customercity', 'cityname'],
  state: ['state', 'senderstate'],
  area: ['area', 'locality', 'location', 'brancharea', 'address', 'senderaddress'],
  product: ['productname', 'product', 'prodname', 'category', 'categoryname', 'service', 'servicename', 'requirement', 'subject', 'inquirysubject'],
  message: ['message', 'inquirymessage', 'description', 'comments', 'comment', 'remarks', 'query', 'details', 'yourmessage'],
  from: ['utmsource', 'campaign', 'utmcampaign'],
};
const pick = (flat, field) => { for (const k of NAMES[field]) if (flat[k]) return flat[k]; return ''; };

function readAny(data) {
  const f = flatten(data);
  const first = [f.firstname, f.lastname].filter(Boolean).join(' ');
  const from = pick(f, 'from');
  return {
    externalId: pick(f, 'id'),
    name: pick(f, 'name') || first,
    phone: pick(f, 'phone'), email: pick(f, 'email'), company: pick(f, 'company'),
    city: pick(f, 'city'), state: pick(f, 'state'), address: pick(f, 'area'),
    product: pick(f, 'product'), message: pick(f, 'message'),
    note: from ? `Came from ${from}` : '',
  };
}

const INDIAMART_KINDS = { W: 'Direct enquiry', B: 'Buy lead', P: 'Phone call', BIZ: 'Viewed your catalogue', WA: 'WhatsApp enquiry' };
function readIndiaMart(data) {
  const r = (Array.isArray(data?.RESPONSE) ? data.RESPONSE[0] : data?.RESPONSE) || data || {};
  return {
    externalId: str(r.UNIQUE_QUERY_ID),
    name: str(r.SENDER_NAME), phone: str(r.SENDER_MOBILE) || str(r.SENDER_PHONE), altPhone: str(r.SENDER_MOBILE_ALT) || str(r.SENDER_PHONE_ALT),
    email: str(r.SENDER_EMAIL) || str(r.SENDER_EMAIL_ALT), company: str(r.SENDER_COMPANY),
    city: str(r.SENDER_CITY), state: str(r.SENDER_STATE), address: str(r.SENDER_ADDRESS),
    product: str(r.QUERY_PRODUCT_NAME) || str(r.SUBJECT) || str(r.QUERY_MCAT_NAME), message: str(r.QUERY_MESSAGE, 1500),
    note: INDIAMART_KINDS[str(r.QUERY_TYPE)] || '',
  };
}

function readGoogle(data) {
  const col = {}; const extra = [];
  const KNOWN = ['FULL_NAME', 'FIRST_NAME', 'LAST_NAME', 'PHONE_NUMBER', 'WORK_PHONE', 'EMAIL', 'WORK_EMAIL', 'CITY', 'REGION', 'COMPANY_NAME', 'STREET_ADDRESS', 'PHONE_NUMBER_VERIFIED'];
  for (const c of Array.isArray(data?.user_column_data) ? data.user_column_data : []) {
    const id = str(c?.column_id); const v = str(c?.string_value);
    if (!v) continue;
    col[id] = v;
    if (!KNOWN.includes(id)) extra.push(`${str(c.column_name) || id}: ${v}`);
  }
  return {
    externalId: str(data?.lead_id),
    name: col.FULL_NAME || [col.FIRST_NAME, col.LAST_NAME].filter(Boolean).join(' '),
    phone: col.PHONE_NUMBER || col.WORK_PHONE || '', altPhone: col.PHONE_NUMBER ? col.WORK_PHONE || '' : '',
    email: col.EMAIL || col.WORK_EMAIL || '', company: col.COMPANY_NAME || '',
    city: col.CITY || '', state: col.REGION || '', address: col.STREET_ADDRESS || '',
    product: '', message: extra.join('. '), note: data?.campaign_id ? `Campaign ${str(data.campaign_id)}` : '',
    test: data?.is_test === true,
  };
}

/** A Meta lead after its answers have been fetched. */
function readMeta(data) {
  const flat = {}; const extra = [];
  const KNOWN = [...Object.values(NAMES).flat(), 'firstname', 'lastname', 'fullname'];
  let test = false;
  for (const f of Array.isArray(data?.field_data) ? data.field_data : []) {
    const v = str((f?.values || []).join(', '), 500);
    if (/^<test lead:/i.test(v)) test = true;
    const key = str(f?.name);
    flat[key] = v;
    if (v && !KNOWN.includes(key.toLowerCase().replace(/[^a-z0-9]/g, ''))) extra.push(`${key.replace(/_/g, ' ')}: ${v}`);
  }
  const read = readAny(flat);
  return {
    ...read, externalId: str(data?.id), test,
    message: [read.message, ...extra].filter(Boolean).join('. ').slice(0, 1500),
    source: data?.platform === 'ig' ? 'Instagram' : 'Facebook',
  };
}

const hasSecret = (c) => isEncrypted(c?.webhookSecret);

// kind: link   = the company sends enquiries to our private link
//       google = the same, with a key inside the message
//       meta   = Meta tells us a lead exists and we fetch it
//       pull   = we ask the company every few minutes
const LEAD_SOURCES = {
  INDIAMART_LEADS: { slug: 'indiamart', source: 'IndiaMart', title: 'IndiaMART', desc: 'Buyer enquiries, calls and buy leads, the moment they arrive.', kind: 'link', read: readIndiaMart, ready: hasSecret },
  TRADEINDIA: { slug: 'tradeindia', source: 'TradeIndia', title: 'TradeIndia', desc: 'Checks your TradeIndia inquiries every 15 minutes.', kind: 'pull', read: readAny, ready: (c) => Boolean(c?.userId && c?.profileId && isEncrypted(c?.apiKey)) },
  JUSTDIAL: { slug: 'justdial', source: 'Justdial', title: 'Justdial', desc: 'Enquiries sent by Justdial to your private link.', kind: 'link', read: readAny, ready: hasSecret },
  SULEKHA: { slug: 'sulekha', source: 'Sulekha', title: 'Sulekha', desc: 'Enquiries sent by Sulekha to your private link.', kind: 'link', read: readAny, ready: hasSecret },
  FACEBOOK_LEAD_ADS: { slug: 'meta', source: 'Facebook', title: 'Meta Lead Ads', desc: 'People who fill your Facebook and Instagram lead forms.', kind: 'meta', read: readMeta, ready: (c) => Boolean(hasSecret(c) && c?.pageId && isEncrypted(c?.accessToken) && isEncrypted(c?.appSecret)) },
  GOOGLE_ADS: { slug: 'google', source: 'Google Ads', title: 'Google and YouTube Ads', desc: 'People who fill the lead form on your Google or YouTube ads.', kind: 'google', read: readGoogle, ready: hasSecret },
  WEBSITE: { slug: 'website', source: 'Website', title: 'Website form', desc: 'Enquiries from the contact form on your website.', kind: 'link', read: readAny, ready: hasSecret },
};
const bySlug = (slug) => Object.keys(LEAD_SOURCES).find((p) => LEAD_SOURCES[p].slug === slug) || null;

/** What is at "contact.mobile" or "items.0.name" in what was sent. */
const at = (data, path) => String(path || '').split('.').reduce((v, k) => (v && typeof v === 'object' && Object.hasOwn(v, k) ? v[k] : undefined), data);
/** Every value in a message with its path, so an admin can pick which one is the phone number. */
function pathsOf(data, prefix = '', out = [], depth = 0) {
  if (!data || typeof data !== 'object' || depth > 5) return out;
  for (const [k, v] of Object.entries(data)) {
    if (out.length >= 80) break;
    if (k.includes('.')) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') pathsOf(v, path, out, depth + 1);
    else if (str(v)) out.push({ path, value: str(v, 60) });
  }
  return out;
}
const MAPPABLE = ['name', 'phone', 'email', 'company', 'city', 'product', 'message'];
/** A source the admin made: their choice of fields first, then the usual names. */
const customSource = (c) => ({
  title: c.name, source: c.name, kind: 'link',
  read: (data) => {
    const read = readAny(data);
    for (const f of MAPPABLE) { const v = str(at(data, c.receive?.map?.[f]), f === 'message' ? 1500 : 300); if (v) read[f] = v; }
    return read;
  },
});

/** Indian numbers as 10 digits, the way the CRM stores them. Others keep their country code. */
function cleanPhone(v) {
  const s = str(v, 60).split(/[,/;]/)[0];
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 13 && d.startsWith('910')) return d.slice(3);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  if (d.length === 10) return d;
  return d.length >= 7 && d.length <= 15 ? `+${d}` : '';
}
const cleanEmail = (v) => { const e = str(v, 200).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''; };

/** An id for senders that give none: the same content on the same day is the same enquiry. */
const hashOf = (raw) => crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
const idFor = (raw) => `auto-${new Date().toISOString().slice(0, 10)}-${hashOf(raw)}`;

module.exports = { LEAD_SOURCES, MAPPABLE, customSource, pathsOf, bySlug, cleanPhone, cleanEmail, idFor, hashOf, str };
