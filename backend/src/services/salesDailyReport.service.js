// Daily Sales Executive Report: what each salesperson did on one IST day.
// A summary row per person, plus a time-ordered timeline for one chosen person.
// Who may see whom follows the performance rules: management sees everyone, managers
// their team, executives only themselves (utils/performanceScope).
//
// Owners of each record, matching the rest of the app:
//   calls        LeadCall.callerId               orders     Order.salesExec
//   meetings     Appointment.assignedTo||createdBy payments  Order.paymentRecords.receivedBy
//   follow-ups   Followup.performedBy, else the prospect's assignedTo
//   quotations   Quotation.executive             prospects  Prospect.createdBy||assignedTo
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Order = require('../domains/orders/order.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Followup = require('../domains/sales/followups/followup.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const Visit = require('../domains/field/visits/visit.model');
const { madeBetween } = require('../domains/field/visits/visitRules');
const Attendance = require('../domains/hr/attendance.model');
const self = require('./selfAttendance.service');
const { performanceUserIds } = require('../utils/performanceScope');
const { CANCELLED, DAY_MS } = require('./orderAttention');
const { isLate, lateMinutes } = require('./lateness');
// Same rule as the performance score: a call counts as connected from this many seconds.
const CONNECTED_SECS = require('./performanceReport.service').RULES.connectedCallSeconds;

const SALES_ROLES = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'TELECALLER', 'TELE_SALES', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const INACTIVE = ['INACTIVE', 'SUSPENDED', 'TERMINATED'];
const LIVE = { isDeleted: { $ne: true } };
const APPT_MET = ['SALE_CONFIRMED', 'LOST', 'FOLLOWUP_REQUIRED'];
const APPT_CANCELLED = ['CANCELLED', 'CLIENT_NOT_AVAILABLE'];

const istStart = (key) => new Date(`${key}T00:00:00+05:30`);
const nextKey = (key) => new Date(istStart(key).getTime() + DAY_MS + 5.5 * 3600e3).toISOString().slice(0, 10);
// 'HH:mm' login/logout text on a day -> Date (IST). Records made without location check-in only have these.
const clockAt = (key, hhmm) => (/^\d{1,2}:\d{2}$/.test(hhmm || '') ? new Date(`${key}T${hhmm.padStart(5, '0')}:00+05:30`) : null);
const oid = (x) => new mongoose.Types.ObjectId(String(x));
const dayKeyOf = (d) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const by = (rows) => new Map(rows.map((r) => [String(r._id), r]));

// "10:30 AM" on an appointment's date -> a Date (IST); falls back to the date itself.
function apptTime(a) {
  const d = a.date ? new Date(a.date) : null;
  if (!d) return a.createdAt;
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(String(a.time || '').trim());
  if (!m) return d;
  let h = Number(m[1]) % 12; if ((m[3] || '').toUpperCase() === 'PM') h += 12; if (!m[3] && Number(m[1]) === 12) h = 12;
  const key = new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
  return new Date(`${key}T${String(h).padStart(2, '0')}:${m[2]}:00+05:30`);
}

/** People this viewer may see in the report: sales roles, in their scope. */
async function visibleSalesPeople(viewer) {
  const ids = await performanceUserIds(viewer);
  const filter = { status: { $nin: INACTIVE }, role: { $in: SALES_ROLES } };
  if (ids !== null) filter._id = { $in: ids.map(oid) };
  return User.find(filter).select('name role department profileImage').sort({ name: 1 }).limit(300).lean();
}

/**
 * What each person did between two moments, grouped per person (record owners as listed above).
 * Shared by the day report and the managers' Own / Team dashboard, so both count work the same way.
 */
async function activityRows(ids, start, end, now = new Date()) {
  const win = { $gte: start, $lt: end };
  const [calls, meetings, quotes, orders, cash, prospects, visits, fuDone, fuMissed] = await Promise.all([
    LeadCall.aggregate([
      { $match: { ...LIVE, callerId: { $in: ids }, startTime: win } },
      {
        $group: {
          _id: '$callerId', calls: { $sum: 1 },
          connected: { $sum: { $cond: [{ $gte: [{ $ifNull: ['$durationSeconds', 0] }, CONNECTED_SECS] }, 1, 0] } },
          talk: { $sum: { $ifNull: ['$durationSeconds', 0] } },
          interested: { $sum: { $cond: ['$interested', 1, 0] } },
          first: { $min: '$startTime' }, last: { $max: '$startTime' },
        },
      },
    ]),
    Appointment.aggregate([
      { $match: { ...LIVE, date: win } },
      { $addFields: { _owner: { $ifNull: ['$assignedTo', '$createdBy'] } } },
      { $match: { _owner: { $in: ids } } },
      {
        $group: {
          _id: '$_owner', meetings: { $sum: 1 },
          met: { $sum: { $cond: [{ $in: ['$status', APPT_MET] }, 1, 0] } },
          won: { $sum: { $cond: [{ $eq: ['$status', 'SALE_CONFIRMED'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $in: ['$status', APPT_CANCELLED] }, 1, 0] } },
        },
      },
    ]),
    Quotation.aggregate([
      { $match: { ...LIVE, executive: { $in: ids }, createdAt: win } },
      { $group: { _id: '$executive', quotations: { $sum: 1 }, quoteValue: { $sum: { $ifNull: ['$totalAmount', 0] } }, last: { $max: '$createdAt' } } },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, salesExec: { $in: ids }, status: { $nin: CANCELLED }, createdAt: win } },
      { $group: { _id: '$salesExec', orders: { $sum: 1 }, orderValue: { $sum: { $ifNull: ['$grandTotal', 0] } }, last: { $max: '$createdAt' } } },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, status: { $nin: CANCELLED }, 'paymentRecords.receivedAt': win } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': win, 'paymentRecords.receivedBy': { $in: ids }, 'paymentRecords.status': { $ne: 'Rejected' } } },
      { $group: { _id: '$paymentRecords.receivedBy', cash: { $sum: '$paymentRecords.amount' }, payments: { $sum: 1 } } },
    ]),
    Prospect.aggregate([
      { $match: { ...LIVE, createdAt: win } },
      { $addFields: { _owner: { $ifNull: ['$createdBy', '$assignedTo'] } } },
      { $match: { _owner: { $in: ids } } },
      { $group: { _id: '$_owner', prospects: { $sum: 1 }, hot: { $sum: { $cond: [{ $eq: ['$priority', 'Hot'] }, 1, 0] } } } },
    ]),
    Visit.aggregate([
      { $match: { assignedTo: { $in: ids }, ...madeBetween(start, end) } },
      { $group: { _id: '$assignedTo', visits: { $sum: 1 } } },
    ]),
    Followup.aggregate([
      { $match: { ...LIVE, status: 'Completed', completedAt: win } },
      { $lookup: { from: 'prospects', localField: 'prospect', foreignField: '_id', as: 'p', pipeline: [{ $project: { assignedTo: 1 } }] } },
      { $addFields: { _owner: { $ifNull: ['$performedBy', { $first: '$p.assignedTo' }] } } },
      { $match: { _owner: { $in: ids } } },
      { $group: { _id: '$_owner', followupsDone: { $sum: 1 } } },
    ]),
    // Due that day and not done: marked Missed, or still Scheduled once the day is over.
    Followup.aggregate([
      { $match: { ...LIVE, scheduledAt: { $gte: start, $lt: end < now ? end : now }, status: { $in: ['Missed', 'Scheduled'] } } },
      { $lookup: { from: 'prospects', localField: 'prospect', foreignField: '_id', as: 'p', pipeline: [{ $project: { assignedTo: 1 } }] } },
      { $addFields: { _owner: { $ifNull: ['$performedBy', { $first: '$p.assignedTo' }] } } },
      { $match: { _owner: { $in: ids } } },
      { $group: { _id: '$_owner', followupsMissed: { $sum: 1 } } },
    ]),
  ]);
  return { calls, meetings, quotes, orders, cash, prospects, visits, fuDone, fuMissed };
}

/**
 * @param {object} viewer   req.user
 * @param {string} dateKey  'YYYY-MM-DD' IST; defaults to today
 * @param {string} [employee] one person's id for the timeline
 */
exports.getSalesDailyReport = async (viewer, dateKey, employee, now = new Date()) => {
  const todayKey = self.dayKey(now);
  const key = /^\d{4}-\d{2}-\d{2}$/.test(dateKey || '') && dateKey <= todayKey ? dateKey : todayKey;
  const isToday = key === todayKey;
  const start = istStart(key);
  const end = istStart(nextKey(key));
  const win = { $gte: start, $lt: end };

  const people = await visibleSalesPeople(viewer);
  const ids = people.map((p) => p._id);
  const empty = { date: key, isToday, people: [], totals: null, person: null };
  if (!ids.length) return empty;

  const [att, { calls, meetings, quotes, orders, cash, prospects, visits, fuDone, fuMissed }] = await Promise.all([
    // Any time inside the IST day: self check-in stores 00:00 UTC, HR marking and the login flow other times.
    Attendance.find({ employee: { $in: ids }, date: win }).select('employee date status mode checkIn checkOut lateMinutes onTime loginTime logoutTime').sort({ date: 1 }).lean(),
    activityRows(ids, start, end, now),
  ]);

  const A = new Map(att.map((r) => [String(r.employee), r]));
  const C = by(calls); const M = by(meetings); const Q = by(quotes); const O = by(orders); const P = by(cash);
  const N = by(prospects); const V = by(visits); const FD = by(fuDone); const FM = by(fuMissed);

  const rows = people.map((p) => {
    const k = String(p._id);
    const a = A.get(k); const c = C.get(k) || {}; const m = M.get(k) || {}; const q = Q.get(k) || {};
    const o = O.get(k) || {}; const pay = P.get(k) || {}; const n = N.get(k) || {};
    let attendance = isToday ? 'NOT_IN' : 'ABSENT';
    if (a) {
      if (['LEAVE', 'HOLIDAY'].includes(a.status)) attendance = 'LEAVE';
      else if (a.status === 'ABSENT') attendance = 'ABSENT';
      else attendance = isLate(a) ? 'LATE' : 'PRESENT';
    }
    const row = {
      id: k, name: p.name, role: p.role, photo: p.profileImage || null,
      attendance, mode: a?.mode || null, lateMinutes: lateMinutes(a) || 0,
      checkIn: a?.checkIn?.at || clockAt(key, a?.loginTime), checkOut: a?.checkOut?.at || clockAt(key, a?.logoutTime),
      calls: c.calls || 0, connected: c.connected || 0, talkMinutes: Math.round((c.talk || 0) / 60), interested: c.interested || 0,
      firstCall: c.first || null, lastCall: c.last || null,
      meetings: m.meetings || 0, met: m.met || 0, won: m.won || 0, cancelled: m.cancelled || 0,
      visits: V.get(k)?.visits || 0,
      followupsDone: FD.get(k)?.followupsDone || 0, followupsMissed: FM.get(k)?.followupsMissed || 0,
      prospects: n.prospects || 0, hot: n.hot || 0,
      quotations: q.quotations || 0, quoteValue: q.quoteValue || 0,
      orders: o.orders || 0, orderValue: o.orderValue || 0,
      cash: pay.cash || 0, payments: pay.payments || 0,
    };
    // Flags a manager should see without reading every number.
    const flags = [];
    const worked = row.calls + row.visits + row.meetings + row.followupsDone + row.quotations + row.orders + row.prospects + row.payments;
    if (['PRESENT', 'LATE'].includes(attendance) && worked === 0) flags.push({ tone: 'bad', text: 'Checked in, no work logged' });
    if (attendance === 'LATE' && row.lateMinutes) flags.push({ tone: 'warn', text: `${row.lateMinutes} min late` });
    if (row.followupsMissed) flags.push({ tone: 'bad', text: `${row.followupsMissed} follow-up${row.followupsMissed === 1 ? '' : 's'} missed` });
    if (row.calls >= 10 && row.connected / row.calls < 0.25) flags.push({ tone: 'warn', text: 'Few calls connected' });
    if (row.orders) flags.push({ tone: 'good', text: `${row.orders} order${row.orders === 1 ? '' : 's'} booked` });
    row.flags = flags;
    row.worked = worked;
    return row;
  });
  rows.sort((x, y) => y.orderValue - x.orderValue || y.cash - x.cash || y.met - x.met || y.calls - x.calls || x.name.localeCompare(y.name));

  const sum = (f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
  const totals = {
    people: rows.length,
    present: rows.filter((r) => ['PRESENT', 'LATE'].includes(r.attendance)).length,
    active: rows.filter((r) => r.worked > 0).length,
    calls: sum('calls'), connected: sum('connected'), talkMinutes: sum('talkMinutes'),
    meetings: sum('meetings'), met: sum('met'), won: sum('won'),
    visits: sum('visits'),
    followupsDone: sum('followupsDone'), followupsMissed: sum('followupsMissed'),
    prospects: sum('prospects'), quotations: sum('quotations'), quoteValue: sum('quoteValue'),
    orders: sum('orders'), orderValue: sum('orderValue'), cash: sum('cash'),
  };

  // Timeline for one person (must be someone this viewer can see).
  let person = null;
  const pick = employee && rows.find((r) => r.id === String(employee));
  if (pick) person = { ...pick, timeline: await timelineFor(oid(pick.id), win, start, end, isToday ? now : end, A.get(pick.id)) };

  return { date: key, isToday, people: rows, totals, person };
};

async function timelineFor(uid, win, start, end, dueBefore, att) {
  const [calls, meetings, fuDone, fuMissed, quotes, orders, pays, prospects, visits] = await Promise.all([
    LeadCall.find({ ...LIVE, callerId: uid, startTime: win }).select('startTime callStatus durationSeconds interested needMeeting leadId').sort({ startTime: 1 }).limit(300)
      .populate('leadId', 'contactPerson companyName').lean(),
    Appointment.find({ ...LIVE, date: win, $or: [{ assignedTo: uid }, { assignedTo: null, createdBy: uid }, { assignedTo: { $exists: false }, createdBy: uid }] })
      .select('businessName contactPerson date time status venue meetingType remark assigneeRemark closingRemark createdAt').lean(),
    Followup.find({ ...LIVE, status: 'Completed', completedAt: win, performedBy: uid }).select('completedAt type outcome notes prospect').populate('prospect', 'name company').lean(),
    Followup.find({ ...LIVE, scheduledAt: { $gte: start, $lt: dueBefore }, status: { $in: ['Missed', 'Scheduled'] } })
      .select('scheduledAt type prospect performedBy').populate('prospect', 'name company assignedTo').limit(1000).lean(),
    Quotation.find({ ...LIVE, executive: uid, createdAt: win }).select('quotationId totalAmount status createdAt prospect').populate('prospect', 'name company').lean(),
    Order.find({ ...LIVE, salesExec: uid, status: { $nin: CANCELLED }, createdAt: win }).select('orderNumber grandTotal advancePaid createdAt clientSnapshot').lean(),
    Order.aggregate([
      { $match: { ...LIVE, status: { $nin: CANCELLED }, 'paymentRecords.receivedAt': win } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': win, 'paymentRecords.receivedBy': uid, 'paymentRecords.status': { $ne: 'Rejected' } } },
      { $project: { at: '$paymentRecords.receivedAt', amount: '$paymentRecords.amount', method: '$paymentRecords.method', status: '$paymentRecords.status', orderNumber: 1, client: { $ifNull: ['$clientSnapshot.company', '$clientSnapshot.name'] } } },
    ]),
    Prospect.find({ ...LIVE, createdAt: win, $or: [{ createdBy: uid }, { createdBy: null, assignedTo: uid }] }).select('name company priority createdAt service').lean(),
    Visit.find({ assignedTo: uid, ...madeBetween(start, end) }).select('businessName clientName location purpose remark status checkIn checkOut scheduledDate createdAt').lean(),
  ]);

  const ev = [];
  const inAt = att?.checkIn?.at || clockAt(dayKeyOf(start), att?.loginTime);
  const outAt = att?.checkOut?.at || clockAt(dayKeyOf(start), att?.logoutTime);
  if (inAt && !['LEAVE', 'HOLIDAY', 'ABSENT'].includes(att.status)) ev.push({ at: inAt, kind: 'checkin', title: att.mode === 'FIELD' ? 'Checked in from the field' : 'Checked in', detail: att.lateMinutes ? `${att.lateMinutes} min late` : 'On time', tone: att.lateMinutes ? 'warn' : 'good' });
  // Calls: group back-to-back calls into one line per hour so the timeline stays readable.
  const hours = new Map();
  calls.forEach((c) => {
    const h = new Date(c.startTime); h.setMinutes(0, 0, 0);
    const k = h.getTime();
    if (!hours.has(k)) hours.set(k, { at: c.startTime, n: 0, connected: 0, talk: 0, interested: 0, names: [] });
    const g = hours.get(k);
    g.n += 1; g.talk += c.durationSeconds || 0;
    if ((c.durationSeconds || 0) >= CONNECTED_SECS) g.connected += 1;
    if (c.interested) { g.interested += 1; g.names.push(c.leadId?.companyName || c.leadId?.contactPerson || 'a lead'); }
  });
  hours.forEach((g) => ev.push({
    at: g.at, kind: 'calls', title: `${g.n} call${g.n === 1 ? '' : 's'}, ${g.connected} connected`,
    detail: `${Math.round(g.talk / 60)} min talk${g.interested ? `. Interested: ${g.names.slice(0, 3).join(', ')}${g.names.length > 3 ? ` and ${g.names.length - 3} more` : ''}` : ''}`,
    tone: g.interested ? 'good' : null,
  }));
  meetings.forEach((m) => ev.push({
    at: apptTime(m), kind: 'meeting', title: `Meeting: ${m.businessName || m.contactPerson || 'Client'}`,
    detail: [m.meetingType, m.venue, m.closingRemark || m.assigneeRemark || m.remark].filter(Boolean).join('. '),
    status: m.status, tone: m.status === 'SALE_CONFIRMED' ? 'good' : APPT_CANCELLED.includes(m.status) || m.status === 'LOST' ? 'bad' : null,
  }));
  visits.forEach((v) => ev.push({
    at: v.checkIn?.time || v.checkOut?.time || v.createdAt, kind: 'visit', title: `Visit: ${v.businessName || v.clientName || 'Client'}`,
    detail: [v.location, v.purpose, v.remark].filter(Boolean).join('. '),
    tone: v.status === 'order confirmed' ? 'good' : v.status === 'not-interested' ? 'bad' : null,
  }));
  fuDone.forEach((f) => ev.push({ at: f.completedAt, kind: 'followup', title: `${f.type || 'Follow-up'} with ${f.prospect?.company || f.prospect?.name || 'a prospect'}`, detail: [f.outcome, f.notes].filter(Boolean).join('. '), tone: ['Order Placed', 'Quotation Requested', 'Meeting Scheduled', 'Interested'].includes(f.outcome) ? 'good' : null }));
  fuMissed
    .filter((f) => String(f.performedBy || f.prospect?.assignedTo || '') === String(uid))
    .forEach((f) => ev.push({ at: f.scheduledAt, kind: 'missed', title: `Missed ${String(f.type || 'follow-up').toLowerCase()} with ${f.prospect?.company || f.prospect?.name || 'a prospect'}`, detail: 'Was due, not marked done', tone: 'bad' }));
  prospects.forEach((p) => ev.push({ at: p.createdAt, kind: 'prospect', title: `New prospect: ${p.company || p.name}`, detail: [p.priority, p.service].filter(Boolean).join('. '), tone: p.priority === 'Hot' ? 'good' : null }));
  quotes.forEach((q) => ev.push({ at: q.createdAt, kind: 'quotation', title: `Quotation to ${q.prospect?.company || q.prospect?.name || 'a client'}`, detail: `${q.quotationId || ''} ${q.status || ''}`.trim(), amount: q.totalAmount }));
  orders.forEach((o) => ev.push({ at: o.createdAt, kind: 'order', title: `Order from ${o.clientSnapshot?.company || o.clientSnapshot?.name || 'a client'}`, detail: o.orderNumber || '', amount: o.grandTotal, tone: 'good' }));
  pays.forEach((p) => ev.push({ at: p.at, kind: 'payment', title: `Collected from ${p.client || 'a client'}`, detail: `${p.method || ''}${p.status === 'Pending' ? ', not checked yet' : ''}`, amount: p.amount, tone: 'good' }));
  if (outAt) ev.push({ at: outAt, kind: 'checkout', title: 'Checked out', detail: '' });

  return ev.filter((e) => e.at).sort((a, b) => new Date(a.at) - new Date(b.at));
}

exports.activityRows = activityRows;
