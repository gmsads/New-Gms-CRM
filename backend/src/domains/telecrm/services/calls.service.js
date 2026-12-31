/**
 * calls.service.js
 * Company-number calls: start one, follow it, settle it, and route a client's call to the right person.
 *
 * Three things can say how a call ended: Exotel's message, the person's screen asking, and the
 * background check. All of them go through settle(), which counts only the first one.
 */
const { contactOf } = require('../../orders/orderOwner');
const mongoose = require('mongoose');
const LeadCall = require('../models/leadCall.model');
const Lead = require('../models/lead.model');
const LeadActivity = require('../models/leadActivity.model');
const Prospect = require('../../sales/prospects/prospect.model');
const Order = require('../../orders/order.model');
const User = require('../../users/user.model');
const Notification = require('../../hr/notification.model');
const exotel = require('./exotel.service');
const recordings = require('./callRecordings.service');
const { tenDigits, isMobile, measured, about, personSays, connected } = require('./callRules');
const { getAccessibleUserIds } = require('../../../utils/team.helper');
const { callScope, limitCalls, managesCalls, seesAll } = require('../../../utils/callScope');
const { decrypt } = require('../../../utils/secretBox');

const SEC = 1000; const MIN = 60 * SEC;
const WORKING = ['ACTIVE', 'PROBATION'];
const OUTSIDERS = ['AGENT', 'VENDOR', 'CLIENT']; // not our own staff, so they do not use the company number
const LIVE = { isDeleted: { $ne: true } };
const no = (message, statusCode = 400, code) => Object.assign(new Error(message), { statusCode, code });
const same = (a, b) => Boolean(a && b && String(a._id || a) === String(b._id || b));
const anyFormat = (ten) => new RegExp(`${ten.split('').join('\\D*')}\\D*$`);

// ── Whose number is it? ───────────────────────────────────────────────────────
/** Everything the CRM has for a number. The newest of each kind. */
async function whoIs(ten) {
  const phone = anyFormat(ten);
  const [lead, prospect, order] = await Promise.all([
    Lead.findOne({ ...LIVE, $or: [{ phone }, { alternatePhone: phone }] }).sort({ createdAt: -1 }).select('contactPerson companyName assignedEmployee createdBy currentStatus').lean(),
    Prospect.findOne({ ...LIVE, phone }).sort({ createdAt: -1 }).select('name company assignedTo createdBy').lean(),
    Order.findOne({ ...LIVE, 'clientSnapshot.phone': phone }).sort({ createdAt: -1 }).select('orderNumber clientSnapshot.name clientSnapshot.company salesExec handledBy createdBy').lean(),
  ]);
  return {
    lead, prospect, order, known: Boolean(lead || prospect || order),
    name: String(order?.clientSnapshot?.name || prospect?.name || lead?.contactPerson || '').slice(0, 150),
    company: String(order?.clientSnapshot?.company || prospect?.company || lead?.companyName || '').slice(0, 150),
    owner: lead?.assignedEmployee || prospect?.assignedTo || contactOf(order),
  };
}
/** 'staff' or 'vendor' when the number belongs to one of our own people, so nobody saves it as a lead. */
async function insider(ten) {
  const phone = anyFormat(ten);
  const Vendor = require('../../vendors/vendor.model');
  const [staff, vendor] = await Promise.all([User.exists({ phone }), Vendor.exists({ $or: [{ contactNumber: phone }, { alternateNumber: phone }] })]);
  return staff ? 'staff' : vendor ? 'vendor' : '';
}
async function maySee(user, who) {
  if (!who.known) return true;
  const ids = await getAccessibleUserIds(user);
  if (!ids) return true;
  const mine = new Set(ids.map(String));
  return [who.lead?.assignedEmployee, who.lead?.createdBy, who.prospect?.assignedTo, who.prospect?.createdBy, who.order?.salesExec, who.order?.handledBy, who.order?.createdBy].some((id) => id && mine.has(String(id)));
}
async function lookup(user, phone) {
  const ten = tenDigits(phone);
  if (!ten) return { valid: false };
  const who = await whoIs(ten);
  if (!who.known) return { valid: true, phone: ten, known: false, insider: await insider(ten) };
  if (!await maySee(user, who)) return { valid: true, phone: ten, known: true, hidden: true };
  const kind = who.order ? 'Client' : who.prospect ? 'Prospect' : 'Lead';
  return { valid: true, phone: ten, known: true, name: who.name, company: who.company, kind };
}

// ── What a screen gets ────────────────────────────────────────────────────────
function view(c, viewer) {
  const mine = same(c.callerId, viewer?._id);
  const hide = c.nameHidden && !(viewer && seesAll(viewer));
  return {
    id: String(c._id), phone: c.phone10 || c.calleePhone, name: hide ? '' : c.contactName || c.leadId?.contactPerson || '', company: hide ? '' : c.leadId?.companyName || c.companyName || '', hidden: Boolean(hide),
    direction: c.direction || 'Outbound', status: c.callStatus, connected: connected(c), problem: c.problem || '', live: Boolean(c.live), talking: Boolean(c.live && c.callLifecycleStage === 'Connected'),
    seconds: measured(c) ? c.durationSeconds || 0 : null, about: about(c), at: c.startTime || c.createdAt, by: c.callerId ? { id: String(c.callerId._id || c.callerId), name: c.callerName || c.callerId.name || '' } : null, mine,
    recording: recordings.fileOf(c) ? 'saved' : c.recordingState || '', leadId: c.leadId && !hide ? String(c.leadId._id || c.leadId) : null, prospectId: (!hide && c.prospectId) || null, orderId: (!hide && c.orderId) || null,
    outcome: c.businessDisposition || '', note: c.note || c.remarks || '', needsCallback: Boolean(c.needsCallback), calledBackAt: c.calledBackAt || null,
  };
}

// ── Our own address, for Exotel ───────────────────────────────────────────────
const apiBase = (doc) => String(process.env.PUBLIC_API_URL || doc?.config?.apiBase || '').replace(/\/$/, '');
const hook = (doc, name) => `${apiBase(doc)}/webhooks/apps/exotel/${decrypt(doc.config.hookSecret)}/${name}`;

/** What the call button needs to know. */
async function ready(user) {
  const doc = await exotel.find();
  const on = exotel.isReady(doc) && !OUTSIDERS.includes(user.role);
  const ids = await callScope(user);
  const [me, waiting] = await Promise.all([
    User.findById(user._id).select('phone').lean(),
    LeadCall.countDocuments(limitCalls({ needsCallback: true }, ids)),
  ]);
  return { company: on, myPhone: isMobile(tenDigits(me?.phone)) ? tenDigits(me.phone) : '', recorded: on && exotel.options(doc).record, waiting, manages: managesCalls(user) };
}

// ── Starting a call ───────────────────────────────────────────────────────────
async function start(user, body) {
  const doc = await exotel.find();
  if (OUTSIDERS.includes(user.role)) throw no('Company-number calls are for our own staff.', 403);
  if (!exotel.isReady(doc)) throw no('Company-number calling is not connected yet.', 409, 'NOT_CONNECTED');
  const to = tenDigits(body.phone);
  if (!to) throw no('Enter a 10-digit Indian phone number.');
  const me = await User.findById(user._id).select('phone name').lean();
  const from = tenDigits(me?.phone);
  if (!isMobile(from)) throw no('Your own mobile number is missing or wrong in your profile, so your phone cannot be rung. Ask HR to correct it.', 400, 'NO_PHONE');
  if (from === to) throw no('This is your own number.');
  if (to === tenDigits(doc.config.number)) throw no('This is the company number itself.');

  const before = await LeadCall.findOne({ callerId: user._id, direction: 'Outbound', live: true }).lean();
  if (before) {
    await sync(before, doc);
    if (await LeadCall.exists({ _id: before._id, live: true })) throw no('Your last call is still going on. End it first.', 409, 'BUSY');
  }

  const who = await whoIs(to);
  const seen = await maySee(user, who);
  await LeadCall.init(); // the "one live call" index is what stops a double press
  let row;
  try {
    row = await LeadCall.create({
      callerId: user._id, callerName: me.name, calleePhone: to, phone10: to, provider: 'Exotel', direction: 'Outbound', live: true, callStatus: 'Dialled', timeSource: 'provider', recordingExpected: exotel.options(doc).record,
      leadId: who.lead?._id, prospectId: who.prospect?._id, orderId: who.order?._id, contactName: who.name, companyName: who.company, nameHidden: !seen, leadStatusBefore: who.lead?.currentStatus,
      startTime: new Date(), callStartTime: new Date(), device: 'Company number',
    });
  } catch (err) {
    if (err.code === 11000) throw no('Your call is already starting.', 409, 'BUSY');
    throw err;
  }

  const r = await exotel.startCall(doc, { from, to, id: row._id, statusUrl: hook(doc, 'status'), messageUrl: `${apiBase(doc)}/audio/call-recorded.wav` });
  if (r.ok) {
    await LeadCall.updateOne({ _id: row._id, providerCallId: null }, { $set: { providerCallId: r.sid } });
    if (who.lead && seen) {
      await Lead.updateOne({ _id: who.lead._id }, [{ $set: { currentStatus: 'Calling', firstCalledAt: { $ifNull: ['$firstCalledAt', '$$NOW'] } } }], { updatePipeline: true });
    }
    await exotel.setState({ lastSentAt: new Date(), lastError: '' });
  } else {
    // An unsure call is no longer waited for, but a late message from Exotel still settles it.
    await LeadCall.updateOne({ _id: row._id, settledAt: null }, { $set: { live: false, callStatus: r.unsure ? 'Dialled' : 'Not Placed', callLifecycleStage: 'Failed', problem: r.why, endTime: new Date(), ...(!r.unsure && { settledAt: new Date() }) } });
    if (r.account) await exotel.setState({ lastError: r.why });
    if (!r.unsure) throw no(r.why, 502, 'REFUSED');
  }
  return view(await LeadCall.findById(row._id).lean(), user);
}

const MAX_AWAY = 4 * 3600;
const isRef = (v) => typeof v === 'string' && /^[a-f\d]{32}$/.test(v);
const whole = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** How long the CRM was out of sight during an own-phone call. The first answer stays. */
async function saveAbout(user, id, { seconds, endedAgo }) {
  const c = await ownCall(user, id);
  const s = whole(seconds, MAX_AWAY); const ago = whole(endedAgo, MAX_AWAY);
  const passed = (Date.now() - new Date(c.startTime)) / SEC;
  if (!s || s < 5 || ago === null || s + ago > passed + 30) throw no('This time is not possible for this call.');
  if (c.timeSource === 'none' && !c.aboutSeconds) await LeadCall.updateOne({ _id: c._id, timeSource: 'none', aboutSeconds: null }, { $set: { aboutSeconds: s, aboutEndTime: new Date(Date.now() - ago * SEC) } });
  return view(await LeadCall.findById(c._id).lean(), user);
}

/** The phone app read the call from the phone's own call list. Works once for each call. */
async function phoneReport({ ref, phone, seconds, endedAgo }) {
  const s = whole(seconds, 24 * 3600); const ago = whole(endedAgo, 2 * 86400);
  if (!isRef(ref) || s === null || ago === null) throw no('This report is not complete.');
  const c = await LeadCall.findOne({ phoneRef: ref, startTime: { $gt: new Date(Date.now() - 2 * 86400 * SEC) } }).lean();
  // The CRM may not have saved the call yet, so the app tries a 404 again later.
  if (!c || c.phone10 !== tenDigits(phone)) throw no('This call was not found.', 404);
  if (c.phoneReportedAt) return;
  const end = new Date(Date.now() - ago * SEC);
  if (end < new Date(new Date(c.startTime) - 5 * MIN) || s > (end - new Date(c.startTime)) / SEC + 5 * 60) throw no('This time is not possible for this call.');
  const said = ['Connected', 'Dialled'].includes(c.callStatus) ? 'No Answer' : c.callStatus;
  await LeadCall.updateOne({ _id: c._id, phoneReportedAt: null }, { $set: {
    phoneReportedAt: new Date(), provider: 'Android Companion', timeSource: 'phone', durationSeconds: s, talkDuration: s, endTime: end, callEndTime: end, callStatus: s ? 'Connected' : said,
    ...(s && { callConnectTime: new Date(end - s * SEC), connectedTime: new Date(end - s * SEC) }), ...(c.callLifecycleStage !== 'Disposed' && { callLifecycleStage: s ? 'Completed' : 'No Answer' }),
  } });
}

/** A call made from the person's own phone. Nothing measures it, so only the fact is kept. */
async function logOwnPhone(user, { phone, lead, ref, ago }) {
  const ten = tenDigits(phone);
  // Saved late when the network was gone during the call.
  const at = new Date(Date.now() - (Number.isFinite(ago) && ago > 0 ? Math.min(ago, MAX_AWAY) : 0) * SEC);
  const who = ten ? await whoIs(ten) : null;
  const call = await LeadCall.create({
    leadId: lead?._id || who?.lead?._id, prospectId: who?.prospect?._id, orderId: who?.order?._id, callerId: user._id, callerName: user.name || 'Executive',
    calleePhone: String(phone || '').slice(0, 30) || 'No phone number', phone10: ten || undefined, contactName: who?.name || lead?.contactPerson, companyName: who?.company || lead?.companyName || lead?.contactPerson,
    nameHidden: Boolean(!lead && who && !await maySee(user, who)), provider: 'Own phone', callStatus: 'Dialled', timeSource: 'none', startTime: at, callStartTime: at, callLifecycleStage: 'Initiated',
    ...(ten && isRef(ref) && { phoneRef: ref }),
  });
  await clearMissed(ten, call.startTime, user._id);
  return call;
}

// ── How it ended ──────────────────────────────────────────────────────────────
function resultOf(call, r) {
  if (r.talk > 0) return { callStatus: 'Connected', callLifecycleStage: 'Completed' };
  if (call.direction === 'Inbound') return { callStatus: 'Missed', callLifecycleStage: 'Missed' };
  if (r.leg1 && r.leg1 !== 'completed' && r.leg1 !== 'null') return { callStatus: 'Not Placed', callLifecycleStage: 'Failed', problem: 'Your phone was not picked up, so the client was not called.' };
  const s = r.leg2 && r.leg2 !== 'completed' && r.leg2 !== 'null' ? r.leg2 : r.status;
  if (s === 'busy') return { callStatus: 'Busy', callLifecycleStage: 'Busy' };
  if (s === 'failed') return { callStatus: 'Not Reachable', callLifecycleStage: 'Failed' };
  return { callStatus: 'No Answer', callLifecycleStage: 'No Answer' };
}

async function settle(call, r, { by } = {}) {
  const now = new Date();
  const res = resultOf(call, r);
  const keep = call.callLifecycleStage === 'Disposed' ? { callLifecycleStage: 'Disposed' } : {}; // the form was already saved
  const times = { durationSeconds: r.talk || 0, talkDuration: r.talk || 0, timeSource: 'provider', ...(r.talk > 0 && { callConnectTime: new Date(now - r.talk * SEC), connectedTime: new Date(now - r.talk * SEC) }) };
  const wantsFile = r.talk > 0 && (r.recording || call.recordingExpected !== false);
  const file = wantsFile && !call.recordingState ? { recordingState: 'waiting', recordingTries: 0, recordingNextAt: new Date(now.getTime() + (r.recording ? 0 : MIN)), ...(r.recording && { recordingSource: r.recording }) } : {};
  const done = await LeadCall.findOneAndUpdate(
    { _id: call._id, settledAt: null },
    { $set: { ...times, ...res, ...keep, ...file, problem: res.problem || '', live: false, settledAt: now, endTime: now, callEndTime: now, ...(by && { callerId: by._id, callerName: by.name }), ...(res.callStatus === 'Missed' && { needsCallback: true }) } },
    { returnDocument: 'after' },
  ).lean();
  if (!done) {
    // Settled before. A later message may still know more: the talk time, or where the recording is.
    if (r.talk > 0) {
      await LeadCall.updateOne({ _id: call._id, durationSeconds: 0 }, { $set: { ...times, callStatus: 'Connected', problem: '', needsCallback: false, ...(by && { callerId: by._id, callerName: by.name }) } });
      if (r.recording) await LeadCall.updateOne({ _id: call._id, recordingKey: null }, { $set: { recordingState: 'waiting', recordingSource: r.recording, recordingNextAt: now } });
    }
    return null;
  }
  await after(done).catch((err) => console.error('[Calls] after a call:', err.message));
  if (file.recordingState) recordings.work(1).catch((err) => console.error('[Calls] recording:', err.message));
  return done;
}

const length = (s) => `${s >= 60 ? `${Math.floor(s / 60)} min ` : ''}${s % 60} sec`;
/** What follows from a finished call: the lead's history, pending call-backs, and alerts. */
async function after(c) {
  const inbound = c.direction === 'Inbound';
  const missed = inbound && c.callStatus === 'Missed';
  if (c.leadId) {
    // The call is over, so the lead no longer says "Calling". The after-call form can still change this.
    const now = c.callStatus === 'Not Placed' ? c.leadStatusBefore || 'New' : { Connected: 'Connected', Busy: 'Busy' }[c.callStatus] || 'Not Reachable';
    if (!inbound) await Lead.updateOne({ _id: c.leadId, currentStatus: 'Calling' }, { $set: { currentStatus: now } });
    if (c.callStatus !== 'Not Placed') {
      const title = missed ? 'Missed call from the client' : inbound ? 'Client called' : 'Called the client';
      const description = c.callStatus === 'Connected' ? `Talked for ${length(c.durationSeconds)}` : missed ? 'Nobody picked up' : c.callStatus;
      const by = c.callerId || undefined; const byName = c.callerName || 'Company number';
      await Lead.updateOne({ _id: c.leadId }, { $push: { timeline: { type: 'CALL', title, description, performedBy: by, performedByName: byName, timestamp: new Date() } } });
      await LeadActivity.create({ leadId: c.leadId, performedBy: by || null, performedByName: byName, activityType: 'CALL_COMPLETED', description: `${title}. ${description}`, metadata: { callId: c._id } });
    }
  }
  // Calling the person back, or answering their next call, clears their missed calls.
  if (!missed && c.callStatus !== 'Not Placed') await clearMissed(c.phone10, c.startTime, c.callerId);
  if (missed) {
    const people = c.offeredTo?.length ? c.offeredTo : (await User.find({ role: 'ADMIN', status: { $in: WORKING } }).select('_id').limit(5).lean()).map((u) => u._id);
    const who = (c.nameHidden ? [] : [c.contactName, c.companyName]).filter(Boolean).join(', ') || c.phone10 || 'A client';
    await Notification.insertMany(people.map((recipient) => ({ recipient, type: 'System', priority: 'HIGH', link: '/calls?tab=missed', title: 'Missed call', message: `${who} called and nobody picked up. Call them back.`.slice(0, 300) })));
  }
}
const clearMissed = (phone10, since, by) => (phone10 ? LeadCall.updateMany({ phone10, needsCallback: true, startTime: { $lte: since } }, { $set: { needsCallback: false, calledBackAt: new Date(), calledBackBy: by } }) : null);

/** Asks Exotel about one call and settles it when it has ended. */
async function sync(call, doc) {
  doc = doc || await exotel.find();
  const age = Date.now() - new Date(call.startTime).getTime();
  const lost = age > (exotel.MAX_CALL_SECONDS + 600) * SEC;
  const r = call.providerCallId ? await exotel.callDetails(doc, call.providerCallId) : null;
  const guess = { status: 'no-answer', talk: 0 };
  if (!r) { if (lost) await settle(call, guess); return; }
  if (r.gone) { if (age > 10 * MIN) await settle(call, guess); return; }
  if (!r.final) { if (lost) await settle(call, guess); return; }
  // Just after the end, the talk time can be missing. Wait for it a little.
  if (r.talk === null && r.status === 'completed' && age < 20 * MIN) return;
  await settle(call, r, { by: call.direction === 'Inbound' && r.talk > 0 ? await answeredBy(call) : null });
}

/** For the person's screen, which asks every few seconds while a call is on. */
async function current(user, id) {
  if (!mongoose.isValidObjectId(id)) return null;
  const q = limitCalls({ _id: id }, await callScope(user));
  let c = await LeadCall.findOne(q).lean();
  if (c?.live && Date.now() - new Date(c.startTime) > 25 * SEC) {
    const mine = await LeadCall.findOneAndUpdate({ _id: c._id, live: true, $or: [{ checkedAt: null }, { checkedAt: { $lt: new Date(Date.now() - 12 * SEC) } }] }, { $set: { checkedAt: new Date() } }).lean();
    if (mine) { await sync(mine); c = await LeadCall.findOne(q).lean(); }
  }
  return c && view(c, user);
}

// ── Messages from Exotel ──────────────────────────────────────────────────────
const sidOf = (d) => (typeof d.CallSid === 'string' && /^[\w-]{8,100}$/.test(d.CallSid) ? d.CallSid : '');

async function onStatus(d) {
  const sid = sidOf(d);
  if (!sid) return;
  const ref = typeof d.CustomField === 'string' && /^[a-f\d]{24}$/i.test(d.CustomField) ? d.CustomField : '';
  // The message can arrive before the answer to our own request, so our number is tried as well.
  // The client's phone number is never used to guess which call it was.
  let call = await LeadCall.findOne({ provider: 'Exotel', providerCallId: sid }).lean();
  if (!call && ref) call = await LeadCall.findOneAndUpdate({ _id: ref, provider: 'Exotel', $or: [{ providerCallId: null }, { providerCallId: sid }] }, { $set: { providerCallId: sid } }, { returnDocument: 'after' }).lean();
  if (!call) return;
  await exotel.setState({ lastLeadAt: new Date() });
  if (typeof d.EventType === 'string' && d.EventType.toLowerCase() === 'answered') {
    await LeadCall.updateOne({ _id: call._id, live: true, callLifecycleStage: 'Initiated' }, { $set: { callLifecycleStage: 'Connected' } });
    return;
  }
  const r = exotel.readResult(d);
  if (!r.final) return;
  if (r.talk === null) { await sync(call); return; }
  await settle(call, r);
}

// ── A client calls the company number ─────────────────────────────────────────
/** Who should be rung: the last person who called them, else whoever looks after them, else the chosen people. */
async function ringWho(ten, who, doc) {
  const own = tenDigits(doc.config.number);
  const people = async (ids) => (await User.find({ _id: { $in: ids }, status: { $in: WORKING }, role: { $nin: OUTSIDERS } }).select('name phone role branch reportingManager').lean())
    .map((u) => ({ ...u, phone: tenDigits(u.phone) })).filter((u) => isMobile(u.phone) && u.phone !== ten && u.phone !== own)
    .sort((a, b) => ids.findIndex((x) => same(x, a)) - ids.findIndex((x) => same(x, b)));
  const last = ten && await LeadCall.findOne({ phone10: ten, callerId: { $ne: null }, callStatus: { $ne: 'Not Placed' } }).sort({ startTime: -1 }).select('callerId').lean();
  for (const ids of [last && [last.callerId], who?.owner && [who.owner], exotel.options(doc).backup]) {
    const found = ids?.length ? await people(ids) : [];
    if (found.length) return found;
  }
  return [];
}

async function onIncoming(d, doc) {
  const sid = sidOf(d);
  const ten = tenDigits(d.CallFrom || d.From);
  const who = ten ? await whoIs(ten) : null;
  const ring = await ringWho(ten, who, doc);
  if (sid) {
    await LeadCall.init();
    await LeadCall.updateOne({ provider: 'Exotel', providerCallId: sid }, {
      $setOnInsert: {
        direction: 'Inbound', live: true, callStatus: 'Dialled', timeSource: 'provider', recordingExpected: exotel.options(doc).record, calleePhone: ten || 'Hidden number', phone10: ten || undefined, startTime: new Date(), callStartTime: new Date(), device: 'Company number',
        leadId: who?.lead?._id, prospectId: who?.prospect?._id, orderId: who?.order?._id, contactName: who?.name || '', companyName: who?.company || '', nameHidden: Boolean(who?.known && ring.length && !await maySee(ring[0], who)),
      },
      $set: { offeredTo: ring.map((u) => u._id) },
    }, { upsert: true, setDefaultsOnInsert: true });
  }
  const o = exotel.options(doc);
  return {
    fetch_after_attempt: false,
    destination: { numbers: ring.map((u) => `+91${u.phone}`) },
    record: Boolean(o.record), recording_channels: 'single', max_ringing_duration: 30, max_conversation_duration: exotel.MAX_CALL_SECONDS,
    music_on_hold: { type: 'operator_tone' },
    ...(o.record && o.announce && { start_call_playback: { playback_to: 'both', type: 'text', value: 'Hello. This call is being recorded.' } }),
  };
}

async function answeredBy(call, phone) {
  const people = await User.find({ _id: { $in: call.offeredTo || [] } }).select('name phone').lean();
  const ten = tenDigits(phone);
  return people.find((u) => ten && tenDigits(u.phone) === ten) || (people.length === 1 ? people[0] : null);
}

/** The end of a client's call. Says whether somebody answered; the exact talk time is then asked for. */
async function onIncomingEnded(d) {
  const sid = sidOf(d);
  const call = sid && await LeadCall.findOne({ provider: 'Exotel', providerCallId: sid, direction: 'Inbound' }).lean();
  if (!call) return;
  await exotel.setState({ lastLeadAt: new Date() });
  const type = String(d.CallType || '').toLowerCase();
  if (['incomplete', 'client-hangup', 'call-attempt', 'voicemail'].includes(type) && String(d.DialCallStatus || '').toLowerCase() !== 'completed') { await settle(call, { status: 'no-answer', talk: 0 }); return; }
  const by = await answeredBy(call, d.DialWhomNumber);
  if (by && !call.callerId) await LeadCall.updateOne({ _id: call._id, callerId: null }, { $set: { callerId: by._id, callerName: by.name } });
  await sync({ ...call, callerId: by?._id });
}

// ── Notes and call-backs ──────────────────────────────────────────────────────
const SAID = ['Connected', 'No Answer', 'Busy', 'Not Reachable', 'Wrong Number'];
// The same answers as the lead's form: [label, picked up, extra flags]
const OUTCOMES = {
  Interested: ['Interested', true, { interested: true }], Quotation: ['Wants a quote', true, { interested: true, needQuotation: true }], Meeting: ['Meeting / visit', true, { interested: true, needMeeting: true }],
  'Call Back': ['Call back later', true], 'Not Interested': ['Not interested', true],
  'No Answer': ['No answer', false], Busy: ['Busy', false], 'Switched Off': ['Switched off', false], 'Not Reachable': ['Not reachable', false], 'Wrong Number': ['Wrong number', false],
};
const SELLERS = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'BRANCH_HEAD', 'BRANCH_MANAGER', 'ADMIN', 'MD_CEO', 'COO'];
const sells = (user) => SELLERS.includes(user.role) || Boolean(user.permissions?.some((p) => p.key === 'TELESALES_LEADS'));
const ownCall = async (user, id) => {
  const c = mongoose.isValidObjectId(id) && await LeadCall.findOne({ _id: id, callerId: user._id }).lean();
  if (!c) throw no('This call was not found.', 404);
  return c;
};
/** May this person change the record's owner fields: assigned to them (or their team), or made by them. */
async function owns(user, owner, maker, { onlyMe } = {}) {
  const ids = onlyMe ? [String(user._id)] : await getAccessibleUserIds(user);
  return !ids || [owner, maker].some((x) => x && ids.map(String).includes(String(x)));
}

/**
 * What to ask after a call. ask: 'new' (nobody has this number: save it as a lead first),
 * 'lead' (the lead's own form), 'client' (the same answers for a prospect or client), 'short' (not a sales call).
 */
async function afterCall(user, id) {
  const c = await ownCall(user, id);
  const ten = c.phone10;
  const who = ten ? await whoIs(ten) : null;
  if (!who || !sells(user)) return { ask: 'short' };
  if (!who.known) return { ask: await insider(ten) ? 'short' : 'new' };
  if (!await maySee(user, who)) return { ask: 'client' };
  if (who.lead && !who.prospect && !who.order) {
    const onlyMe = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(user.role);
    const mine = await owns(user, who.lead.assignedEmployee, who.lead.createdBy, { onlyMe });
    if (mine && who.lead.currentStatus !== 'Converted') return { ask: 'lead', lead: await Lead.findById(who.lead._id).select('contactPerson companyName phone city requirement interestLevel currentStatus').lean() };
  }
  const p = who.prospect;
  return { ask: 'client', followUp: Boolean(p && await owns(user, p.assignedTo, p.createdBy)) };
}

/** A number nobody had: the person who called it saves it as a lead, and the call is tied to that lead. */
async function newLead(user, id, body) {
  const c = await ownCall(user, id);
  if (!sells(user)) throw no('Your role cannot add leads.', 403);
  if (!c.phone10) throw no('This is not a 10-digit Indian number.');
  const clean = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const contactPerson = clean(body.contactPerson, 120); const companyName = clean(body.companyName, 150); const city = clean(body.city, 80);
  if (!contactPerson) throw no('Enter the person’s name.');
  if ((await whoIs(c.phone10)).known) throw no('This number was just added to the CRM by someone.', 409, 'KNOWN');
  const _id = new mongoose.Types.ObjectId();
  // Tying the call first is what stops a double press from making two leads.
  const mine = await LeadCall.findOneAndUpdate({ _id: c._id, leadId: null }, { $set: { leadId: _id, contactName: contactPerson, companyName: companyName || contactPerson, nameHidden: false } });
  if (!mine) throw no('This call is already saved with a lead.', 409, 'KNOWN');
  try {
    const { requirementType } = body;
    const lead = await require('./lead.service').createLead({
      _id, contactPerson, companyName, city, phone: c.phone10, source: c.direction === 'Inbound' ? 'Other' : 'Cold Call', firstCalledAt: c.startTime,
      ...(clean(requirementType, 40) && { requirement: { type: clean(requirementType, 40) } }),
    }, user);
    return { _id: lead._id, contactPerson, companyName, phone: c.phone10, city, requirement: lead.requirement };
  } catch (err) {
    await LeadCall.updateOne({ _id: c._id }, { $unset: { leadId: 1, contactName: 1, companyName: 1 } });
    throw err.status ? no(err.message, err.status) : err;
  }
}

/** A note on the person's own call. For a call from their own phone, they also say how it went. */
async function saveNote(user, id, note, result, extra = {}) {
  if (extra.outcome) return saveOutcome(user, id, note, extra);
  const text = String(note || '').trim().slice(0, 1000);
  if (SAID.includes(result) && mongoose.isValidObjectId(id)) await LeadCall.updateOne({ _id: id, callerId: user._id, $or: [{ timeSource: 'none' }, ...(result === 'Connected' ? [] : [{ timeSource: 'phone', durationSeconds: 0 }])] }, { $set: { callStatus: result, callLifecycleStage: 'Completed' } });
  const c = mongoose.isValidObjectId(id) && await LeadCall.findOneAndUpdate({ _id: id, callerId: user._id }, { $set: { note: text } }, { returnDocument: 'after' }).lean();
  if (!c) throw no('This call was not found.', 404);
  return view(c, user);
}
/** The answers after a call to a prospect or client. The prospect's own history and next follow-up are kept too. */
async function saveOutcome(user, id, note, { outcome, followupDate, followupTime }) {
  const rule = Object.hasOwn(OUTCOMES, outcome) && OUTCOMES[outcome];
  if (!rule) throw no('Pick what happened on the call.');
  const text = String(note || '').trim().slice(0, 1000);
  const c = await ownCall(user, id);
  let when = null;
  if (followupDate) {
    when = new Date(`${followupDate}T${followupTime || '10:00'}:00+05:30`);
    if (Number.isNaN(when.getTime())) throw no('The follow-up date is not valid.');
    if (when < new Date(Date.now() - 5 * MIN)) throw no('The follow-up time has already passed.');
  }
  const [label, pickedUp, flags = {}] = rule;
  const saved = await LeadCall.findOneAndUpdate({ _id: c._id, callerId: user._id }, { $set: {
    note: text, businessDisposition: label, interested: false, needMeeting: false, needQuotation: false, ...flags, callLifecycleStage: 'Disposed', 'stageTimestamps.disposedAt': new Date(),
    // The calling company measured its own calls, so only an own-phone call takes the person's word for it.
    ...(c.timeSource === 'none' && { callStatus: pickedUp ? 'Connected' : outcome, endTime: new Date() }),
    ...(c.timeSource === 'phone' && personSays(c) && !pickedUp && { callStatus: outcome }),
  } }, { returnDocument: 'after' }).lean();
  const p = c.prospectId && await Prospect.findOne({ _id: c.prospectId, ...LIVE }).select('assignedTo createdBy').lean();
  if (p && await owns(user, p.assignedTo, p.createdBy)) {
    const line = `Call: ${label}${text ? `. ${text}` : ''}`;
    await Prospect.updateOne({ _id: p._id }, { $push: { interactions: { type: 'Call', notes: line, date: new Date() } }, $set: { lastInteraction: new Date(), lastInteractionNote: line, updatedBy: user._id, ...(when && { nextFollowUpDate: when, nextAction: 'Call Back' }) } });
  }
  return view(saved, user);
}
async function dismissMissed(user, id) {
  const q = limitCalls({ _id: mongoose.isValidObjectId(id) ? id : null, needsCallback: true }, await callScope(user));
  const c = await LeadCall.findOneAndUpdate(q, { $set: { needsCallback: false, calledBackAt: new Date(), calledBackBy: user._id } }, { returnDocument: 'after' }).lean();
  if (!c) throw no('This missed call was not found.', 404);
  return view(c, user);
}

// ── Background check, for messages that never came ────────────────────────────
let busy = false;
async function sweep() {
  if (busy) return;
  busy = true;
  try {
    const doc = await exotel.find();
    if (!exotel.keysOf(doc)) return;
    for (let i = 0; i < 20; i += 1) {
      const c = await LeadCall.findOneAndUpdate(
        { live: true, provider: 'Exotel', startTime: { $lt: new Date(Date.now() - 2 * MIN) }, $or: [{ checkedAt: null }, { checkedAt: { $lt: new Date(Date.now() - 50 * SEC) } }] },
        { $set: { checkedAt: new Date() } }, { sort: { checkedAt: 1 } },
      ).lean();
      if (!c) break;
      await sync(c, doc);
    }
    await recordings.work();
  } catch (err) { console.error('[Calls] background check:', err.message); } finally { busy = false; }
}
function startWorker(every = Number(process.env.CALL_SWEEP_MS) || MIN) { setInterval(sweep, every).unref(); }

module.exports = { ready, lookup, start, logOwnPhone, saveAbout, phoneReport, current, view, onStatus, onIncoming, onIncomingEnded, saveNote, afterCall, newLead, dismissMissed, sweep, startWorker, clearMissed };
