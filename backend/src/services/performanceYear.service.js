// A year of targets and sales, month by month, for one person or a whole team.
// Every rule (which orders count, which day they count on, how a target is split over months)
// comes from performanceReport.service, so a month here always equals the same month there.
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Target = require('../domains/targets/target.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const WhatsAppMessage = require('../domains/whatsapp/message.model');
const Payslip = require('../domains/hr/payslip.model');
const { MADE } = require('../domains/telecrm/services/callRules');
const { monthWindow, targetFor, safeTz, ORDERS, ORDER_DAY, NOT_BOOKED, countsToTarget } = require('./performanceReport.service');

// Order types are free text on imported orders, so every wording lands in one of these.
const groupOf = (type) => {
  if (countsToTarget(type)) return 'newRetail';
  if (/corporate/.test(type)) return 'corporate';
  const agent = /agent|channel|partner/.test(type);
  if (/renew/.test(type)) return agent ? 'renewalAgent' : 'renewal';
  return agent ? 'agent' : 'other';
};

/**
 * { year, thisMonth, latestYear, people: [{ id, months: [12] }] }
 * A month holds only the figures that are not zero. latestYear is sent when the year has no sales.
 */
async function yearFor(userIds, year, tz) {
  tz = safeTz(tz);
  const thisMonth = monthWindow(null, tz).key;
  const y = Number(year) || Number(thisMonth.slice(0, 4));
  const ids = userIds.map((i) => new mongoose.Types.ObjectId(String(i)));
  const windows = Array.from({ length: 12 }, (_, i) => monthWindow(`${y}-${String(i + 1).padStart(2, '0')}`, tz));
  const inYear = { $gte: windows[0].start, $lt: windows[11].end };
  const month = (field) => ({ $dateToString: { date: field, format: '%Y-%m', timezone: tz } });
  const tally = (Model, who, day, match) => Model.aggregate([{ $match: { ...match, [who]: { $in: ids }, [day]: inYear } }, { $group: { _id: { who: `$${who}`, month: month(`$${day}`) }, n: { $sum: 1 } } }]);

  const [orders, targets, prospects, calls, messages] = await Promise.all([
    Order.aggregate([
      { $match: { ...ORDERS, salesExec: { $in: ids }, status: { $nin: NOT_BOOKED } } },
      { $addFields: { _d: ORDER_DAY } },
      { $match: { _d: inYear } },
      { $group: {
        _id: { who: '$salesExec', month: month('$_d'), type: { $toLower: { $ifNull: ['$orderType', ''] } } },
        count: { $sum: 1 }, value: { $sum: { $ifNull: ['$grandTotal', 0] } },
        received: { $sum: { $ifNull: ['$totalPaid', 0] } }, due: { $sum: { $ifNull: ['$balanceDue', 0] } }, settled: { $sum: { $ifNull: ['$settledAmount', 0] } },
      } },
    ]),
    Target.find({ employee: { $in: ids }, startDate: { $lt: windows[11].end }, endDate: { $gte: windows[0].start } }).select('employee targetType period startDate endDate targetValue').lean(),
    Prospect.aggregate([
      { $match: { isDeleted: { $ne: true }, $or: [{ assignedTo: { $in: ids } }, { firstOwner: { $in: ids } }] } },
      { $addFields: { _who: { $ifNull: ['$firstOwner', '$assignedTo'] }, _d: { $ifNull: ['$createdAt', '$updatedAt'] } } },
      { $match: { _who: { $in: ids }, _d: inYear } },
      { $group: { _id: { who: '$_who', month: month('$_d') }, n: { $sum: 1 } } },
    ]),
    tally(LeadCall, 'callerId', 'startTime', MADE),
    tally(WhatsAppMessage, 'user', 'at', { by: 'staff', status: { $ne: 'failed' } }),
  ]);

  const board = new Map(ids.map((i) => [String(i), windows.map((w) => ({ key: w.key }))]));
  const cell = (id) => board.get(String(id.who))?.[Number(id.month.slice(5)) - 1];
  const add = (o, k, n) => { if (n) o[k] = Math.round(((o[k] || 0) + n) * 100) / 100; };
  orders.forEach((r) => {
    const c = cell(r._id); if (!c) return;
    const g = groupOf(r._id.type);
    c.types = c.types || {}; c.types[g] = c.types[g] || { count: 0, value: 0 };
    add(c.types[g], 'count', r.count); add(c.types[g], 'value', r.value);
    add(c, 'orders', r.count); add(c, 'value', r.value);
    if (g === 'newRetail') { add(c, 'achieved', r.value); add(c, 'received', r.received); add(c, 'due', r.due); add(c, 'settled', r.settled); }
  });
  [['prospects', prospects], ['calls', calls], ['messages', messages]].forEach(([k, rows]) => rows.forEach((r) => { const c = cell(r._id); if (c) add(c, k, r.n); }));
  const mine = new Map();
  targets.forEach((t) => { const k = String(t.employee); mine.set(k, [...(mine.get(k) || []), t]); });
  mine.forEach((list, k) => windows.forEach((w, i) => add(board.get(k)[i], 'target', targetFor(list, w, tz))));

  let latestYear = null;
  if (!orders.length) {
    const [last] = await Order.aggregate([
      { $match: { ...ORDERS, salesExec: { $in: ids }, status: { $nin: NOT_BOOKED } } }, { $addFields: { _d: ORDER_DAY } },
      { $match: { _d: { $lt: windows[0].start } } }, { $group: { _id: null, d: { $max: '$_d' } } },
    ]);
    if (last?.d) latestYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric' }).format(last.d));
  }
  return { year: y, thisMonth, latestYear, people: [...board].map(([id, months]) => ({ id, months })) };
}

/** Salary really paid for the year's months. Only for people who may open payroll. */
async function salaryPaid(userId, year) {
  const slips = await Payslip.find({ employee: userId, year, status: 'PAID' }).select('month basicSalary netPay').sort({ month: 1 }).lean();
  return { months: slips.length, paid: Math.round(slips.reduce((s, p) => s + (p.netPay || 0), 0)), basic: slips[slips.length - 1]?.basicSalary || 0 };
}

module.exports = { yearFor, salaryPaid };
