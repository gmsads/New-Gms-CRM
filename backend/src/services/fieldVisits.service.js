// Field visits: the visits made (and planned) in a period with their photos and places, one visit's
// details, recording a visit, and turning a visit into a prospect.
// Who sees whose visits is the Field Tracking rule (fieldScope), because a visit shows a place and a photo.
const mongoose = require('mongoose');
const crypto = require('crypto');
const Visit = require('../domains/field/visits/visit.model');
const LocationPing = require('../domains/field/visits/locationPing.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const User = require('../domains/users/user.model');
const prospectWorkflow = require('./workflows/prospectWorkflow.service');
const fileStore = require('../utils/objectStorage');
const { getAccessibleUserIds } = require('../utils/team.helper');
const { fieldScope } = require('./fieldTracking.service');
const { OUTCOMES, NOT_MADE, madeBetween, isMade, visitDay, istKey, istStart } = require('../domains/field/visits/visitRules');

const DAY_MS = 864e5;
const MAX_DAYS = 366;
const MAX_VISITS = 500;
const NOT_CANCELLED = { $nin: ['Cancelled', 'Canceled'] };
const PEOPLE = 'name role profileImage phone';
const err = (status, message) => Object.assign(new Error(message), { status });
const same = (a, b) => Boolean(a && b && String(a) === String(b));
const idOf = (x) => x?._id || x;
const tidy = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const phone10 = (v) => String(v || '').replace(/\D/g, '').slice(-10);

const canSee = async (user, visit) => {
  if (same(idOf(visit.assignedTo), user._id) || same(idOf(visit.createdBy), user._id)) return true;
  const scope = await fieldScope(user);
  return !scope || scope.includes(String(idOf(visit.assignedTo)));
};

/** A place from the phone, or null when it is missing or impossible. */
const gpsOf = (b) => {
  if (b?.gpsLat == null || b?.gpsLng == null || b.gpsLat === '' || b.gpsLng === '') return null;
  const gpsLat = Number(b.gpsLat); const gpsLng = Number(b.gpsLng);
  if (!Number.isFinite(gpsLat) || !Number.isFinite(gpsLng) || Math.abs(gpsLat) > 90 || Math.abs(gpsLng) > 180 || (!gpsLat && !gpsLng)) return null;
  return { gpsLat, gpsLng };
};

async function savePhoto(photo) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(photo));
  const buffer = match && Buffer.from(match[1], 'base64');
  if (!buffer?.length) throw err(400, 'The visit photo could not be read. Take it again.');
  if (buffer.length > 5 * 1024 * 1024) throw err(413, 'The visit photo is larger than 5 MB.');
  return fileStore.saveBuffer(`visits/visit-${Date.now()}-${crypto.randomBytes(12).toString('hex')}.jpg`, buffer);
}

const pingFor = (visit, gps) => LocationPing.create({
  userId: visit.assignedTo, latitude: gps.gpsLat, longitude: gps.gpsLng, timestamp: new Date(),
  status: 'At Client Site (Checked In)', locationName: visit.location || visit.businessName || 'Client', visitId: visit._id,
}).catch((e) => console.error('Visit place not added to the route:', e.message));

/** Save a new visit. One dated today is stamped with the time and the phone's place. */
exports.create = async (user, clean, raw) => {
  const body = { ...clean };
  // Only managers may add a visit for someone else, and only for their own people.
  if (!body.assignedTo) body.assignedTo = user._id;
  if (!same(body.assignedTo, user._id)) {
    const scope = await fieldScope(user);
    if (scope && !scope.includes(String(body.assignedTo))) throw err(403, 'You can only add visits for yourself or your team.');
  }
  const day = body.scheduledDate ? new Date(body.scheduledDate) : new Date();
  if (Number.isNaN(day.getTime())) throw err(400, 'Choose the date of the visit.');
  body.scheduledDate = day;
  const gps = gpsOf(raw);
  if (raw.photo) body.mediaUploads = [await savePhoto(raw.photo)];
  const today = istKey(day) === istKey(new Date());
  // A visit entered later for an earlier day keeps where it was saved from, but no visit time.
  if (OUTCOMES.includes(body.status) && istKey(day) <= istKey(new Date())) body.checkIn = { ...(today && { time: new Date() }), ...gps };
  const visit = await new Visit({ ...body, createdBy: user._id }).save();
  if (gps && today && body.checkIn) await pingFor(visit, gps);
  return visit;
};

/** A planned visit has now been made: photo, place and outcome. */
exports.record = async (user, id, raw) => {
  const visit = mongoose.isValidObjectId(id) ? await Visit.findById(id) : null;
  if (!visit) throw err(404, 'This visit was not found.');
  if (!same(visit.assignedTo, user._id) && !same(visit.createdBy, user._id)) throw err(403, 'Only the person making the visit can record it.');
  if (isMade(visit)) throw err(409, 'This visit is already recorded.');
  if (['Cancelled', 'Canceled'].includes(visit.status)) throw err(400, 'This visit was cancelled.');
  if (!OUTCOMES.includes(raw.status)) throw err(400, 'Choose how the visit went.');
  if (!raw.photo) throw err(400, 'Take a photo of the visit.');
  const gps = gpsOf(raw);
  const photo = await savePhoto(raw.photo);
  visit.status = raw.status;
  visit.checkIn = { time: new Date(), ...gps };
  visit.mediaUploads.push(photo);
  for (const [k, max] of [['clientName', 200], ['businessName', 200], ['phone', 20], ['purpose', 500], ['remark', 2000], ['location', 500]]) if (tidy(raw[k], max)) visit[k] = tidy(raw[k], max);
  const next = raw.followUpDate ? new Date(raw.followUpDate) : null;
  visit.followUpDate = next && !Number.isNaN(next.getTime()) ? next : undefined;
  await visit.save();
  if (gps) await pingFor(visit, gps);
  return visit;
};

/** One visit in the shape every screen uses. */
const shape = (v) => ({
  id: String(v._id),
  business: v.businessName || v.clientName || v.title || 'Visit', contact: v.clientName || '', phone: v.phone || '',
  place: v.location || '', purpose: v.purpose || '', remark: v.remark || v.completionNotes || v.notes || '',
  outcome: v.status || '', made: isMade(v), cancelled: ['Cancelled', 'Canceled'].includes(v.status),
  day: visitDay(v), time: v.checkIn?.time || v.checkOut?.time || null, slot: v.scheduledTimeSlot || '',
  savedAt: v.createdAt, savedLater: isMade(v) && !v.checkIn?.time && Boolean(v.createdAt) && istKey(v.createdAt) > istKey(visitDay(v)),
  lat: v.checkIn?.gpsLat ?? v.checkOut?.gpsLat ?? null, lng: v.checkIn?.gpsLng ?? v.checkOut?.gpsLng ?? null,
  photos: [...new Set([v.checkIn?.photo, ...(v.mediaUploads || []), v.checkOut?.photo].filter(Boolean))],
  followUpDate: v.followUpDate || null,
  person: v.assignedTo ? { id: String(idOf(v.assignedTo)), name: v.assignedTo.name || '', role: v.assignedTo.role || '', photo: v.assignedTo.profileImage || null } : null,
  prospectId: v.prospect ? String(idOf(v.prospect)) : null,
});

const KEY = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Visits between two India days (both included), newest first, with a count per person.
 * The counts and the list come from the same query, so they always agree.
 */
exports.list = async (user, q = {}) => {
  const today = istKey(new Date());
  let from = KEY.test(q.from || '') ? q.from : today;
  let to = KEY.test(q.to || '') ? q.to : from;
  if (from > to) [from, to] = [to, from];
  const start = istStart(from); const end = new Date(istStart(to).getTime() + DAY_MS);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw err(400, 'Choose a valid date.');
  if (end - start > MAX_DAYS * DAY_MS) throw err(400, 'Choose a period of one year or less.');

  const scope = await fieldScope(user);
  const person = q.person ? String(q.person) : '';
  if (person && !mongoose.isValidObjectId(person)) throw err(400, 'Choose a valid person.');
  if (person && scope && !scope.includes(person)) throw err(403, 'You can only see visits of your own team.');
  const oids = scope && scope.map((x) => new mongoose.Types.ObjectId(x));
  const mine = oids ? { assignedTo: { $in: oids } } : {};
  const only = person ? { assignedTo: new mongoose.Types.ObjectId(person) } : mine;

  const made = madeBetween(start, end);
  const [counts, visits, plannedRows, field] = await Promise.all([
    // Every person, whoever is picked, so the person list keeps its numbers.
    Visit.aggregate([{ $match: { ...mine, ...made } }, { $group: { _id: '$assignedTo', visits: { $sum: 1 }, prospects: { $sum: { $cond: [{ $gt: ['$prospect', null] }, 1, 0] } }, orders: { $sum: { $cond: [{ $eq: ['$status', 'order confirmed'] }, 1, 0] } } } }]),
    Visit.find({ ...only, ...made }).sort({ 'checkIn.time': -1, scheduledDate: -1, createdAt: -1 }).limit(q.brief ? 4 : MAX_VISITS).populate('assignedTo', PEOPLE).lean(),
    Visit.find({ ...only, scheduledDate: { $gte: start, $lt: end }, status: NOT_CANCELLED }).sort({ scheduledDate: 1 }).limit(MAX_VISITS).populate('assignedTo', PEOPLE).lean(),
    User.find({ role: 'FIELD_EXEC', status: { $nin: ['INACTIVE', 'SUSPENDED', 'TERMINATED'] }, ...(oids ? { _id: { $in: oids } } : {}) }).select(PEOPLE).lean(),
  ]);
  const planned = plannedRows.filter((v) => !isMade(v));
  const known = new Map(field.map((u) => [String(u._id), u]));
  const missing = counts.map((c) => c._id).filter((x) => x && !known.has(String(x)));
  if (missing.length) (await User.find({ _id: { $in: missing } }).select(PEOPLE).lean()).forEach((u) => known.set(String(u._id), u));
  const by = new Map(counts.map((c) => [String(c._id), c]));
  const people = [...known.values()].map((u) => {
    const c = by.get(String(u._id)) || {};
    return { id: String(u._id), name: u.name, role: u.role, photo: u.profileImage || null, visits: c.visits || 0, prospects: c.prospects || 0, orders: c.orders || 0 };
  }).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name));
  const counted = person ? counts.filter((c) => same(c._id, person)) : counts;
  const sum = (k) => counted.reduce((s, c) => s + c[k], 0);
  return {
    from, to, isToday: from === today && to === today, person: person || null,
    total: sum('visits'), prospects: sum('prospects'), orders: sum('orders'), planned: planned.length,
    people, visits: visits.map(shape), plannedVisits: q.brief ? [] : planned.map(shape), limited: !q.brief && sum('visits') > MAX_VISITS,
  };
};

// The CRM prospect with this number, however it was typed. Deleted ones too: their number is still taken.
const prospectByPhone = async (digits) => {
  if (digits.length !== 10) return null;
  const found = await Prospect.find({ phone: { $in: [digits, `91${digits}`, `+91${digits}`, `0${digits}`] }, isDeleted: { $in: [true, false, null] } })
    .setOptions({ includeDeleted: true }).select('name company phone assignedTo createdBy isDeleted').populate('assignedTo', 'name').lean();
  return found.find((p) => !p.isDeleted) || found[0] || null;
};
const canOpen = async (user, prospect) => {
  const ids = await getAccessibleUserIds(user);
  return !ids || ids.includes(String(idOf(prospect.assignedTo) || prospect.createdBy));
};

exports.detail = async (user, id) => {
  const v = mongoose.isValidObjectId(id) ? await Visit.findById(id).populate('assignedTo', PEOPLE).populate({ path: 'prospect', select: 'name company phone assignedTo createdBy', populate: { path: 'assignedTo', select: 'name' } }).lean() : null;
  if (!v || !(await canSee(user, v))) throw err(404, 'This visit was not found, or it belongs to someone outside your team.');
  const phone = phone10(v.phone);
  const [other, match] = await Promise.all([
    phone.length === 10 ? Visit.find({ _id: { $ne: v._id }, phone: { $in: [phone, `91${phone}`, `+91${phone}`, `0${phone}`] } }).sort({ scheduledDate: -1 }).limit(50).populate('assignedTo', PEOPLE).lean() : [],
    v.prospect ? null : prospectByPhone(phone),
  ]);
  const scope = await fieldScope(user);
  const seen = other.filter((x) => !scope || same(x.createdBy, user._id) || scope.includes(String(idOf(x.assignedTo))));
  const p = v.prospect || (match && !match.isDeleted ? match : null);
  const mine = same(idOf(v.assignedTo), user._id) || same(v.createdBy, user._id);
  return {
    ...shape(v),
    otherVisits: seen.slice(0, 10).map(shape),
    // Someone else's prospect: only that it exists and who has it, never their client's details.
    prospect: p ? { linked: Boolean(v.prospect), open: await canOpen(user, p), owner: p.assignedTo?.name || '', phone: phone10(p.phone), ...(await canOpen(user, p) ? { id: String(p._id), name: p.name, company: p.company || '', ownerId: String(idOf(p.assignedTo) || p.createdBy || '') } : {}) } : null,
    canRecord: mine && !isMade(v) && !['Cancelled', 'Canceled'].includes(v.status),
    canConvert: isMade(v) && !v.prospect && user.role !== 'HR',
  };
};

const PRIORITIES = ['Hot', 'Warm', 'Cold', 'Expected in next month'];

/** Turn a visit into a prospect, or join it to the prospect that already has this number. */
exports.convert = async (user, id, raw = {}, ctx = {}) => {
  const visit = mongoose.isValidObjectId(id) ? await Visit.findById(id).lean() : null;
  if (!visit || !(await canSee(user, visit))) throw err(404, 'This visit was not found, or it belongs to someone outside your team.');
  if (user.role === 'HR') throw err(403, 'HR can see visits but cannot make prospects from them.');
  if (visit.prospect) {
    if (await Prospect.findById(visit.prospect).select('_id').lean()) return { prospectId: String(visit.prospect), already: true };
    await Visit.updateOne({ _id: visit._id, prospect: visit.prospect }, { $unset: { prospect: 1, prospectAt: 1, prospectBy: 1 } }); // that prospect was deleted
  }
  if (!isMade(visit)) throw err(400, 'Record the visit first, then make it a prospect.');

  const name = tidy(raw.name ?? visit.clientName, 200) || tidy(visit.businessName, 200);
  const phone = phone10(raw.phone ?? visit.phone);
  if (!name) throw err(400, 'Enter the contact person.');
  if (!/^[6-9]\d{9}$/.test(phone)) throw err(400, 'Enter the 10-digit mobile number.');
  const next = raw.nextFollowUpDate ? new Date(raw.nextFollowUpDate) : null;
  if (next && Number.isNaN(next.getTime())) throw err(400, 'Choose a valid follow-up date.');

  // The person who made the visit keeps the client, even when a manager presses the button.
  const owner = visit.assignedTo || visit.createdBy || user._id;
  const note = [`Field visit on ${new Date(visitDay(visit)).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })}`, visit.location, tidy(raw.notes ?? visit.remark, 2000)].filter(Boolean).join('. ');
  const old = await prospectByPhone(phone);
  let prospectId; let joined = false;

  if (old && !old.isDeleted) {
    if (!same(idOf(old.assignedTo) || old.createdBy, owner) && !(await canOpen(user, old))) {
      throw err(409, `This client is already a prospect with ${old.assignedTo?.name || 'another executive'}. Ask your manager if it should move to you.`);
    }
    joined = true;
    prospectId = old._id;
  } else {
    if (old && !(await canOpen(user, old))) throw err(409, 'This number belongs to a deleted prospect of another team. Ask your admin to bring it back.');
    const [city, state] = String(visit.location || '').split(',').map((x) => x.trim());
    const service = tidy(raw.service, 500);
    const data = {
      name, phone, company: tidy(raw.company ?? visit.businessName, 200), email: tidy(raw.email, 200) || undefined,
      source: 'Field visit', stage: next ? 'Follow-up' : 'Prospect',
      priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'Warm',
      requirement: { service: service || visit.purpose || '', notes: tidy(raw.notes ?? visit.remark, 2000), location: visit.location || '' },
      billingAddress: { ...(city && !/\d/.test(city) && { city }), ...(state && !/\d/.test(state) && state !== 'India' && { state }) },
      ...(visit.checkIn?.gpsLat != null && { geoLocation: { lat: visit.checkIn.gpsLat, lng: visit.checkIn.gpsLng } }),
      ...(next && { nextFollowUpDate: next }), nextAction: next ? 'Follow Up' : 'Call Back',
      remarks: tidy(raw.notes ?? visit.remark, 2000), lastInteraction: new Date(), lastInteractionNote: note,
      interactions: [{ type: 'Field visit', date: visitDay(visit) || new Date(), notes: note }],
      assignedTo: owner,
    };
    try {
      // Credited to the person who made the visit; the log keeps who pressed the button.
      const made = await prospectWorkflow.importProspect({ ...data, createdBy: owner }, old?._id, user._id, ctx);
      prospectId = made._id;
    } catch (e) {
      if (e.code !== 11000) throw e;
      // Pressed twice, or added by hand at the same moment: use that one if it is the same person's.
      const now = await prospectByPhone(phone);
      if (!now || now.isDeleted || (!same(idOf(now.assignedTo), owner) && !(await canOpen(user, now)))) throw err(409, 'This number was just added as a prospect by someone else.');
      prospectId = now._id; joined = true;
    }
  }

  // Only the first of two presses links the visit and adds the note.
  const linked = await Visit.findOneAndUpdate({ _id: visit._id, prospect: null }, { prospect: prospectId, prospectAt: new Date(), prospectBy: user._id }, { returnDocument: 'after' }).lean();
  if (joined && linked) {
    await Prospect.updateOne({ _id: prospectId }, {
      $push: { interactions: { type: 'Field visit', date: visitDay(visit) || new Date(), notes: note } },
      $set: { lastInteraction: new Date(), lastInteractionNote: note, updatedBy: user._id, ...(next && { nextFollowUpDate: next }) },
    });
  }
  return { prospectId: String(prospectId), joined };
};

exports.canSee = canSee;
exports._internal = { shape, NOT_MADE };
