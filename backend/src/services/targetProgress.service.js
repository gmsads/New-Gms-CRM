// Targets: which ones are live, how far each one has got, and the list a person sees on their
// own dashboard. Every screen that shows a target reads its figures from here, so they agree.
//
// Dates are picked as calendar days and stored as 00:00 UTC (05:30 in India), so a target runs
// from the start of its first India day to the end of its last one.
const mongoose = require('mongoose');
const Target = require('../domains/targets/target.model');
const User = require('../domains/users/user.model');
const Order = require('../domains/orders/order.model');
const Visit = require('../domains/field/visits/visit.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Followup = require('../domains/sales/followups/followup.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const { MADE } = require('../domains/telecrm/services/callRules');
const { madeBetween } = require('../domains/field/visits/visitRules');
const { creditedSales } = require('./fieldCredit.service');
const { DAY_MS, dayKey, dayStart, windowOf } = require('../domains/targets/targetDates');

const LIVE = { isDeleted: { $ne: true } };
const CANCELLED = ['Cancelled', 'Canceled'];
// Meetings that count as done for a target.
const APPT_DONE = ['SALE_CONFIRMED', 'LOST', 'FOLLOWUP_REQUIRED', 'CLIENT_NOT_AVAILABLE'];

const totalOf = (rows) => rows[0]?.n || 0;

// One counter per kind of target, by the same rules as the daily sales report. Conversion and
// team performance targets have no counter: their progress is typed in.
const COUNTERS = {
  // Orders closed with a field executive are shared (see fieldCredit.service).
  'Revenue Target': (id, start, end) => creditedSales(id, start, new Date(end.getTime() - 1)),
  'Collection Target': async (id, start, end) => totalOf(await Order.aggregate([
    { $match: { ...LIVE, status: { $nin: CANCELLED }, paymentRecords: { $elemMatch: { receivedAt: { $gte: start, $lt: end }, receivedBy: id } } } },
    { $unwind: '$paymentRecords' },
    { $match: { 'paymentRecords.receivedAt': { $gte: start, $lt: end }, 'paymentRecords.receivedBy': id, 'paymentRecords.status': { $ne: 'Rejected' } } },
    { $group: { _id: null, n: { $sum: '$paymentRecords.amount' } } },
  ])),
  'Calls Target': (id, start, end) => LeadCall.countDocuments({ ...LIVE, ...MADE, callerId: id, startTime: { $gte: start, $lt: end } }),
  'Quotations Target': (id, start, end) => Quotation.countDocuments({ ...LIVE, executive: id, createdAt: { $gte: start, $lt: end } }),
  'Client Visits Target': (id, start, end) => Visit.countDocuments({ assignedTo: id, ...madeBetween(start, end) }),
  'Appointments Target': (id, start, end) => Appointment.countDocuments({ assignedTo: id, status: { $in: APPT_DONE }, updatedAt: { $gte: start, $lt: end } }),
  'Follow-Up Target': async (id, start, end) => totalOf(await Followup.aggregate([
    { $match: { ...LIVE, status: 'Completed', completedAt: { $gte: start, $lt: end }, performedBy: { $in: [id, null] } } },
    { $lookup: { from: 'prospects', localField: 'prospect', foreignField: '_id', as: 'p', pipeline: [{ $project: { assignedTo: 1 } }] } },
    { $match: { $expr: { $eq: [{ $ifNull: ['$performedBy', { $first: '$p.assignedTo' }] }, id] } } },
    { $count: 'n' },
  ])),
};

/** Fills achievedValue with what the person has really done. A higher figure typed by hand wins. */
async function withLiveProgress(target) {
  const emp = target.employee?._id || target.employee;
  const counter = COUNTERS[target.targetType];
  if (!emp || !counter) return target;
  const { start, end } = windowOf(target);
  target.achievedValue = Math.max(target.achievedValue || 0, await counter(new mongoose.Types.ObjectId(String(emp)), start, end));
  return target;
}

// The rupee figure saved on the employee by the HR Control Panel before it also made a target.
async function savedMonthTarget(userId, now) {
  const user = await User.findById(userId).select('monthlyTarget targetMonth').lean();
  const month = dayKey(now).slice(0, 7);
  if (!(user?.monthlyTarget > 0) || user.targetMonth !== month) return null;
  // Any real sales target in the month wins, ended and upcoming ones included.
  if (await Target.exists(salesIn(userId, month))) return null;
  return {
    _id: `month-${month}`, employee: userId, targetType: 'Revenue Target', period: 'Monthly', achievedValue: 0, targetValue: user.monthlyTarget,
    ...monthDates(month), title: monthTitle(month),
  };
}

const monthDates = (month) => {
  const [y, m] = month.split('-').map(Number);
  return { startDate: new Date(Date.UTC(y, m - 1, 1)), endDate: new Date(Date.UTC(y, m, 0)) };
};
const salesIn = (userId, month) => {
  const { startDate, endDate } = monthDates(month);
  return { employee: userId, targetType: 'Revenue Target', startDate: { $lt: new Date(endDate.getTime() + DAY_MS) }, endDate: { $gte: startDate } };
};
const isWholeMonth = (t, month) => {
  const { startDate, endDate } = monthDates(month);
  return dayKey(t.startDate) === dayKey(startDate) && dayKey(t.endDate) === dayKey(endDate);
};
const monthTitle = (month) => `Sales, ${monthDates(month).startDate.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`;

/**
 * One person's targets that have not ended: running now, then those still to start.
 * Decided by the dates, never by the saved status, which only changes when a target is edited.
 */
async function currentTargets(userId, now = new Date()) {
  const rows = (await Target.find({ employee: userId, targetValue: { $gt: 0 }, endDate: { $gte: dayStart(dayKey(now)) } })
    .select('-history').populate('assignedBy', 'name role').sort({ endDate: 1 }).lean()).filter((t) => windowOf(t).end > now);
  const saved = await savedMonthTarget(userId, now);
  if (saved) rows.unshift(saved);
  const list = rows.map((t) => ({ ...t, started: windowOf(t).start <= now }));
  await Promise.all(list.filter((t) => t.started).map(withLiveProgress));
  return list.sort((a, b) => b.started - a.started || (a.started ? 0 : new Date(a.startDate) - new Date(b.startDate)));
}

/** What the dashboard panel needs for each of my targets. Days include today. */
async function myTargets(userId, now = new Date()) {
  const today = dayStart(dayKey(now));
  return (await currentTargets(userId, now)).map((t) => {
    const { start, end } = windowOf(t);
    const days = Math.round((end - start) / DAY_MS);
    const gone = Math.max(0, Math.round((today - start) / DAY_MS));
    return {
      id: String(t._id), title: t.title, type: t.targetType, period: t.period, notes: t.notes || '',
      startDate: t.startDate, endDate: t.endDate,
      goal: t.targetValue, done: t.achievedValue || 0,
      started: t.started, startsIn: t.started ? 0 : Math.round((start - today) / DAY_MS),
      daysLeft: Math.round((end - (t.started ? today : start)) / DAY_MS),
      // Where an even pace would be by the end of yesterday, so a morning never starts "behind".
      expected: (t.targetValue * Math.min(gone, days)) / days,
      counted: Boolean(COUNTERS[t.targetType]),
      setBy: t.assignedBy?.name || '',
    };
  });
}

/**
 * The month's sales figure typed in the HR Control Panel, kept as a real target so the person's
 * dashboard, the target list and the reports all have it. Throws 409 when a sales
 * target with other dates already falls in the month.
 */
async function setMonthSales(employee, value, month, by) {
  const dates = monthDates(month);
  const found = await Target.find(salesIn(employee._id, month));
  const same = found.find((t) => isWholeMonth(t, month));
  if (same) {
    if (same.targetValue === value) return same;
    same.history.push({ action: 'UPDATED', performedBy: by._id, notes: 'Changed in the HR Control Panel', previousValue: { targetValue: same.targetValue }, newValue: { targetValue: value } });
    same.targetValue = value;
    return same.save();
  }
  if (found.length) {
    const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    throw Object.assign(new Error(`${employee.name} already has a sales target of ₹${found[0].targetValue.toLocaleString('en-IN')} from ${day(found[0].startDate)} to ${day(found[0].endDate)}. Change it in Target Assignment.`), { status: 409 });
  }
  if (!value) return null;
  return Target.create({
    title: monthTitle(month), employee: employee._id, role: employee.role, branch: employee.branch || 'HQ', department: employee.department || 'Sales',
    targetType: 'Revenue Target', category: 'Performance', difficultyLevel: 'Mid-Level', period: 'Monthly', ...dates, targetValue: value, weightage: 0,
    assignedBy: by._id, history: [{ action: 'CREATED', performedBy: by._id, notes: 'Set in the HR Control Panel', newValue: { targetValue: value } }],
  });
}

/** Keeps the HR Control Panel figure equal to this month's sales target after a change elsewhere. */
async function syncMonthBox(target, now = new Date()) {
  const month = dayKey(now).slice(0, 7);
  if (target.targetType !== 'Revenue Target' || !isWholeMonth(target, month)) return;
  await User.updateOne({ _id: target.employee }, { monthlyTarget: target.targetValue, targetMonth: month });
}

module.exports = { withLiveProgress, currentTargets, myTargets, setMonthSales, syncMonthBox };
