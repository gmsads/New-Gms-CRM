// Field Tracking: where each field person went on one IST day, built from the raw phone pings
// (LocationPing). Nothing here depends on the stops/segments the timeline engine saves.
//
// Phones send a ping about once a minute, but only while the CRM is open on the phone.
// So the day is split into:
//   stops   stayed within STOP_RADIUS_M for at least STOP_MIN_MINUTES
//   travel  moving between stops (distance = straight lines between good pings)
//   gaps    no ping for more than GAP_MINUTES (app closed, phone off, or no signal)
// Stops are named only from our own data: branch geofences, that day's appointments
// (gpsLocation) and visit check-ins. No outside geocoding: locations stay in-house.
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const LocationPing = require('../domains/field/visits/locationPing.model');
const Branch = require('../domains/hr/branch.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Visit = require('../domains/field/visits/visit.model');
const self = require('./selfAttendance.service');
const { getManagedUserIds } = require('../utils/team.helper');
const { DAY_MS } = require('./orderAttention');

const RULES = {
  MAX_ACCURACY_M: 150,    // pings less accurate than this are skipped (indoor wifi/cell fixes)
  MAX_SPEED_KMH: 120,     // a jump faster than this is a bad fix, not a trip
  GAP_MINUTES: 15,        // no ping for longer than this = "no location"
  STOP_RADIUS_M: 150,     // staying within this distance counts as one place
  STOP_MIN_MINUTES: 5,    // ...for at least this long
  PLACE_MATCH_M: 200,     // a stop this close to a known place takes its name
  LIVE_MINUTES: 10,       // last ping newer than this = live on the board
};
const TRACKED_ROLES = ['FIELD_EXEC', 'SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'BRANCH_HEAD', 'BRANCH_MANAGER'];
const ALL_ACCESS = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD', 'BRANCH_MANAGER', 'OPERATION_MANAGER', 'HR'];
const TEAM_LEADS = ['SALES_MANAGER', 'SR_SALES_MANAGER'];
const INACTIVE = ['INACTIVE', 'SUSPENDED', 'TERMINATED'];

const istStart = (key) => new Date(`${key}T00:00:00+05:30`);
const nextKey = (key) => new Date(istStart(key).getTime() + DAY_MS + 5.5 * 3600e3).toISOString().slice(0, 10);
const mins = (a, b) => Math.max(0, (new Date(b) - new Date(a)) / 60000);
const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

function metres(a, b) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Whose location, visits and visit photos this viewer may see: null = everyone, else a list of ids. */
async function fieldScope(viewer) {
  // Location is personal: only workforce roles see everyone, sales managers their own team,
  // and everyone else (accounts, design, executives...) only themselves. A role with wide data
  // access elsewhere (getManagedUserIds returns null) does not get everyone's location.
  if (ALL_ACCESS.includes(viewer.role)) return null;
  const managed = TEAM_LEADS.includes(viewer.role) ? await getManagedUserIds(viewer) : null;
  return [...new Set([...(managed || []), String(viewer._id)])];
}
exports.fieldScope = fieldScope;

/** People this viewer may track. */
async function trackablePeople(viewer) {
  const filter = { status: { $nin: INACTIVE }, role: { $in: TRACKED_ROLES } };
  const ids = await fieldScope(viewer);
  if (ids) filter._id = { $in: ids.map((x) => new mongoose.Types.ObjectId(x)) };
  return User.find(filter).select('name role profileImage phone').sort({ name: 1 }).limit(300).lean();
}

/** Good pings only: accurate enough, and no impossible jumps. */
function cleanPings(raw) {
  const out = [];
  raw.forEach((p) => {
    if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return;
    if (p.accuracy && p.accuracy > RULES.MAX_ACCURACY_M) return;
    const pt = { lat: p.latitude, lng: p.longitude, at: new Date(p.timestamp), battery: p.batteryLevel ?? null };
    const prev = out[out.length - 1];
    if (prev) {
      const dtH = (pt.at - prev.at) / 3600000;
      if (dtH <= 0) return; // duplicate time
      const km = metres(prev, pt) / 1000;
      if (dtH < 0.5 && km / dtH > RULES.MAX_SPEED_KMH) return;
    }
    out.push(pt);
  });
  return out;
}

/** Turn a day's good pings into stops, travel legs and gaps. */
function analyse(points) {
  const items = []; // stops, travel and gaps, in time order
  let i = 0;
  while (i < points.length) {
    // Grow a cluster from point i while points stay near its centre and there is no gap.
    let j = i;
    let cLat = points[i].lat; let cLng = points[i].lng; let n = 1;
    while (j + 1 < points.length) {
      const nx = points[j + 1];
      if (mins(points[j].at, nx.at) > RULES.GAP_MINUTES) break;
      if (metres({ lat: cLat, lng: cLng }, nx) > RULES.STOP_RADIUS_M) break;
      j += 1; n += 1;
      cLat += (nx.lat - cLat) / n; cLng += (nx.lng - cLng) / n;
    }
    if (mins(points[i].at, points[j].at) >= RULES.STOP_MIN_MINUTES) {
      items.push({ type: 'stop', from: points[i].at, to: points[j].at, lat: cLat, lng: cLng, startIdx: i, endIdx: j });
      i = j + 1;
    } else {
      items.push({ type: 'move', idx: i });
      i += 1;
    }
  }

  // Merge single moving points into travel legs, measure them, and insert gaps.
  const out = [];
  let leg = null;
  const closeLeg = () => { if (leg) { leg.minutes = round(mins(leg.from, leg.to)); leg.km = round(leg.m / 1000, 2); delete leg.m; out.push(leg); leg = null; } };
  let last = null; // last point already placed (end of a stop or a moving point)
  items.forEach((it) => {
    const first = it.type === 'stop' ? points[it.startIdx] : points[it.idx];
    if (last && mins(last.at, first.at) > RULES.GAP_MINUTES) {
      closeLeg();
      out.push({ type: 'gap', from: last.at, to: first.at, minutes: round(mins(last.at, first.at)), sameSpot: metres(last, first) <= RULES.STOP_RADIUS_M, fromPt: [last.lat, last.lng], toPt: [first.lat, first.lng] });
      last = null;
    }
    if (it.type === 'stop') {
      if (leg && last) { leg.m += metres(last, first); leg.to = first.at; leg.path.push([first.lat, first.lng]); }
      closeLeg();
      out.push({ type: 'stop', from: it.from, to: it.to, minutes: round(mins(it.from, it.to)), lat: round(it.lat, 6), lng: round(it.lng, 6) });
      last = points[it.endIdx];
    } else {
      const p = points[it.idx];
      if (!leg) leg = { type: 'travel', from: last ? last.at : p.at, to: p.at, m: 0, path: last ? [[last.lat, last.lng]] : [] };
      if (last) leg.m += metres(last, p);
      leg.to = p.at; leg.path.push([p.lat, p.lng]);
      last = p;
    }
  });
  closeLeg();
  // A "travel" leg of one point and no distance is just a stray fix next to a gap.
  return out.filter((x) => !(x.type === 'travel' && x.km === 0 && x.minutes === 0));
}

/** Known places for naming stops: branches, plus this person's appointments and visits that day. */
async function placesFor(userIds, start, end) {
  const [branches, appts, visits] = await Promise.all([
    Branch.find({}).select('name lat lng radiusMeters').lean(),
    Appointment.find({ isDeleted: { $ne: true }, date: { $gte: new Date(start.getTime() - DAY_MS), $lt: new Date(end.getTime() + DAY_MS) }, 'gpsLocation.latitude': { $ne: null }, $or: [{ assignedTo: { $in: userIds } }, { createdBy: { $in: userIds } }] })
      .select('businessName contactPerson venue gpsLocation assignedTo createdBy status').lean(),
    Visit.find({ assignedTo: { $in: userIds }, 'checkIn.time': { $gte: start, $lt: end }, 'checkIn.gpsLat': { $ne: null } })
      .select('businessName clientName title checkIn assignedTo status').lean(),
  ]);
  const office = branches.map((b) => ({ kind: 'office', name: b.name, lat: b.lat, lng: b.lng, radius: Math.max(b.radiusMeters || 200, RULES.PLACE_MATCH_M) }));
  const client = (uid) => [
    ...appts.filter((a) => String(a.assignedTo || a.createdBy) === String(uid)).map((a) => ({ kind: 'client', name: a.businessName || a.contactPerson || a.venue || 'Client', lat: a.gpsLocation.latitude, lng: a.gpsLocation.longitude, radius: RULES.PLACE_MATCH_M, ref: { type: 'appointment', id: String(a._id), status: a.status } })),
    ...visits.filter((v) => String(v.assignedTo) === String(uid)).map((v) => ({ kind: 'client', name: v.businessName || v.clientName || v.title || 'Client', lat: v.checkIn.gpsLat, lng: v.checkIn.gpsLng, radius: RULES.PLACE_MATCH_M, ref: { type: 'visit', id: String(v._id), status: v.status } })),
  ];
  return { office, client };
}

function nameStops(items, places) {
  items.filter((x) => x.type === 'stop').forEach((s) => {
    let best = null;
    [...places.client, ...places.office].forEach((pl) => {
      const d = metres(s, pl);
      if (d <= pl.radius && (!best || d < best.d)) best = { ...pl, d };
    });
    s.kind = best ? best.kind : 'unknown';
    s.name = best ? best.name : 'Unknown place';
    if (best?.ref) s.ref = best.ref;
  });
}

function summarise(points, items, isToday, now) {
  if (!points.length) return { tracked: false };
  const first = points[0]; const last = points[points.length - 1];
  const sum = (type, f = 'minutes') => items.filter((x) => x.type === type).reduce((s, x) => s + (x[f] || 0), 0);
  const stops = items.filter((x) => x.type === 'stop');
  const ageMin = mins(last.at, now);
  const lastItem = items[items.length - 1];
  let status = 'offline';
  if (isToday && ageMin <= RULES.LIVE_MINUTES) status = lastItem?.type === 'stop' ? 'stopped' : 'moving';
  return {
    tracked: true,
    firstSeen: first.at, lastSeen: last.at, lastAgeMinutes: round(ageMin),
    last: { lat: last.lat, lng: last.lng, battery: last.battery },
    status,
    at: status === 'stopped' ? { name: lastItem.name, kind: lastItem.kind, since: lastItem.from } : null,
    km: round(sum('travel', 'km'), 1),
    stops: stops.length,
    clientVisits: stops.filter((s) => s.kind === 'client').length,
    clientMinutes: round(stops.filter((s) => s.kind === 'client').reduce((s, x) => s + x.minutes, 0)),
    officeMinutes: round(stops.filter((s) => s.kind === 'office').reduce((s, x) => s + x.minutes, 0)),
    stopMinutes: round(sum('stop')),
    travelMinutes: round(sum('travel')),
    gapMinutes: round(sum('gap')),
    spanMinutes: round(mins(first.at, last.at)),
    pings: points.length,
  };
}

function dayWindow(dateKey, now) {
  const todayKey = self.dayKey(now);
  const key = /^\d{4}-\d{2}-\d{2}$/.test(dateKey || '') && dateKey <= todayKey ? dateKey : todayKey;
  return { key, isToday: key === todayKey, start: istStart(key), end: istStart(nextKey(key)) };
}

/** Board: everyone this viewer may track, with where they are now and today's totals. */
exports.getBoard = async (viewer, dateKey, now = new Date()) => {
  const { key, isToday, start, end } = dayWindow(dateKey, now);
  const people = await trackablePeople(viewer);
  if (!people.length) return { date: key, isToday, people: [], rules: RULES };
  const ids = people.map((p) => p._id);
  const [raw, places] = await Promise.all([
    LocationPing.find({ userId: { $in: ids }, timestamp: { $gte: start, $lt: end } })
      .select('userId latitude longitude accuracy timestamp batteryLevel').sort({ timestamp: 1 }).lean(),
    placesFor(ids, start, end),
  ]);
  const byUser = new Map();
  raw.forEach((p) => { const k = String(p.userId); if (!byUser.has(k)) byUser.set(k, []); byUser.get(k).push(p); });
  const rows = people.map((p) => {
    const points = cleanPings(byUser.get(String(p._id)) || []);
    const items = analyse(points);
    nameStops(items, { office: places.office, client: places.client(p._id) });
    return { id: String(p._id), name: p.name, role: p.role, photo: p.profileImage || null, ...summarise(points, items, isToday, now) };
  });
  const order = { moving: 0, stopped: 1, offline: 2 };
  rows.sort((a, b) => (a.tracked === b.tracked ? 0 : a.tracked ? -1 : 1) || order[a.status] - order[b.status] || (b.km || 0) - (a.km || 0) || a.name.localeCompare(b.name));
  return { date: key, isToday, people: rows, rules: RULES };
};

/** One person's day: route, stops, travel, gaps, and the day's planned client meetings. */
exports.getDay = async (viewer, userId, dateKey, now = new Date()) => {
  if (!mongoose.isValidObjectId(userId)) return { error: 400, message: 'Invalid employee.' };
  const people = await trackablePeople(viewer);
  const person = people.find((p) => String(p._id) === String(userId));
  if (!person) return { error: 403, message: 'You can only see location for yourself or your team.' };
  const { key, isToday, start, end } = dayWindow(dateKey, now);
  const uid = person._id;
  const [raw, places, planned] = await Promise.all([
    LocationPing.find({ userId: uid, timestamp: { $gte: start, $lt: end } }).select('latitude longitude accuracy timestamp batteryLevel').sort({ timestamp: 1 }).lean(),
    placesFor([uid], start, end),
    Appointment.find({ isDeleted: { $ne: true }, date: { $gte: start, $lt: end }, $or: [{ assignedTo: uid }, { assignedTo: null, createdBy: uid }] })
      .select('businessName contactPerson venue date time status gpsLocation').lean(),
  ]);
  const points = cleanPings(raw);
  const items = analyse(points);
  const pl = { office: places.office, client: places.client(uid) };
  nameStops(items, pl);
  // Visited = some stop that day was near where the meeting was logged (not just name-matched).
  const stops = items.filter((x) => x.type === 'stop');
  const visitedAt = (a) => (a.gpsLocation?.latitude
    ? stops.find((s) => metres(s, { lat: a.gpsLocation.latitude, lng: a.gpsLocation.longitude }) <= RULES.PLACE_MATCH_M) : null);
  return {
    date: key, isToday,
    person: { id: String(uid), name: person.name, role: person.role, photo: person.profileImage || null, phone: person.phone || null },
    summary: summarise(points, items, isToday, now),
    items,
    skipped: raw.length - points.length,
    planned: planned.map((a) => ({
      id: String(a._id), name: a.businessName || a.contactPerson || 'Client', venue: a.venue || '', time: a.time || '', status: a.status,
      located: Boolean(a.gpsLocation?.latitude),
      ...(() => { const s = visitedAt(a); return { visited: Boolean(s), arrived: s?.from || null, minutes: s?.minutes || 0 }; })(),
    })),
    offices: places.office.map((o) => ({ name: o.name, lat: o.lat, lng: o.lng })),
    rules: RULES,
  };
};

exports._internal = { cleanPings, analyse, metres, RULES };
