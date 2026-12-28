/**
 * leadIntake.service.js
 * Turns saved enquiries into leads in Lead Pool Master.
 * Order matters: the enquiry is saved first, then the sender gets its "received", then the lead
 * is made. Anything interrupted is picked up again by the job at the bottom.
 */
const LeadIntake = require('./models/leadIntake.model');
const IntegrationRegistry = require('./models/integrationRegistry.model');
const Custom = require('./models/customIntegration.model');
const { LEAD_SOURCES, customSource, cleanPhone, cleanEmail, idFor, hashOf, str } = require('./leadSources');
const { fetchLead } = require('./metaLeads');
const { fetchInquiries } = require('./tradeIndia');
const { decrypt } = require('../../utils/secretBox');

const MIN = 60e3;
const LEASE = 2 * MIN;
const RETRY_AFTER = [1, 5, 30, 120, 360, 720, 1440].map((m) => m * MIN);
const PULL_EVERY = 15 * MIN;
const MAX_RAW = 60000;
const ALERT_TITLE = 'New leads in Lead Pool Master';
const UNREAD = 'An enquiry arrived without a phone or email the CRM could read. Open Recent enquiries.';

// Services that send something other than enquiries. Each has handle(row, data, doc).
const APPS = {
  RAZORPAY: { title: 'Razorpay', unread: 'A payment needs checking. Open Recent payments.', handle: (...a) => require('./razorpay.service').handle(...a) },
  OUTPERO: { title: 'Outpero', unread: 'A call result needs checking. Open Recent results.', handle: (...a) => require('./outpero.service').handle(...a) },
};
const customId = (provider) => (/^custom:[a-f\d]{24}$/.test(provider) ? provider.slice(7) : '');

/** The saved connection. One the admin built looks the same as a built-in one from here on. */
async function findSource(provider) {
  const id = customId(provider);
  if (!id) return IntegrationRegistry.findOne({ provider, tenantId: null });
  const c = await Custom.findById(id).lean();
  return c && { custom: c, status: c.receive?.on ? 'CONNECTED' : 'NOT_CONNECTED', isActive: c.isActive, config: { webhookSecret: c.receive?.secret }, state: c.state };
}
function setState(provider, state) {
  const set = { $set: Object.fromEntries(Object.entries(state).map(([k, v]) => [`state.${k}`, v])) };
  const id = customId(provider);
  return id ? Custom.updateOne({ _id: id }, set) : IntegrationRegistry.updateOne({ provider, tenantId: null }, set);
}

/** Saves one enquiry. Returns the new row, or null when this enquiry was already received. */
async function save(provider, data, { externalId, status = 'new' } = {}) {
  const raw = (typeof data === 'string' ? data : JSON.stringify(data)).slice(0, MAX_RAW);
  await LeadIntake.init(); // the unique index is what stops doubles
  try {
    return await LeadIntake.create({ provider, raw, status, externalId: str(externalId, 200) || idFor(raw), nextTryAt: new Date(Date.now() + LEASE) });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
}

const phoneMatch = (phone) => new RegExp(`${phone.replace('+', '').split('').join('\\D*')}\\D*$`);

async function alertPool(lead) {
  const User = require('../users/user.model');
  const Notification = require('../hr/notification.model');
  const what = lead.requirement?.type ? `, ${lead.requirement.type}` : '';
  const message = `Latest: ${lead.contactPerson} from ${lead.source}${what}. Assign it so someone calls soon.`.slice(0, 300);
  const people = await User.find({ role: { $in: ['ADMIN', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'] }, status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').limit(30).lean();
  // One unread alert an hour, kept up to date, instead of one for every lead.
  for (const p of people) {
    await Notification.findOneAndUpdate(
      { recipient: p._id, title: ALERT_TITLE, isRead: false, createdAt: { $gt: new Date(Date.now() - 60 * MIN) } },
      { $set: { message }, $setOnInsert: { type: 'System', link: '/telecrm/pool', priority: 'HIGH' } }, { upsert: true });
  }
}

// Many leads at once make one alert, and making leads never waits for it.
let latest = null;
let alerting = false;
async function tellPool(lead) {
  latest = lead;
  if (alerting) return;
  alerting = true;
  while (latest) {
    const next = latest;
    latest = null;
    await alertPool(next).catch((e) => console.error('[Lead sources] alert:', e.message));
    await new Promise((r) => setTimeout(r, 2000));
  }
  alerting = false;
}

async function alertUnread(title, message = UNREAD, what = 'an enquiry') {
  const User = require('../users/user.model');
  const Notification = require('../hr/notification.model');
  const people = await User.find({ role: 'ADMIN', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').limit(10).lean();
  for (const p of people) {
    await Notification.findOneAndUpdate({ recipient: p._id, title: `${title}: ${what} needs checking`, isRead: false },
      { $set: { message }, $setOnInsert: { type: 'System', link: '/settings/integrations', priority: 'HIGH' } }, { upsert: true });
  }
}

async function alertOwner(lead, source) {
  const Notification = require('../hr/notification.model');
  await Notification.create({ recipient: lead.assignedEmployee, type: 'System', priority: 'HIGH', link: '/telecrm/my-leads',
    title: `${lead.contactPerson} enquired again`.slice(0, 120), message: `New enquiry from ${source} on your lead ${lead.leadNumber}.` });
}

/** Makes the lead, or adds the enquiry to the lead this person already has. */
async function toLead(row, read, source) {
  const Lead = require('../telecrm/models/lead.model');
  const LeadActivity = require('../telecrm/models/leadActivity.model');
  const phone = cleanPhone(read.phone) || cleanPhone(read.altPhone);
  const alt = cleanPhone(read.altPhone);
  const email = cleanEmail(read.email);
  if (!phone && !email) return { status: 'check', why: 'No phone number or email found in it.' };
  if (/^(\d)\1{9}$/.test(phone)) return { status: 'test', why: 'Sample enquiry, not added.' };

  const done = await Lead.findOne({ enquiryRefs: row._id }).select('_id').lean();
  if (done) return { status: 'added', lead: done._id };

  const words = [read.note, read.product && `Wants: ${read.product}`, read.message].filter(Boolean).join('. ').slice(0, 1800);
  const entry = { type: 'ENQUIRY', title: `Enquiry from ${source}`, description: words || 'No details given.', performedByName: source };
  const either = [phone && { phone: phoneMatch(phone) }, phone && { alternatePhone: phoneMatch(phone) }, !phone && { email }].filter(Boolean);
  let known = await Lead.findOne({ $or: either, isDeleted: { $ne: true } }).sort({ createdAt: -1 });
  // An email-only enquiry may later provide a phone. Upgrade that contact, but do
  // not merge two different phone contacts simply because they share an email.
  if (!known && phone && email) {
    known = await Lead.findOne({ email, $or: [{ phone: null }, { phone: '' }], isDeleted: { $ne: true } }).sort({ createdAt: -1 });
  }

  if (known) {
    const reopen = ['Lost', 'Not Interested'].includes(known.currentStatus);
    const set = { ...(words && { lastRemark: words }), ...(reopen && { currentStatus: 'New', queueCategory: 'New' }), ...(!known.email && email && { email }), ...(!known.phone && phone && { phone }), ...(!known.alternatePhone && alt && alt !== phone && { alternatePhone: alt }) };
    await Lead.updateOne({ _id: known._id }, { $push: { timeline: entry }, $addToSet: { enquiryRefs: row._id }, $set: set, $inc: { __v: 1 } });
    await LeadActivity.create({ leadId: known._id, performedByName: source, activityType: 'ENQUIRY', description: `${entry.title}. ${entry.description}` });
    if (known.assignedEmployee) await alertOwner(known, source); else tellPool({ ...known.toObject(), source });
    return { status: 'repeat', lead: known._id, why: `Added to ${known.leadNumber}, which this person already had.` };
  }

  const Prospect = require('../sales/prospects/prospect.model');
  const old = phone && await Prospect.findOne({ phone: phoneMatch(phone), isDeleted: { $ne: true } }).select('name').lean();
  const lead = await Lead.create({
    leadNumber: await require('../telecrm/services/lead.service').generateLeadNumber(),
    contactPerson: str(read.name, 120) || 'Name not given', companyName: str(read.company, 200) || undefined,
    phone: phone || undefined, alternatePhone: alt && alt !== phone ? alt : undefined, email: email || undefined,
    address: str(read.address) || undefined, city: str(read.city, 100) || undefined, state: str(read.state, 100) || undefined,
    source, priority: 'High', assignedEmployee: null, enquiryRefs: [row._id],
    requirement: { type: str(read.product, 200) || undefined, location: str(read.city, 100) || undefined },
    lastRemark: [old && `Already a prospect: ${old.name || 'same number'}`, words].filter(Boolean).join('. ') || undefined,
    timeline: [entry],
  });
  await LeadActivity.create({ leadId: lead._id, performedByName: source, activityType: 'CREATED', description: `Created lead ${lead.leadNumber} from ${source}` });
  tellPool(lead);
  require('./outbox.service').announce('LEAD_ADDED', lead.toObject());
  return { status: 'added', lead: lead._id };
}

// One at a time, so two enquiries from the same person at the same moment make one lead.
let line = Promise.resolve();
const inTurn = (fn) => { const run = line.then(fn); line = run.catch(() => {}); return run; };

async function work(row) {
  const provider = row.provider;
  const app = APPS[provider];
  let spec = LEAD_SOURCES[provider] || app;
  let result;
  try {
    const doc = await findSource(provider);
    if (doc?.custom) spec = customSource(doc.custom);
    let data; try { data = JSON.parse(row.raw); } catch { data = null; }
    // Money that was paid is recorded even while Razorpay is switched off.
    if (!doc || !spec || (!doc.isActive && provider !== 'RAZORPAY')) result = { status: 'paused', why: 'Arrived while this source was off.' };
    else if (!data) result = { status: 'check', why: 'The CRM cannot read this format yet.' };
    else if (app) {
      const { told, ...rest } = await inTurn(() => app.handle(row, data, doc));
      result = rest;
      await setState(provider, { lastLeadAt: new Date(), ...(rest.status !== 'check' && { lastError: '' }) });
      if (rest.status === 'check') { await setState(provider, { unreadAt: new Date() }); if (!told) await alertUnread(app.title, app.unread, 'a message').catch(() => {}); }
    } else {
      if (spec.kind === 'meta' && !data.field_data) {
        const token = decrypt(doc.config?.accessToken);
        if (!token) throw new Error('The saved Meta token cannot be read. Save it again.');
        data = { ...await fetchLead(data.leadgen_id, token), leadgen_id: data.leadgen_id };
        await LeadIntake.updateOne({ _id: row._id }, { $set: { raw: JSON.stringify(data).slice(0, MAX_RAW) } });
      }
      const read = spec.read(data);
      result = { name: str(read.name, 120) };
      Object.assign(result, read.test ? { status: 'test', why: 'Test enquiry, not added.' } : await inTurn(() => toLead(row, read, read.source || spec.source)));
      if (['added', 'repeat'].includes(result.status)) await setState(provider, { lastLeadAt: new Date(), lastError: '' });
    }
    // Said out loud: a source whose enquiries cannot be read must never look healthy.
    if (result.status === 'check' && !app) {
      await setState(provider, { unreadAt: new Date() }); // stays until an admin opens Recent enquiries
      await alertUnread(spec.title).catch((e) => console.error('[Lead sources] alert:', e.message));
    }
  } catch (err) {
    const wait = RETRY_AFTER[row.tries];
    const why = String(err.message || 'Something went wrong.').slice(0, 300);
    console.error(`[Lead sources] ${provider} ${row._id}: ${err.name === 'Error' ? why : err.name}`);
    result = wait ? { status: 'retry', why, nextTryAt: new Date(Date.now() + wait) } : { status: 'check', why };
    await setState(provider, { lastError: why, lastErrorAt: new Date(), ...(!wait && { unreadAt: new Date() }) }).catch(() => {});
    if (!wait && spec) await alertUnread(spec.title, app?.unread, app ? 'a message' : undefined).catch(() => {});
  }
  await LeadIntake.updateOne({ _id: row._id }, { $set: { nextTryAt: null, why: '', ...result } });
  if (process.env.GMS_STAGING === '1' && process.env.GMS_VISTARA_ENABLED === '1' && provider === 'WEBSITE' && result.status === 'added') {
    await require('./stagingVistara.service').enqueue(row, result).catch(() => console.error('[Staging Vistara] Queue reservation failed; no automatic redial.'));
  }
}

/** Checks TradeIndia now. Throws with a plain reason; the date it has read up to moves only on success. */
async function pullTradeIndia() {
  const doc = await findSource('TRADEINDIA');
  const key = decrypt(doc?.config?.apiKey);
  if (!key) throw new Error('The saved TradeIndia key cannot be read. Save it again.');
  const now = new Date();
  const since = doc.state?.readTo ? new Date(new Date(doc.state.readTo).getTime() - 864e5) : new Date(now.getTime() - 864e5);
  const from = new Date(Math.max(since.getTime(), now.getTime() - 30 * 864e5));
  try {
    const rows = await fetchInquiries(doc.config, key, from, now);
    let added = 0;
    for (const r of rows) {
      // The same days are read again each time, so a row without an id is known by its content.
      const saved = await save('TRADEINDIA', r, { externalId: LEAD_SOURCES.TRADEINDIA.read(r).externalId || `row-${hashOf(JSON.stringify(r))}` });
      if (saved) { added += 1; await work(saved); }
    }
    await setState('TRADEINDIA', { readTo: now, lastCheckAt: now, lastError: '', nextPullAt: new Date(Date.now() + PULL_EVERY) });
    return { found: rows.length, added };
  } catch (err) {
    await setState('TRADEINDIA', { lastError: err.message, lastErrorAt: new Date(), nextPullAt: new Date(Date.now() + PULL_EVERY) });
    throw err;
  }
}

async function tick() {
  for (let i = 0; i < 20; i += 1) {
    const row = await LeadIntake.findOneAndUpdate({ status: { $in: ['new', 'retry'] }, nextTryAt: { $lte: new Date() } },
      { $set: { nextTryAt: new Date(Date.now() + LEASE) }, $inc: { tries: 1 } }, { sort: { nextTryAt: 1 }, returnDocument: 'after' });
    if (!row) break;
    await work(row);
  }
  await require('./razorpay.service').checkOpen().catch((err) => console.error('[Razorpay] check:', err.message));
  // Claiming the turn first means two servers never pull at the same time.
  const due = await IntegrationRegistry.findOneAndUpdate(
    { provider: 'TRADEINDIA', tenantId: null, status: 'CONNECTED', isActive: true, $or: [{ 'state.nextPullAt': null }, { 'state.nextPullAt': { $lte: new Date() } }] },
    { $set: { 'state.nextPullAt': new Date(Date.now() + PULL_EVERY) } });
  if (due) await pullTradeIndia().catch((err) => console.error('[Lead sources] TradeIndia:', err.message));
}

let timer = null;
function start() {
  if (timer) return;
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await tick(); } catch (err) { console.error('[Lead sources]', err.message); }
    busy = false;
  }, 15000);
  timer.unref?.();
}

module.exports = { UNREAD, APPS, phoneMatch, save, work, pullTradeIndia, findSource, setState, start, tick };
