// Monthly performance report for one person: attendance, calling, leads, prospects,
// meetings, follow-ups, quotations, sales, collections and target, rolled into one score.
//
// The score is a weighted average of the factors below. A factor that does not apply
// to the person this month (nothing to measure: no target set, attendance not tracked,
// no leads or calls) is left out and the other weights are scaled up, so nobody is
// marked down for data the company doesn't record for them.
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Order = require('../domains/orders/order.model');
const Payment = require('../domains/payments/payment.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Followup = require('../domains/sales/followups/followup.model');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Attendance = require('../domains/hr/attendance.model');
const Target = require('../domains/targets/target.model');
const Lead = require('../domains/telecrm/models/lead.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const { field: MEETING_OWNER } = require('../utils/meetingOwner');
const { MADE, CONNECTED_IF, IS_TIMED, TALK, ABOUT } = require('../domains/telecrm/services/callRules');

// ── Rules: change these to tune how performance is scored ─────────────────────────
const RULES = {
  weights: {
    sales: 35,        // sales booked vs this month's target
    collection: 15,   // money collected vs money booked
    attendance: 15,   // days present vs working days
    calls: 10,        // calls made vs the daily calling goal
    leads: 10,        // assigned leads actually contacted
    pipeline: 15,     // prospects worked, meetings held, follow-ups done, deals won
  },
  lateDayCredit: 0.5,            // a day checked in after branch start + grace counts as half
  callsPerDay: 30,               // daily calling goal
  // Only these order types count toward the sales target (as in the old performance
  // report: New and Retail). Orders with no type count too. Others are shown separately.
  targetOrderTypes: ['new', 'retail', ''],
  workWeek: [1, 2, 3, 4, 5, 6],  // Mon–Sat are working days
};

const LEVELS = [
  { min: 90, key: 'star', label: 'Star performer' },
  { min: 75, key: 'strong', label: 'On track' },
  { min: 50, key: 'building', label: 'Building momentum' },
  { min: 0, key: 'push', label: 'Needs a push' },
];

const NOT_BOOKED = ['Cancelled', 'Canceled', 'Rejected', 'Pending_Approval'];
const MET_APPT = ['IN_PROGRESS', 'FOLLOWUP_REQUIRED', 'SALE_CONFIRMED', 'LOST'];
const MISSED_APPT = ['CANCELLED', 'CLIENT_NOT_AVAILABLE'];

// Orders that can count for a person, and the day each one counts on. performanceYear.service uses the same.
const ORDERS = { ...require('./orderAttention').NOT_HELD, isDeleted: { $ne: true }, orderType: { $ne: 'Historical' } };
const ORDER_DAY = { $ifNull: ['$createdAt', { $ifNull: ['$date', '$orderDate'] }] };
const countsToTarget = (type) => RULES.targetOrderTypes.includes(type);

const oid = (v) => new mongoose.Types.ObjectId(String(v));
const pct = (a, b) => (b > 0 ? Math.min(100, (a / b) * 100) : 0);
const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

// ── Dates (month boundaries in the viewer's time zone) ────────────────────────────
const safeTz = (tz) => {
  try { if (tz && tz.length < 64) { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } } catch { /* fall through */ }
  return 'Asia/Kolkata';
};
const tzOffsetMs = (date, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(date).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
};
// The UTC instant of local midnight on y-m-d in tz.
const localMidnight = (y, m, d, tz) => {
  const guess = new Date(Date.UTC(y, m - 1, d));
  return new Date(guess.getTime() - tzOffsetMs(guess, tz));
};
const localDayKey = (date, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(date); // YYYY-MM-DD

const MAX_PERIOD_DAYS = 366;
const ymd = (s) => s.split('-').map(Number);
const dayKeyUTC = (d) => d.toISOString().slice(0, 10);
const fmtDay = (key, withYear = true) => new Date(`${key}T12:00:00Z`).toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });

// A window of whole local days, firstKey..lastKey inclusive ('YYYY-MM-DD').
function dayWindow(firstKey, lastKey, tz, now, extra) {
  const [y1, m1, d1] = ymd(firstKey);
  const after = new Date(Date.UTC(...ymd(lastKey).map((v, i) => (i === 1 ? v - 1 : v))) + 864e5);
  const start = localMidnight(y1, m1, d1, tz);
  const end = localMidnight(after.getUTCFullYear(), after.getUTCMonth() + 1, after.getUTCDate(), tz);
  const todayKey = localDayKey(now, tz);
  const days = [];
  for (let t = Date.UTC(y1, m1 - 1, d1); t < after.getTime(); t += 864e5) {
    const dt = new Date(t);
    const key = dayKeyUTC(dt);
    const weekday = dt.getUTCDay();
    days.push({ day: dt.getUTCDate(), key, weekday, working: RULES.workWeek.includes(weekday), past: key < todayKey, today: key === todayKey });
  }
  const isCurrent = firstKey <= todayKey && todayKey <= lastKey;
  return { tz, start, end, days, isCurrent, isFuture: !isCurrent && start > now, firstKey, lastKey, ...extra };
}

function monthWindow(month, tz, now = new Date()) {
  const [y, m] = /^\d{4}-\d{2}$/.test(month || '') ? month.split('-').map(Number) : localDayKey(now, tz).split('-').slice(0, 2).map(Number);
  const key = `${y}-${String(m).padStart(2, '0')}`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return dayWindow(`${key}-01`, `${key}-${String(last).padStart(2, '0')}`, tz, now, {
    kind: 'month', unit: 'month', key, y, m,
    label: new Date(Date.UTC(y, m - 1, 15)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  });
}

function yearWindow(year, tz, now = new Date()) {
  const y = Number(year);
  return dayWindow(`${y}-01-01`, `${y}-12-31`, tz, now, { kind: 'year', unit: 'year', key: String(y), y, m: 1, label: String(y) });
}

function customWindow(from, to, tz, now = new Date()) {
  let [a, b] = from <= to ? [from, to] : [to, from];
  const span = (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5 + 1;
  if (span > MAX_PERIOD_DAYS) b = dayKeyUTC(new Date(Date.parse(`${a}T00:00:00Z`) + (MAX_PERIOD_DAYS - 1) * 864e5));
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  const label = a === b ? fmtDay(a) : `${fmtDay(a, !sameYear)} – ${fmtDay(b)}`;
  const [y, m] = ymd(a);
  return dayWindow(a, b, tz, now, { kind: 'custom', unit: 'period', key: `${a}_${b}`, y, m, label });
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Picks the window from query-style input: { from, to } | { year } | { month }. */
function periodWindow(period, tz, now = new Date()) {
  const p = typeof period === 'string' || !period ? { month: period } : period;
  if (DAY_RE.test(p.from || '') && DAY_RE.test(p.to || '')) return customWindow(p.from, p.to, tz, now);
  if (/^\d{4}$/.test(String(p.year || '')) && !p.month) return yearWindow(p.year, tz, now);
  return monthWindow(p.month, tz, now);
}

// The window just before this one, of the same kind and length.
function previousWindow(win, tz) {
  if (win.kind === 'year') return yearWindow(win.y - 1, tz);
  if (win.kind === 'custom') {
    const len = win.days.length;
    const b = dayKeyUTC(new Date(Date.parse(`${win.firstKey}T00:00:00Z`) - 864e5));
    const a = dayKeyUTC(new Date(Date.parse(`${b}T00:00:00Z`) - (len - 1) * 864e5));
    return customWindow(a, b, tz);
  }
  const d = new Date(Date.UTC(win.y, win.m - 2, 15));
  return monthWindow(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, tz);
}

// ── Raw numbers for one person and one month ──────────────────────────────────────
async function collect(userId, win) {
  const id = oid(userId);
  const inMonth = { $gte: win.start, $lt: win.end };

  const [orders, payments, prospects, appts, followups, quotes, attendance, targets, leadsAssigned, calls] = await Promise.all([
    Order.aggregate([
      { $match: { ...ORDERS, salesExec: id } },
      { $addFields: { _d: ORDER_DAY } },
      { $match: { _d: inMonth } },
      { $group: { _id: { status: '$status', type: { $toLower: { $ifNull: ['$orderType', ''] } }, month: { $dateToString: { date: '$_d', format: '%Y-%m', timezone: win.tz } } }, count: { $sum: 1 }, value: { $sum: { $ifNull: ['$grandTotal', 0] } } } },
    ]),
    Payment.aggregate([
      { $match: { collectedBy: id, collectedAt: inMonth } },
      { $group: { _id: { status: '$status', type: '$paymentType' }, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
    Prospect.aggregate([
      { $match: { $or: [{ assignedTo: id }, { firstOwner: id }, { wonBy: id }], isDeleted: { $ne: true } } },
      // After a handover, prospects added and won before it still count for the person who had them.
      { $addFields: { _first: { $ifNull: ['$firstOwner', '$assignedTo'] }, _winner: { $ifNull: ['$wonBy', '$assignedTo'] }, _d: { $ifNull: ['$createdAt', '$updatedAt'] }, _u: { $ifNull: ['$updatedAt', '$createdAt'] } } },
      { $facet: {
        added: [{ $match: { _first: id, _d: inMonth } }, { $count: 'n' }],
        won: [{ $match: { _winner: id, _u: inMonth, $or: [{ stage: 'Won' }, { status: { $in: ['Sale Confirmed', 'Order Confirmed'] } }] } }, { $count: 'n' }],
        active: [{ $match: { assignedTo: id, stage: { $nin: ['Won', 'Lost'] }, status: { $nin: ['Sale Confirmed', 'Order Confirmed', 'Lost', 'Canceled'] } } }, { $count: 'n' }],
      } },
    ]),
    Appointment.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      { $addFields: { _d: { $ifNull: ['$date', { $ifNull: ['$startTime', '$createdAt'] }] }, _owner: MEETING_OWNER } },
      { $match: { _owner: id, _d: inMonth } },
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]),
    Followup.aggregate([
      { $match: { performedBy: id, scheduledAt: inMonth } },
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]),
    Quotation.countDocuments({ createdBy: id, createdAt: inMonth }),
    Attendance.find({ employee: id, date: { $gte: new Date(win.start.getTime() - 864e5), $lt: new Date(win.end.getTime() + 864e5) } }).select('date status workHours loginTime onTime lateMinutes checkIn.at').lean(),
    Target.find({ employee: id, startDate: { $lt: win.end }, endDate: { $gte: win.start } }).select('title targetType period startDate endDate targetValue').lean(),
    Lead.find({ assignedEmployee: id, $or: [{ assignedDate: inMonth }, { assignedDate: null, createdAt: inMonth }] }).select('_id').lean(),
    LeadCall.aggregate([
      { $match: { callerId: id, startTime: inMonth, ...MADE } },
      { $group: { _id: null, total: { $sum: 1 }, connected: { $sum: { $cond: [CONNECTED_IF, 1, 0] } }, seconds: { $sum: TALK }, timed: { $sum: { $cond: [{ $and: [CONNECTED_IF, IS_TIMED] }, 1, 0] } }, about: { $sum: ABOUT }, leads: { $addToSet: '$leadId' }, prospects: { $sum: { $cond: ['$convertedToProspect', 1, 0] } } } },
    ]),
  ]);
  return { orders, payments, prospects: prospects[0], appts, followups, quotes, attendance, targets, leadsAssigned, calls: calls[0] };
}

/**
 * Sales target of a period. Months: quarterly and yearly targets are split evenly. A year is the sum of
 * its twelve months. Custom dates: each target counts by how much of its own span falls inside them.
 */
function targetFor(targets, win, tz) {
  const revenue = targets.filter((t) => !t.targetType || /revenue|sales/i.test(t.targetType));
  if (win.kind === 'year') {
    return Array.from({ length: 12 }, (_, i) => targetFor(revenue, monthWindow(`${win.y}-${String(i + 1).padStart(2, '0')}`, tz), tz)).reduce((a, b) => a + b, 0);
  }
  const share = (t) => {
    const s = new Date(t.startDate).getTime();
    const e = new Date(t.endDate).getTime();
    if (win.kind === 'month') return s < win.end.getTime() && e >= win.start.getTime() ? 1 / ({ Quarterly: 3, Yearly: 12 }[t.period] || 1) : 0;
    const end = Math.max(e, s + 864e5);
    const overlap = Math.min(end, win.end.getTime()) - Math.max(s, win.start.getTime());
    return overlap > 0 ? Math.min(1, overlap / (end - s)) : 0;
  };
  return round(revenue.reduce((sum, t) => sum + (t.targetValue || 0) * share(t), 0));
}

// ── Turn raw numbers into factors and a score ─────────────────────────────────────
function build(raw, win, tz) {
  const count = (rows, keys) => rows.filter((r) => keys.includes(r._id)).reduce((s, r) => s + r.n, 0);
  const total = (rows) => rows.reduce((s, r) => s + r.n, 0);

  // Sales
  const booked = raw.orders.filter((r) => !NOT_BOOKED.includes(r._id.status));
  const toTarget = booked.filter((r) => RULES.targetOrderTypes.includes(r._id.type));
  const sum = (rows, f) => rows.reduce((s, r) => s + r[f], 0);
  const byType = {};
  booked.forEach((r) => { const t = r._id.type || 'new'; byType[t] = byType[t] || { count: 0, value: 0 }; byType[t].count += r.count; byType[t].value += r.value; });
  const sales = {
    orders: sum(booked, 'count'),
    value: round(sum(booked, 'value')),
    targetValue: round(sum(toTarget, 'value')),
    pendingApproval: sum(raw.orders.filter((r) => r._id.status === 'Pending_Approval'), 'count'),
    byType: Object.entries(byType).map(([type, v]) => ({ type, ...v, value: round(v.value), countsToTarget: RULES.targetOrderTypes.includes(type === 'new' ? 'new' : type) })).sort((a, b) => b.value - a.value),
  };

  const target = targetFor(raw.targets, win, tz);
  // Over a year, sales of a month without a target are not measured against the other months' targets.
  const inTargetMonth = (key) => win.kind !== 'year' || targetFor(raw.targets, monthWindow(key, tz), tz) > 0;
  const reachedValue = target > 0 ? round(sum(toTarget.filter((r) => inTargetMonth(r._id.month)), 'value')) : sales.targetValue;

  // Collections
  const pay = (status, refund = false) => raw.payments.filter((r) => r._id.status === status && (r._id.type === 'Refund') === refund).reduce((s, r) => s + r.amount, 0);
  const collection = { verified: round(pay('Verified')), pending: round(pay('Pending')), rejected: round(pay('Rejected')), refunds: round(pay('Verified', true)), receipts: raw.payments.reduce((s, r) => s + r.count, 0) };
  collection.collected = collection.verified + collection.pending;

  // Attendance
  const byDay = new Map();
  raw.attendance.forEach((a) => byDay.set(localDayKey(new Date(a.date), tz), a));
  const credit = { PRESENT: 1, WORK_FROM_HOME: 1, HALF_DAY: 0.5 };
  // Only login time counts: a present day checked in after the branch start + grace earns half.
  const dayCredit = (rec) => (rec.status === 'PRESENT' && rec.onTime === false ? RULES.lateDayCredit : credit[rec.status]);
  let lateDays = 0; let onTimeDays = 0; let lateMinutes = 0;
  let workedDays = 0; let expectedDays = 0; let leaveDays = 0; let absentDays = 0; let hours = 0; let streak = 0; let bestStreak = 0;
  const calendar = win.days.map((d) => {
    const rec = byDay.get(d.key);
    let status = rec?.status || null;
    if (!status && d.working && d.past && raw.attendance.length) status = 'ABSENT';
    if (!d.working && !rec) status = 'OFF';
    const counted = d.working && (d.past || d.today) && status !== 'HOLIDAY' && status !== 'LEAVE' && !(d.today && !rec);
    if (counted) expectedDays += 1;
    if (status === 'LEAVE') leaveDays += 1;
    if (status === 'ABSENT') absentDays += 1;
    if (rec && credit[rec.status]) {
      workedDays += dayCredit(rec); hours += rec.workHours || 0;
      if (rec.checkIn?.at) { if (rec.onTime === false) { lateDays += 1; lateMinutes += rec.lateMinutes || 0; } else onTimeDays += 1; }
    }
    if (d.working && (d.past || (d.today && rec))) {
      if (rec && credit[rec.status]) { streak += 1; bestStreak = Math.max(bestStreak, streak); } else if (status !== 'LEAVE' && status !== 'HOLIDAY') streak = 0;
    }
    return { day: d.day, weekday: d.weekday, status, late: !!(rec && rec.onTime === false && rec.status === 'PRESENT'), loginTime: rec?.loginTime || null, today: d.today, future: !d.past && !d.today };
  });
  const attendance = { tracked: raw.attendance.length > 0, workedDays, expectedDays, leaveDays, absentDays, hours: round(hours, 1), avgHours: workedDays ? round(hours / workedDays, 1) : 0, streak, bestStreak, lateDays, onTimeDays, avgLateMinutes: lateDays ? Math.round(lateMinutes / lateDays) : 0, workedDays: round(workedDays, 1), calendar: win.days.length <= 42 ? calendar : [] };

  // Calls and leads
  const calls = raw.calls || { total: 0, connected: 0, seconds: 0, timed: 0, about: 0, leads: [], prospects: 0 };
  const workingSoFar = win.days.filter((d) => d.working && (d.past || d.today)).length;
  const calling = { total: calls.total, connected: calls.connected, talkMinutes: round(calls.seconds / 60), talkSeconds: calls.seconds, timedCalls: calls.timed, aboutSeconds: calls.about, goal: RULES.callsPerDay * Math.max(attendance.tracked ? attendance.expectedDays : workingSoFar, 0), toProspect: calls.prospects, perDay: workingSoFar ? round(calls.total / workingSoFar, 1) : 0 };
  const assigned = raw.leadsAssigned.length;
  const assignedIds = new Set(raw.leadsAssigned.map((l) => String(l._id)));
  const contacted = (calls.leads || []).filter((l) => assignedIds.has(String(l))).length;
  const leads = { assigned, contacted, uncontacted: Math.max(0, assigned - contacted), touched: (calls.leads || []).filter(Boolean).length };

  // Pipeline
  const p = raw.prospects || {};
  const pipeline = {
    prospectsAdded: p.added?.[0]?.n || 0,
    prospectsWon: p.won?.[0]?.n || 0,
    prospectsActive: p.active?.[0]?.n || 0,
    meetings: total(raw.appts),
    meetingsHeld: count(raw.appts, MET_APPT),
    meetingsMissed: count(raw.appts, MISSED_APPT),
    followups: total(raw.followups),
    followupsDone: count(raw.followups, ['Completed']),
    followupsMissed: count(raw.followups, ['Missed']),
    quotations: raw.quotes,
  };

  // ── Factors ──
  const W = RULES.weights;
  const f = [];
  f.push({ key: 'sales', label: 'Sales vs target', weight: W.sales, applies: target > 0, score: pct(reachedValue, target), detail: target > 0 ? `₹${reachedValue.toLocaleString('en-IN')} of ₹${target.toLocaleString('en-IN')}` : `No target set for this ${win.unit}` });
  f.push({ key: 'collection', label: 'Collections', weight: W.collection, applies: sales.value > 0 || collection.collected > 0, score: sales.value > 0 ? pct(collection.verified, sales.value) : (collection.verified > 0 ? 100 : 0), detail: `₹${collection.verified.toLocaleString('en-IN')} verified of ₹${sales.value.toLocaleString('en-IN')} booked` });
  f.push({ key: 'attendance', label: 'Attendance', weight: W.attendance, applies: attendance.tracked && attendance.expectedDays > 0, score: pct(workedDays, attendance.expectedDays), detail: attendance.tracked ? `${round(workedDays, 1)} of ${attendance.expectedDays} working days${lateDays ? `, ${lateDays} late (half credit)` : ''}` : 'Attendance not recorded' });
  f.push({ key: 'calls', label: 'Calls made', weight: W.calls, applies: calling.total > 0 || assigned > 0, score: pct(calling.total, calling.goal), detail: `${calling.total} calls, goal ${calling.goal}` });
  f.push({ key: 'leads', label: 'Leads contacted', weight: W.leads, applies: assigned > 0, score: pct(contacted, assigned), detail: assigned ? `${contacted} of ${assigned} assigned leads` : 'No leads assigned' });
  const pipeParts = [];
  if (pipeline.meetings) pipeParts.push(pct(pipeline.meetingsHeld, pipeline.meetings - 0));
  if (pipeline.followups) pipeParts.push(pct(pipeline.followupsDone, pipeline.followups));
  const pipeActivity = pipeline.prospectsAdded + pipeline.meetings + pipeline.followups + pipeline.quotations + pipeline.prospectsWon;
  const pipeScore = pipeParts.length ? pipeParts.reduce((a, b) => a + b, 0) / pipeParts.length : (pipeActivity > 0 ? 100 : 0);
  // Open prospects are counted as of today, so they say nothing about a past month.
  f.push({ key: 'pipeline', label: 'Pipeline work', weight: W.pipeline, applies: pipeActivity > 0 || (win.isCurrent && pipeline.prospectsActive > 0), score: Math.min(100, pipeScore + Math.min(20, pipeline.prospectsWon * 5)), detail: `${pipeline.meetingsHeld} meetings held, ${pipeline.followupsDone} follow-ups done, ${pipeline.prospectsWon} won` });

  const used = f.filter((x) => x.applies);
  const weightSum = used.reduce((s, x) => s + x.weight, 0);
  f.forEach((x) => { x.score = round(x.score); x.share = x.applies && weightSum ? round((x.weight / weightSum) * 100, 1) : 0; x.points = round((x.score * x.share) / 100, 1); });
  const score = weightSum ? round(used.reduce((s, x) => s + x.points, 0)) : null;
  const level = score == null ? null : LEVELS.find((l) => score >= l.min);

  // Target pace
  const workingLeft = win.days.filter((d) => d.working && !d.past).length;
  const workingTotal = win.days.filter((d) => d.working).length;
  const remaining = Math.max(0, target - reachedValue);
  // Where sales should be by now if the target were spread evenly over working days.
  const paceShare = win.isFuture ? 0 : (workingTotal ? (workingTotal - workingLeft) / workingTotal : 1);
  const paceValue = round(target * paceShare);
  const targetStatus = {
    target,
    achieved: reachedValue,
    percent: target > 0 ? round((reachedValue / target) * 100, 1) : null,
    reached: target > 0 && reachedValue >= target,
    remaining,
    workingDaysLeft: workingLeft,
    workingDaysTotal: workingTotal,
    neededPerDay: remaining > 0 && workingLeft > 0 ? round(remaining / workingLeft) : 0,
    paceValue,
    pacePercent: round(paceShare * 100, 1),
    aheadBy: round(reachedValue - paceValue),
  };

  return { score, level, factors: f, sales, target: targetStatus, collection, attendance, calling, leads, pipeline, unit: win.unit };
}

// Badges earned this month: small wins worth celebrating.
function badges(r) {
  const out = [];
  if (r.target.reached) out.push({ key: 'target', label: 'Target smashed', detail: `${r.target.percent}% of target` });
  if (r.attendance.tracked && r.attendance.expectedDays >= 5 && r.attendance.workedDays >= r.attendance.expectedDays) out.push({ key: 'attendance', label: 'Full attendance', detail: `${r.attendance.workedDays} of ${r.attendance.expectedDays} days` });
  if (r.attendance.bestStreak >= 10) out.push({ key: 'streak', label: `${r.attendance.bestStreak}-day streak`, detail: 'Days present in a row' });
  if (r.calling.total >= 100) out.push({ key: 'calls', label: `${Math.floor(r.calling.total / 100) * 100}+ calls`, detail: `${r.calling.connected} real conversations` });
  if (r.leads.assigned >= 5 && r.leads.uncontacted === 0) out.push({ key: 'leads', label: 'Every lead called', detail: `${r.leads.assigned} of ${r.leads.assigned}` });
  if (r.sales.value > 0 && r.collection.verified >= r.sales.value) out.push({ key: 'collection', label: 'Fully collected', detail: 'All money booked is in' });
  if (r.pipeline.prospectsWon >= 3) out.push({ key: 'closer', label: 'Closer', detail: `${r.pipeline.prospectsWon} deals won` });
  return out;
}

// One coaching line: the factor with the most points still on the table.
function nextStep(r) {
  if (r.target.target > 0 && !r.target.reached && r.target.workingDaysLeft > 0) {
    return `Book ₹${r.target.neededPerDay.toLocaleString('en-IN')} a day for the next ${r.target.workingDaysLeft} working days to reach your target.`;
  }
  const gaps = r.factors.filter((x) => x.applies && x.score < 100).sort((a, b) => (100 - b.score) * b.share - (100 - a.score) * a.share);
  const g = gaps[0];
  if (!g) return r.score != null ? 'Everything is at 100%. Keep this pace.' : `Nothing recorded yet this ${r.unit}. Your first call, meeting or order starts the score.`;
  const tips = {
    sales: 'Turn your warmest prospects into orders: sales carry the most weight.',
    collection: `Follow up on payments: ₹${Math.max(0, r.sales.value - r.collection.verified).toLocaleString('en-IN')} booked is not collected yet.`,
    attendance: 'Showing up every working day lifts your score fastest.',
    calls: `Aim for ${RULES.callsPerDay} calls a day; you're averaging ${r.calling.perDay}.`,
    leads: `${r.leads.uncontacted} assigned lead${r.leads.uncontacted === 1 ? ' is' : 's are'} still waiting for a first call.`,
    pipeline: 'Close out pending follow-ups and meetings to lift your pipeline score.',
  };
  return tips[g.key];
}

const monthKeyOf = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

/**
 * Report for one person over a period: { month: 'YYYY-MM' } | { year: 'YYYY' } | { from, to }
 * (a plain 'YYYY-MM' string still works). Trend: six months for a month, every month so far
 * for a year, none for custom dates. "Previous" is the period just before, of the same length.
 */
async function reportFor(userId, period, tz) {
  tz = safeTz(tz);
  const win = periodWindow(period, tz);
  const user = await User.findById(userId).select('name role department profileImage dateOfJoining employeeId').lean();
  if (!user) return null;
  const r = build(await collect(userId, win), win, tz);
  const point = (w, x, current = false) => ({ month: w.key, label: w.label, score: x.score, sales: x.sales.value, target: x.target.target, ...(current ? { current: true } : {}) });

  const trend = [];
  let prevScore = null;
  if (win.kind === 'month') {
    for (let i = 5; i >= 1; i -= 1) {
      const d = new Date(Date.UTC(win.y, win.m - 1 - i, 15));
      const w = monthWindow(monthKeyOf(d.getUTCFullYear(), d.getUTCMonth() + 1), tz);
      trend.push(point(w, build(await collect(userId, w), w, tz)));
    }
    trend.push(point(win, r, true));
    prevScore = trend[trend.length - 2]?.score ?? null;
  } else {
    if (win.kind === 'year') {
      const nowKey = localDayKey(new Date(), tz).slice(0, 7);
      for (let m = 1; m <= 12; m += 1) {
        const k = monthKeyOf(win.y, m);
        if (k > nowKey) break;
        const w = monthWindow(k, tz);
        trend.push(point(w, build(await collect(userId, w), w, tz)));
      }
    }
    const pw = previousWindow(win, tz);
    prevScore = build(await collect(userId, pw), pw, tz).score ?? null;
  }
  const best = win.kind === 'month' ? trend.filter((t) => !t.current && t.score != null).reduce((m, t) => Math.max(m, t.score), 0) : 0;

  return {
    person: { _id: user._id, name: user.name, role: user.role, department: user.department, profileImage: user.profileImage, employeeId: user.employeeId, dateOfJoining: user.dateOfJoining },
    month: { key: win.key, label: win.label, isCurrent: win.isCurrent, isFuture: win.isFuture },
    period: { kind: win.kind, unit: win.unit, key: win.key, label: win.label, from: win.firstKey, to: win.lastKey, days: win.days.length, isCurrent: win.isCurrent },
    ...r,
    level: r.level,
    badges: badges(r),
    nextStep: nextStep(r),
    trend,
    compare: { previousScore: prevScore, personalBest: best || null, isPersonalBest: r.score != null && best > 0 && r.score > best },
    rules: { weights: RULES.weights, callsPerDay: RULES.callsPerDay, targetOrderTypes: RULES.targetOrderTypes.filter(Boolean) },
  };
}

// Score only (for the team ranking), for the same kinds of period as reportFor.
async function scoreFor(userId, period, tz) {
  tz = safeTz(tz);
  const win = periodWindow(period, tz);
  const r = build(await collect(userId, win), win, tz);
  return {
    score: r.score, level: r.level, sales: r.sales.value, target: r.target, collected: r.collection.verified, calls: r.calling.total, attendance: r.attendance,
    // Extra detail for the team view (no further queries: all of it is already built above).
    orders: r.sales.orders, pending: r.collection.pending, connected: r.calling.connected, talkMinutes: r.calling.talkMinutes,
    pipeline: r.pipeline, leads: r.leads, factors: r.factors.map((x) => ({ key: x.key, label: x.label, applies: x.applies, score: x.score })),
  };
}

module.exports = { targetFor, safeTz, ORDERS, ORDER_DAY, NOT_BOOKED, countsToTarget, reportFor, scoreFor, monthWindow, periodWindow, RULES, LEVELS };
