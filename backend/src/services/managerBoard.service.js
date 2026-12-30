// What a manager's Own / Team dashboard shows on top of the shared dashboard summary:
// work done (calls, meetings, follow-ups, quotations, orders, money collected), one row per
// person, targets, what is waiting, the next meetings and the latest work.
//
//   own   only the manager
//   team  the manager and the people in the teams they manage, exactly the people whose
//         records the team lists show (getAccessibleUserIds). It never reaches further.
//
// Work is counted by activityRows, the same rules as the daily sales report.
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const { ownerOf } = require('../utils/meetingOwner');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Visit = require('../domains/field/visits/visit.model');
const { madeBetween, visitDay } = require('../domains/field/visits/visitRules');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Followup = require('../domains/sales/followups/followup.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const { MADE, connected: isConnected, talk: talkOf } = require('../domains/telecrm/services/callRules');
const { PERFORMANCE_MANAGER_ROLES } = require('../utils/performanceScope');
const { getTeamPerformance, cleanScope, visibleIds } = require('./dashboardSummary.service');
const { activityRows } = require('./salesDailyReport.service');
const { fieldScope } = require('./fieldTracking.service');
const { CANCELLED, NOT_HELD, DAY_MS } = require('./orderAttention');
const { orderScope } = require('../domains/orders/orderOwner');

const LIVE = { isDeleted: { $ne: true } };
const LATEST = 6;
const NEXT = 5;
const APPT_CLOSED = ['SALE_CONFIRMED', 'LOST', 'CANCELLED', 'CLIENT_NOT_AVAILABLE', 'COMPLETED', 'Completed'];
const COUNTS = ['calls', 'connected', 'meetings', 'met', 'visits', 'followupsDone', 'followupsMissed', 'prospects', 'quotations', 'quoteValue', 'orders', 'orderValue', 'cash', 'payments'];
const MONEY = ['quoteValue', 'orderValue', 'cash', 'orders', 'payments'];

const oid = (x) => new mongoose.Types.ObjectId(String(x));
const httpError = (status, message) => Object.assign(new Error(message), { status });
const dateOr = (v, fallback) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : fallback; };
const istDayStart = (now) => new Date(`${new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10)}T00:00:00+05:30`);
const clientOf = (o) => o.clientSnapshot?.company || o.clientSnapshot?.name || 'a client';
const prospectOf = (p) => p?.company || p?.name || 'a prospect';

/** The newest things these people did in the period, newest first. Each query is capped, so a long period stays cheap. */
async function latestWork(ids, start, until, now, canOrders) {
  const end = until < now ? until : now; // a meeting can be closed ahead of its date; it is not past work yet
  const win = { $gte: start, $lt: end };
  const who = { $in: ids };
  const [calls, followups, quotes, orders, pays, prospects, met, visits] = await Promise.all([
    LeadCall.find({ ...LIVE, ...MADE, callerId: who, startTime: win }).select('startTime durationSeconds callStatus timeSource contactName companyName nameHidden callerId leadId').sort({ startTime: -1 }).limit(LATEST).populate('leadId', 'contactPerson companyName').lean(),
    Followup.find({ ...LIVE, status: 'Completed', completedAt: win, performedBy: who }).select('completedAt type outcome performedBy prospect').sort({ completedAt: -1 }).limit(LATEST).populate('prospect', 'name company').lean(),
    Quotation.find({ ...LIVE, executive: who, createdAt: win }).select('quotationId totalAmount createdAt executive prospect').sort({ createdAt: -1 }).limit(LATEST).populate('prospect', 'name company').lean(),
    !canOrders ? [] : Order.find({ ...LIVE, ...NOT_HELD, salesExec: who, status: { $nin: CANCELLED }, createdAt: win }).select('orderNumber grandTotal createdAt clientSnapshot salesExec').sort({ createdAt: -1 }).limit(LATEST).lean(),
    !canOrders ? [] : Order.aggregate([
      { $match: { ...LIVE, status: { $nin: CANCELLED }, paymentRecords: { $elemMatch: { receivedAt: win, receivedBy: who } } } },
      { $project: { paymentRecords: 1, orderNumber: 1, clientSnapshot: 1 } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': win, 'paymentRecords.receivedBy': who, 'paymentRecords.status': { $ne: 'Rejected' } } },
      { $sort: { 'paymentRecords.receivedAt': -1 } },
      { $limit: LATEST },
    ]),
    Prospect.find({ ...LIVE, createdAt: win, $or: [{ createdBy: who }, { createdBy: null, assignedTo: who }] }).select('name company priority createdAt createdBy assignedTo').sort({ createdAt: -1 }).limit(LATEST).lean(),
    Appointment.find({ ...LIVE, date: win, status: { $in: ['SALE_CONFIRMED', 'LOST', 'FOLLOWUP_REQUIRED'] }, $or: [{ assignedTo: who }, { assignedTo: null, createdBy: who }] })
      .select('businessName contactPerson date status assignedTo createdBy firstOwner handedAt').sort({ date: -1 }).limit(LATEST).lean(),
    Visit.find({ assignedTo: who, ...madeBetween(start, end) }).select('businessName clientName location status checkIn checkOut scheduledDate assignedTo').sort({ scheduledDate: -1 }).limit(LATEST).lean(),
  ]);
  return [
    ...calls.map((c) => ({ at: c.startTime, kind: 'call', by: c.callerId, title: `Called ${(!c.nameHidden && (c.leadId?.companyName || c.leadId?.contactPerson || c.companyName || c.contactName)) || 'a client'}`, detail: talkOf(c) ? `${Math.max(1, Math.round(talkOf(c) / 60))} min` : isConnected(c) ? 'Connected' : 'Not connected' })),
    ...followups.map((f) => ({ at: f.completedAt, kind: 'followup', by: f.performedBy, title: `Followed up with ${prospectOf(f.prospect)}`, detail: [f.type, f.outcome].filter(Boolean).join(', ') })),
    ...quotes.map((q) => ({ at: q.createdAt, kind: 'quotation', by: q.executive, title: `Quotation for ${prospectOf(q.prospect)}`, detail: q.quotationId || '', amount: canOrders ? q.totalAmount || 0 : null })),
    ...orders.map((o) => ({ at: o.createdAt, kind: 'order', by: o.salesExec, title: `Order from ${clientOf(o)}`, detail: o.orderNumber || '', amount: o.grandTotal || 0 })),
    ...pays.map((p) => ({ at: p.paymentRecords.receivedAt, kind: 'payment', by: p.paymentRecords.receivedBy, title: `Collected from ${clientOf(p)}`, detail: p.orderNumber || '', amount: p.paymentRecords.amount || 0 })),
    ...prospects.map((p) => ({ at: p.createdAt, kind: 'prospect', by: p.createdBy || p.assignedTo, title: `Added ${prospectOf(p)}`, detail: p.priority || '' })),
    ...visits.map((v) => ({ at: visitDay(v), kind: 'visit', by: v.assignedTo, title: `Visited ${v.businessName || v.clientName || 'a client'}`, detail: v.location || '' })),
    ...met.map((a) => ({ at: a.date, kind: 'meeting', by: ownerOf(a), title: `Met ${a.businessName || a.contactPerson || 'a client'}`, detail: a.status === 'SALE_CONFIRMED' ? 'Sale confirmed' : a.status === 'LOST' ? 'Not interested' : 'Needs a follow-up' })),
  ].filter((e) => e.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, LATEST);
}

/**
 * @param {object} user  req.user, a manager
 * @param {object} q     { scope: own|team, from, to } ISO dates
 */
exports.getManagerBoard = async (user, q = {}, now = new Date()) => {
  if (!PERFORMANCE_MANAGER_ROLES.includes(user.role)) throw httpError(403, 'This dashboard is for managers.');
  const scope = cleanScope(q.scope);
  if (!scope) throw httpError(400, 'Choose own or team.');
  const start = dateOr(q.from, new Date(0));
  const end = dateOr(q.to, new Date(now.getTime() + DAY_MS));

  const ids = (await visibleIds(user, scope)).map(oid);
  const anyone = { $in: ids };
  const today = istDayStart(now);
  const tomorrow = new Date(today.getTime() + DAY_MS);
  // The same prospects the follow-ups page lists.
  const toFollow = {
    assignedTo: anyone,
    nextFollowUpDate: { $ne: null },
    stage: { $nin: ['Won', 'Lost'] },
    status: { $nin: ['Canceled', 'Order Confirmed', 'Sale Confirmed'] },
  };
  const mineOrTheirs = { $or: [{ createdBy: anyone }, { assignedTo: anyone }] };

  const [perf, work, followups, followupsDue, approvals, next] = await Promise.all([
    getTeamPerformance(user, { scope, from: q.from, to: q.to }),
    activityRows(ids, start, end, now),
    Prospect.countDocuments({ ...LIVE, ...toFollow }),
    Prospect.countDocuments({ ...LIVE, ...toFollow, nextFollowUpDate: { $ne: null, $lt: tomorrow } }),
    // Counted from the orders, as the orders page lists them (?waiting=approval).
    Order.countDocuments({ ...LIVE, status: 'Pending_Approval', ...(anyone?.$in ? orderScope(anyone.$in) : { salesExec: anyone }) }),
    Appointment.find({ ...LIVE, ...mineOrTheirs, date: { $gte: today }, status: { $nin: APPT_CLOSED } })
      .select('businessName contactPerson date time venue meetingType status assignedTo createdBy').sort({ date: 1 }).limit(NEXT)
      .populate('assignedTo', 'name').populate('createdBy', 'name').lean(),
  ]);
  const canOrders = perf.canOrders;
  const latest = await latestWork(ids, start, end, now, canOrders);

  const by = new Map();
  Object.values(work).flat().forEach((r) => { const k = String(r._id); by.set(k, { ...(by.get(k) || {}), ...r }); });
  // Roles without order access never get order money or order counts.
  const countsFor = (id) => Object.fromEntries(COUNTS.map((k) => [k, !canOrders && MONEY.includes(k) ? null : by.get(id)?.[k] || 0]));

  const names = new Map(perf.people.map((p) => [p.id, p.name]));
  const people = perf.people.map((p) => ({ ...p, me: p.id === String(user._id), work: countsFor(p.id) }));
  const totals = Object.fromEntries(COUNTS.map((k) => [k, !canOrders && MONEY.includes(k) ? null : people.reduce((s, p) => s + (p.work[k] || 0), 0)]));

  // Field visits follow the Field Visits page: also people who report to this manager directly.
  if (scope === 'team') {
    const field = await fieldScope(user);
    totals.visits = await Visit.countDocuments({ ...(field && { assignedTo: { $in: field.map(oid) } }), ...madeBetween(start, end) });
  }

  return {
    scope,
    canOrders,
    teamSize: scope === 'team' ? people.filter((p) => !p.me).length : null,
    people,
    totals,
    // Order money targets are left out for roles that never see order money.
    targets: perf.targets.filter((t) => canOrders || !['Revenue Target', 'Collection Target'].includes(t.type)),
    waiting: { followups, followupsDue, approvals: perf.canOrders ? approvals : null },
    nextMeetings: next.map((a) => ({
      id: String(a._id), client: a.businessName || a.contactPerson || 'Client', date: a.date, time: a.time || '',
      place: a.venue || '', type: a.meetingType || '', who: a.assignedTo?.name || a.createdBy?.name || '',
    })),
    latest: latest.map((e) => ({ ...e, by: undefined, who: names.get(String(e.by)) || '' })),
  };
};
