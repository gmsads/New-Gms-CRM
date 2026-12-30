// Conversion Analytics: of the leads and prospects that came in during a period, how far did each
// one get (at any later date), where did they drop out, and why.
//
// Counted by cohort, never "orders this month / prospects this month" (many orders have no
// prospect, which would give rates over 100%). Steps are joined on real links:
//   lead -> prospect    Lead.convertedToProspectId
//   prospect -> meeting Appointment.prospect
//   prospect -> quote   Quotation.prospect
//   prospect -> order   Order.prospect, Prospect.linkedOrderId, or Prospect.convertedToOrder
//   paid                an order payment record that was not rejected (same as the owner report)
// Each funnel step counts "reached this step or a later one", so the funnel never widens;
// skipped steps (an order with no quotation logged) are reported on their own.
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Order = require('../domains/orders/order.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Lead = require('../domains/telecrm/models/lead.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const self = require('./selfAttendance.service');
const { performanceUserIds } = require('../utils/performanceScope');
const { CANCELLED, NOT_HELD, DAY_MS } = require('./orderAttention');

const { MADE, CONNECTED_IF } = require('../domains/telecrm/services/callRules');
const SALES_ROLES = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'TELECALLER', 'TELE_SALES', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const LIVE = { isDeleted: { $ne: true } };
const MEETING_HELD = ['IN_PROGRESS', 'FOLLOWUP_REQUIRED', 'SALE_CONFIRMED', 'LOST'];
const LEAD_INTERESTED = ['Interested', 'Qualified', 'Converted'];
const TREND_MONTHS = 6;

const istStart = (key) => new Date(`${key}T00:00:00+05:30`);
const keyOf = (d) => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const monthOf = (d) => keyOf(d).slice(0, 7);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10;
};
const idStr = (x) => (x ? String(x) : null);

/** The period asked for, as IST day keys; defaults to this month so far. */
function period(fromKey, toKey, now) {
  const today = self.dayKey(now);
  const ok = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k || '');
  let to = ok(toKey) && toKey <= today ? toKey : today;
  let from = ok(fromKey) ? fromKey : `${to.slice(0, 7)}-01`;
  if (from > to) [from, to] = [to, from];
  const start = istStart(from);
  const end = new Date(istStart(to).getTime() + DAY_MS);
  return { from, to, start, end, days: Math.round((end - start) / DAY_MS) };
}

/** Sales people this viewer may see. null = everyone (and unowned records). */
async function scope(viewer) {
  const ids = await performanceUserIds(viewer);
  const filter = { role: { $in: SALES_ROLES } };
  if (ids !== null) filter._id = { $in: ids.map((x) => new mongoose.Types.ObjectId(x)) };
  const people = await User.find(filter).select('name role profileImage status').lean();
  return { all: ids === null, people, ids: people.map((p) => p._id) };
}

const cleanReason = (s) => String(s || '').trim().replace(/\s+/g, ' ').replace(/[.]+$/, '');

/** How far each prospect got, from its real linked records. */
async function prospectJourneys(prospects) {
  const pids = prospects.map((p) => p._id);
  if (!pids.length) return new Map();
  const linkedOrderIds = prospects.map((p) => p.linkedOrderId).filter(Boolean);
  const [appts, quotes, orders] = await Promise.all([
    Appointment.find({ ...LIVE, prospect: { $in: pids } }).select('prospect status cancellationRemark closingRemark date').lean(),
    Quotation.find({ ...LIVE, prospect: { $in: pids } }).select('prospect status totalAmount createdAt').lean(),
    Order.find({ ...LIVE, ...NOT_HELD, status: { $nin: CANCELLED }, $or: [{ prospect: { $in: pids } }, { _id: { $in: linkedOrderIds } }] })
      .select('prospect grandTotal createdAt paymentRecords.status paymentRecords.amount').lean(),
  ]);
  const byOrderId = new Map(orders.map((o) => [String(o._id), o]));
  const group = (rows, key) => {
    const m = new Map();
    rows.forEach((r) => { const k = idStr(r[key]); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return m;
  };
  const apptBy = group(appts, 'prospect');
  const quoteBy = group(quotes, 'prospect');
  const orderBy = group(orders, 'prospect');

  const out = new Map();
  prospects.forEach((p) => {
    const id = String(p._id);
    const a = apptBy.get(id) || [];
    const q = quoteBy.get(id) || [];
    const os = [...(orderBy.get(id) || [])];
    const linked = p.linkedOrderId && byOrderId.get(String(p.linkedOrderId));
    if (linked && !os.some((o) => String(o._id) === String(linked._id))) os.push(linked);
    const paid = os.some((o) => (o.paymentRecords || []).some((r) => r.status !== 'Rejected' && (r.amount || 0) > 0));
    const won = os.length > 0 || p.convertedToOrder === true;
    const firstOrderAt = os.length ? new Date(Math.min(...os.map((o) => new Date(o.createdAt).getTime()))) : (won ? p.convertedDate : null);
    const lost = !won && (p.stage === 'Lost' || p.status === 'Canceled');
    // Why it was lost: what the team wrote, else what the records show.
    let reason = null;
    if (lost) {
      const apptNote = a.find((x) => ['LOST', 'CANCELLED'].includes(x.status) && cleanReason(x.cancellationRemark || x.closingRemark));
      reason = cleanReason(p.cancelReason)
        || (apptNote ? cleanReason(apptNote.cancellationRemark || apptNote.closingRemark) : '')
        || (q.some((x) => x.status === 'Rejected') ? 'Quotation rejected' : '')
        || 'No reason written';
    }
    out.set(id, {
      meeting: a.length > 0,
      met: a.some((x) => MEETING_HELD.includes(x.status)),
      quote: q.length > 0,
      quoteValue: q.reduce((s, x) => Math.max(s, x.totalAmount || 0), 0),
      won,
      paid,
      revenue: os.reduce((s, o) => s + (o.grandTotal || 0), 0),
      orders: os.length,
      firstOrderAt,
      lost,
      reason,
    });
  });
  return out;
}

/** Funnel rows that never widen: each step = reached it or any later step. */
function salesFunnel(rows) {
  const n = rows.length;
  const reach = {
    meeting: rows.filter((r) => r.j.meeting || r.j.quote || r.j.won).length,
    quote: rows.filter((r) => r.j.quote || r.j.won).length,
    won: rows.filter((r) => r.j.won).length,
    paid: rows.filter((r) => r.j.paid).length,
  };
  const steps = [
    { key: 'prospects', label: 'New prospects', count: n },
    { key: 'meeting', label: 'Meeting booked', count: reach.meeting },
    { key: 'quote', label: 'Quotation made', count: reach.quote },
    { key: 'won', label: 'Order placed', count: reach.won },
    { key: 'paid', label: 'Payment received', count: reach.paid },
  ];
  steps.forEach((s, i) => {
    s.ofStart = pct(s.count, n);
    s.ofPrev = i ? pct(s.count, steps[i - 1].count) : null;
    s.dropped = i ? steps[i - 1].count - s.count : 0;
  });
  return {
    steps,
    skipped: {
      orderNoQuote: rows.filter((r) => r.j.won && !r.j.quote).length,
      orderNoMeeting: rows.filter((r) => r.j.won && !r.j.meeting).length,
      quoteNoMeeting: rows.filter((r) => r.j.quote && !r.j.meeting).length,
      // Marked "Won" by hand but no order exists: not counted as a sale.
      wonNoOrder: rows.filter((r) => !r.j.won && r.p.stage === 'Won').length,
    },
  };
}

function tally(rows) {
  const won = rows.filter((r) => r.j.won);
  return {
    prospects: rows.length,
    meetings: rows.filter((r) => r.j.meeting || r.j.quote || r.j.won).length,
    quotes: rows.filter((r) => r.j.quote || r.j.won).length,
    won: won.length,
    lost: rows.filter((r) => r.j.lost).length,
    open: rows.filter((r) => !r.j.won && !r.j.lost).length,
    revenue: won.reduce((s, r) => s + r.j.revenue, 0),
    winRate: pct(won.length, rows.length),
    avgOrder: won.length ? Math.round(won.reduce((s, r) => s + r.j.revenue, 0) / won.length) : 0,
  };
}

/** Tele funnel for leads that came in during the period. */
async function teleFunnel(sc, start, end) {
  const match = { ...LIVE, createdAt: { $gte: start, $lt: end } };
  if (!sc.all) match.assignedEmployee = { $in: sc.ids };
  const leads = await Lead.find(match).select('_id currentStatus interestLevel firstCalledAt convertedToProspectId convertedAt createdAt lostReason assignedEmployee').lean();
  if (!leads.length) return { leads: 0, steps: [], unassigned: 0, lostReasons: [], medianDaysToProspect: null };
  const calls = await LeadCall.aggregate([
    { $match: { leadId: { $in: leads.map((l) => l._id) }, ...MADE } },
    { $group: {
      _id: '$leadId',
      calls: { $sum: 1 },
      connected: { $sum: { $cond: [CONNECTED_IF, 1, 0] } },
      interested: { $max: { $cond: ['$interested', 1, 0] } },
    } },
  ]);
  const callBy = new Map(calls.map((c) => [String(c._id), c]));
  const rows = leads.map((l) => {
    const c = callBy.get(String(l._id));
    const converted = Boolean(l.convertedToProspectId) || l.currentStatus === 'Converted';
    const interested = converted || LEAD_INTERESTED.includes(l.currentStatus) || ['Hot', 'Warm'].includes(l.interestLevel) || Boolean(c?.interested);
    const connected = interested || (c?.connected || 0) > 0 || ['Connected'].includes(l.currentStatus);
    const called = connected || Boolean(l.firstCalledAt) || Boolean(c) || ['Calling', 'Busy', 'Not Reachable', 'Not Interested'].includes(l.currentStatus);
    return { l, called, connected, interested, converted };
  });
  const n = rows.length;
  const steps = [
    { key: 'leads', label: 'New leads', count: n },
    { key: 'called', label: 'Called', count: rows.filter((r) => r.called).length },
    { key: 'connected', label: 'Spoke to them', count: rows.filter((r) => r.connected).length },
    { key: 'interested', label: 'Interested', count: rows.filter((r) => r.interested).length },
    { key: 'converted', label: 'Became a prospect', count: rows.filter((r) => r.converted).length },
  ];
  steps.forEach((s, i) => { s.ofStart = pct(s.count, n); s.ofPrev = i ? pct(s.count, steps[i - 1].count) : null; s.dropped = i ? steps[i - 1].count - s.count : 0; });
  const reasons = new Map();
  rows.filter((r) => !r.converted && (['Not Interested', 'Lost'].includes(r.l.currentStatus) || r.l.lostReason)).forEach((r) => {
    const t = cleanReason(r.l.lostReason) || 'No reason written';
    const k = t.toLowerCase();
    reasons.set(k, { reason: reasons.get(k)?.reason || t, count: (reasons.get(k)?.count || 0) + 1 });
  });
  return {
    leads: n,
    steps,
    unassigned: rows.filter((r) => !r.l.assignedEmployee).length,
    notCalled: rows.filter((r) => !r.called).length,
    lostReasons: [...reasons.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    medianDaysToProspect: median(rows.filter((r) => r.l.convertedAt).map((r) => (new Date(r.l.convertedAt) - new Date(r.l.createdAt)) / DAY_MS)),
  };
}

exports.getConversionReport = async (viewer, fromKey, toKey, now = new Date()) => {
  const { from, to, start, end, days } = period(fromKey, toKey, now);
  const sc = await scope(viewer);
  const empty = { period: { from, to, days }, scope: { all: sc.all, people: sc.people.length } };
  if (!sc.all && !sc.people.length) return { ...empty, empty: true };

  // One pass over prospects created from the earliest of (period start, trend start) to period end.
  const trendStart = istStart(`${monthOf(new Date(end.getTime() - 1))}-01`);
  trendStart.setUTCMonth(trendStart.getUTCMonth() - (TREND_MONTHS - 1));
  const trendKey = keyOf(trendStart).slice(0, 7);
  const fetchFrom = new Date(Math.min(start.getTime(), istStart(`${trendKey}-01`).getTime()));
  const pMatch = { ...LIVE, createdAt: { $gte: fetchFrom, $lt: end } };
  if (!sc.all) pMatch.$or = [{ wonBy: { $in: sc.ids } }, { wonBy: null, assignedTo: { $in: sc.ids } }, { wonBy: null, assignedTo: null, createdBy: { $in: sc.ids } }];
  const prospects = await Prospect.find(pMatch)
    .select('source stage status cancelReason createdAt createdBy assignedTo wonBy linkedOrderId convertedToOrder convertedDate estimatedBudget').lean();
  const journeys = await prospectJourneys(prospects);
  const all = prospects.map((p) => ({ p, j: journeys.get(String(p._id)), owner: idStr(p.wonBy || p.assignedTo || p.createdBy) }));
  const rows = all.filter((r) => r.p.createdAt >= start && r.p.createdAt < end);

  // Orders in the period that never had a prospect (repeat or walk-in business).
  const dMatch = { ...LIVE, ...NOT_HELD, status: { $nin: CANCELLED }, createdAt: { $gte: start, $lt: end }, prospect: null };
  if (!sc.all) dMatch.salesExec = { $in: sc.ids };
  const linkedIds = new Set(prospects.map((p) => idStr(p.linkedOrderId)).filter(Boolean));
  const direct = (await Order.find(dMatch).select('_id grandTotal').lean()).filter((o) => !linkedIds.has(String(o._id)));

  // By source.
  const bySource = new Map();
  rows.forEach((r) => { const k = r.p.source || 'Other'; if (!bySource.has(k)) bySource.set(k, []); bySource.get(k).push(r); });
  const sources = [...bySource.entries()].map(([source, rs]) => ({ source, ...tally(rs) }))
    .sort((a, b) => b.revenue - a.revenue || b.prospects - a.prospects);

  // By owner.
  const names = new Map(sc.people.map((p) => [String(p._id), p]));
  const missing = [...new Set(rows.map((r) => r.owner).filter((o) => o && !names.has(o)))];
  if (missing.length) (await User.find({ _id: { $in: missing } }).select('name role profileImage status').lean()).forEach((u) => names.set(String(u._id), u));
  const byOwner = new Map();
  rows.forEach((r) => { const k = r.owner || 'none'; if (!byOwner.has(k)) byOwner.set(k, []); byOwner.get(k).push(r); });
  const people = [...byOwner.entries()].map(([id, rs]) => {
    const u = names.get(id);
    return { id: id === 'none' ? null : id, name: u?.name || 'Not assigned', role: u?.role || null, photo: u?.profileImage || null, ...tally(rs) };
  }).sort((a, b) => b.revenue - a.revenue || (b.winRate || 0) - (a.winRate || 0));

  // Why prospects were lost.
  const reasons = new Map();
  rows.filter((r) => r.j.lost).forEach((r) => {
    const k = r.j.reason.toLowerCase();
    const cur = reasons.get(k) || { reason: r.j.reason, count: 0, value: 0 };
    cur.count += 1; cur.value += r.j.quoteValue || r.p.estimatedBudget || 0;
    reasons.set(k, cur);
  });

  // Open prospects by where they are stuck now, and how long.
  const stuck = { noMeeting: [], meetingNoQuote: [], quoteNoOrder: [] };
  rows.filter((r) => !r.j.won && !r.j.lost).forEach((r) => {
    const age = (now - new Date(r.p.createdAt)) / DAY_MS;
    if (r.j.quote) stuck.quoteNoOrder.push({ age, value: r.j.quoteValue || r.p.estimatedBudget || 0 });
    else if (r.j.meeting) stuck.meetingNoQuote.push({ age, value: r.p.estimatedBudget || 0 });
    else stuck.noMeeting.push({ age, value: r.p.estimatedBudget || 0 });
  });
  const stuckOut = Object.fromEntries(Object.entries(stuck).map(([k, v]) => [k, {
    count: v.length, value: v.reduce((s, x) => s + x.value, 0), over14: v.filter((x) => x.age > 14).length,
  }]));

  // Monthly trend of win rate by the month the prospect came in.
  const months = [];
  for (let i = 0; i < TREND_MONTHS; i += 1) {
    const d = new Date(`${trendKey}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i);
    months.push(d.toISOString().slice(0, 7));
  }
  const trend = months.map((m) => {
    const rs = all.filter((r) => monthOf(r.p.createdAt) === m);
    const t = tally(rs);
    return { month: m, prospects: t.prospects, won: t.won, winRate: t.winRate, revenue: t.revenue };
  });

  const t = tally(rows);
  return {
    period: { from, to, days },
    scope: { all: sc.all, people: sc.people.length },
    summary: {
      ...t,
      paid: rows.filter((r) => r.j.paid).length,
      medianDaysToOrder: median(rows.filter((r) => r.j.won && r.j.firstOrderAt).map((r) => Math.max(0, (new Date(r.j.firstOrderAt) - new Date(r.p.createdAt)) / DAY_MS))),
      direct: { orders: direct.length, value: direct.reduce((s, o) => s + (o.grandTotal || 0), 0) },
    },
    funnel: salesFunnel(rows),
    tele: await teleFunnel(sc, start, end),
    sources,
    people,
    lostReasons: [...reasons.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    stuck: stuckOut,
    trend,
  };
};
