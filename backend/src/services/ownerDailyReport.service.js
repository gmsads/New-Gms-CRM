// Owner's Daily Report: everything the owner checks each morning, for one IST day, in one call.
//
// Every number follows the same rule as the page it links to, so a tile and the list
// behind it always agree:
//   - advance approvals   OrderApproval status Pending          (/approvals/advance-payments)
//   - payments to verify  Payment status Pending                 (/approvals/payment-verification)
//   - orders to verify    Order verificationStatus Pending       (/approvals/order-verification)
//   - leave requests      Leave status PENDING (waiting for HR)  (/hr/leave)
//   - late deliveries     orderAttention.LATE_MATCH              (dashboard "Needs attention")
//   - attendance          the attendance board's day and states  (/attendance)
// Money collected comes from each order's paymentRecords: they include the advance taken
// when the order is created, which has no separate Payment document.
// Aggregates skip the soft-delete plugin, so every pipeline filters isDeleted by hand.
const Order = require('../domains/orders/order.model');
const Payment = require('../domains/payments/payment.model');
const OrderApproval = require('../domains/approvals/approval.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Lead = require('../domains/telecrm/models/lead.model');
const LeadCall = require('../domains/telecrm/models/leadCall.model');
const Leave = require('../domains/hr/leave.model');
const Attendance = require('../domains/hr/attendance.model');
const Target = require('../domains/targets/target.model');
const User = require('../domains/users/user.model');
const self = require('./selfAttendance.service');
const { CANCELLED, LATE_MATCH, DAY_MS } = require('./orderAttention');
const { isLate, lateMinutes } = require('./lateness');
const { getDepartments } = require('./departmentDailyReport.service');
// Same rule as the performance score: a call counts as connected from this many seconds.
const CONNECTED_SECS = require('./performanceReport.service').RULES.connectedCallSeconds;

const TZ = 'Asia/Kolkata';
const LIVE = { isDeleted: { $ne: true } };
const NOT_CANCELLED = { status: { $nin: CANCELLED } };
const ORDER_DATE = { $ifNull: ['$createdAt', { $ifNull: ['$date', '$orderDate'] }] };
const PROSPECT_DATE = { $ifNull: ['$createdAt', { $ifNull: ['$date', '$updatedAt'] }] };
const APPT_DATE = { $ifNull: ['$date', { $ifNull: ['$createdAt', '$startTime'] }] };
const APPT_MET = ['SALE_CONFIRMED', 'LOST', 'FOLLOWUP_REQUIRED'];
const APPT_CANCELLED = ['CANCELLED', 'CLIENT_NOT_AVAILABLE'];
const SALES_PEOPLE = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const INACTIVE = ['INACTIVE', 'SUSPENDED', 'TERMINATED'];

// ── IST day helpers (independent of the server's own clock zone) ──────────────────────
const istStart = (key) => new Date(`${key}T00:00:00+05:30`);
const addDays = (key, n) => new Date(istStart(key).getTime() + n * DAY_MS + 5.5 * 3600e3).toISOString().slice(0, 10);
const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const monthStartKey = (key) => `${key.slice(0, 7)}-01`;
const nextMonthKey = (key) => { const [y, m] = key.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; };
const win = (from, to) => ({ $gte: from, $lt: to });

const sumOrders = (from, to) => Order.aggregate([
  { $match: { ...LIVE, ...NOT_CANCELLED } },
  { $addFields: { _d: ORDER_DATE } },
  { $match: { _d: win(from, to) } },
  { $group: { _id: null, count: { $sum: 1 }, value: { $sum: { $ifNull: ['$grandTotal', 0] } } } },
]).then((r) => ({ count: r[0]?.count || 0, value: r[0]?.value || 0 }));

const sumCollected = (from, to) => Order.aggregate([
  { $match: { ...LIVE, ...NOT_CANCELLED, 'paymentRecords.receivedAt': win(from, to) } },
  { $unwind: '$paymentRecords' },
  { $match: { 'paymentRecords.receivedAt': win(from, to), 'paymentRecords.status': { $ne: 'Rejected' } } },
  {
    $group: {
      _id: null,
      amount: { $sum: '$paymentRecords.amount' },
      count: { $sum: 1 },
      verified: { $sum: { $cond: [{ $eq: ['$paymentRecords.status', 'Verified'] }, '$paymentRecords.amount', 0] } },
    },
  },
]).then((r) => ({ amount: r[0]?.amount || 0, count: r[0]?.count || 0, verified: r[0]?.verified || 0 }));

/**
 * @param {string} [dateKey] 'YYYY-MM-DD' (IST); defaults to today
 * @param {Date}   [now]
 */
exports.getOwnerDailyReport = async (dateKey, now = new Date()) => {
  const todayKey = self.dayKey(now);
  const key = /^\d{4}-\d{2}-\d{2}$/.test(dateKey || '') && dateKey <= todayKey ? dateKey : todayKey;
  const isToday = key === todayKey;
  const start = istStart(key);
  const end = istStart(addDays(key, 1));
  const prevStart = istStart(addDays(key, -1));
  const monthStart = istStart(monthStartKey(key));
  const monthEnd = istStart(nextMonthKey(key));
  const trendStart = istStart(addDays(key, -6));
  // "So far" ends at the end of the chosen day (or now, for today).
  const cutoff = isToday ? now : end;
  const dayOfMonth = Number(key.slice(8, 10));
  const monthShare = dayOfMonth / daysInMonth(key);

  const [
    booked, bookedPrev, collected, collectedPrev, mtdSales, mtdCollected,
    topOrders, byMethod, receivables, late,
    leads, calls, prospects, appts, quotes,
    advanceApprovals, paymentsToVerify, ordersToVerify, leaveRequests,
    trendOrders, trendCash, monthTargets,
  ] = await Promise.all([
    sumOrders(start, end),
    sumOrders(prevStart, start),
    sumCollected(start, end),
    sumCollected(prevStart, start),
    sumOrders(monthStart, cutoff),
    sumCollected(monthStart, cutoff),
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED } },
      { $addFields: { _d: ORDER_DATE } },
      { $match: { _d: win(start, end) } },
      { $sort: { grandTotal: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'users', localField: 'salesExec', foreignField: '_id', as: 'u' } },
      { $project: { orderNumber: 1, grandTotal: 1, advancePaid: 1, balanceDue: 1, orderType: 1, 'clientSnapshot.name': 1, 'clientSnapshot.company': 1, 'u.name': 1 } },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED, 'paymentRecords.receivedAt': win(start, end) } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': win(start, end), 'paymentRecords.status': { $ne: 'Rejected' } } },
      { $group: { _id: '$paymentRecords.method', amount: { $sum: '$paymentRecords.amount' }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
    ]),
    // Money still owed on live orders, as of now; and how much of it is over 60 days old.
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED, balanceDue: { $gt: 0 } } },
      { $addFields: { _d: ORDER_DATE } },
      {
        $group: {
          _id: null,
          amount: { $sum: '$balanceDue' },
          orders: { $sum: 1 },
          old: { $sum: { $cond: [{ $lt: ['$_d', new Date(now.getTime() - 60 * DAY_MS)] }, '$balanceDue', 0] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, ...LATE_MATCH(now) } },
      { $group: { _id: null, count: { $sum: 1 }, value: { $sum: { $ifNull: ['$grandTotal', 0] } } } },
    ]),
    Lead.countDocuments({ createdAt: win(start, end) }),
    LeadCall.aggregate([
      { $match: { ...LIVE, startTime: win(start, end) } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          connected: { $sum: { $cond: [{ $gte: [{ $ifNull: ['$durationSeconds', 0] }, CONNECTED_SECS] }, 1, 0] } },
          talkSeconds: { $sum: { $ifNull: ['$durationSeconds', 0] } },
          interested: { $sum: { $cond: ['$interested', 1, 0] } },
        },
      },
    ]),
    Prospect.aggregate([
      { $match: LIVE },
      { $addFields: { _d: PROSPECT_DATE } },
      { $match: { _d: win(start, end) } },
      { $group: { _id: null, count: { $sum: 1 }, hot: { $sum: { $cond: [{ $eq: ['$priority', 'Hot'] }, 1, 0] } } } },
    ]),
    Appointment.aggregate([
      { $match: LIVE },
      { $addFields: { _d: APPT_DATE } },
      { $match: { _d: win(start, end) } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          met: { $sum: { $cond: [{ $in: ['$status', APPT_MET] }, 1, 0] } },
          won: { $sum: { $cond: [{ $eq: ['$status', 'SALE_CONFIRMED'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $in: ['$status', APPT_CANCELLED] }, 1, 0] } },
        },
      },
    ]),
    Quotation.aggregate([
      { $match: { ...LIVE, createdAt: win(start, end) } },
      { $group: { _id: null, count: { $sum: 1 }, value: { $sum: { $ifNull: ['$totalAmount', 0] } } } },
    ]),
    OrderApproval.countDocuments({ status: 'Pending' }),
    Payment.countDocuments({ status: 'Pending' }),
    Order.countDocuments({ verificationStatus: 'Pending' }),
    Leave.countDocuments({ status: 'PENDING' }),
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED } },
      { $addFields: { _d: ORDER_DATE } },
      { $match: { _d: win(trendStart, end) } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$_d', timezone: TZ } }, value: { $sum: { $ifNull: ['$grandTotal', 0] } }, count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED, 'paymentRecords.receivedAt': win(trendStart, end) } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': win(trendStart, end), 'paymentRecords.status': { $ne: 'Rejected' } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$paymentRecords.receivedAt', timezone: TZ } }, amount: { $sum: '$paymentRecords.amount' } } },
    ]),
    // Revenue targets that cover the chosen day: the company target is their sum.
    Target.find({ targetType: 'Revenue Target', startDate: { $lt: end }, endDate: { $gte: start } })
      .select('employee targetValue startDate endDate period').lean(),
  ]);

  // ── People: attendance for the day (same states as the attendance board) ─────────────
  const people = await User.find({ status: { $nin: INACTIVE }, role: { $nin: self.EXEMPT_ROLES } })
    .select('name role department profileImage').sort({ name: 1 }).lean();
  // Any time inside the IST day: self check-in stores 00:00 UTC, HR marking and the login flow other times.
  const att = await Attendance.find({ employee: { $in: people.map((p) => p._id) }, date: win(start, end) }).sort({ date: 1 }).lean();
  const attBy = new Map(att.map((r) => [String(r.employee), r]));
  const stateOf = (p) => {
    const r = attBy.get(String(p._id));
    if (r && ['LEAVE', 'HOLIDAY'].includes(r.status)) return 'LEAVE';
    if (r && r.status === 'ABSENT') return 'ABSENT';
    if (r) return isLate(r) ? 'LATE' : 'ON_TIME';
    return isToday ? 'NOT_IN' : 'ABSENT';
  };
  const attendance = { total: people.length, present: 0, late: 0, leave: 0, absent: 0, field: 0, lateList: [], absentList: [] };
  people.forEach((p) => {
    const s = stateOf(p);
    const r = attBy.get(String(p._id));
    if (s === 'ON_TIME' || s === 'LATE') attendance.present += 1;
    if (s === 'LATE') { attendance.late += 1; attendance.lateList.push({ id: String(p._id), name: p.name, role: p.role, minutes: lateMinutes(r) || 0 }); }
    if (s === 'LEAVE') attendance.leave += 1;
    if (s === 'NOT_IN' || s === 'ABSENT') { attendance.absent += 1; attendance.absentList.push({ id: String(p._id), name: p.name, role: p.role }); }
    if (r?.mode === 'FIELD' && r?.checkIn?.at) attendance.field += 1;
  });
  attendance.lateList.sort((a, b) => b.minutes - a.minutes);

  // ── Sales team: what each person did on the day ───────────────────────────────────────
  const team = people.filter((p) => SALES_PEOPLE.includes(p.role));
  const teamIds = team.map((p) => p._id);
  const [tOrders, tCash, tCalls, tAppts, tQuotes] = await Promise.all([
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED, salesExec: { $in: teamIds } } },
      { $addFields: { _d: ORDER_DATE } },
      { $match: { _d: win(start, end) } },
      { $group: { _id: '$salesExec', orders: { $sum: 1 }, value: { $sum: { $ifNull: ['$grandTotal', 0] } } } },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, ...NOT_CANCELLED, 'paymentRecords.receivedAt': win(start, end) } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': win(start, end), 'paymentRecords.status': { $ne: 'Rejected' }, 'paymentRecords.receivedBy': { $in: teamIds } } },
      { $group: { _id: '$paymentRecords.receivedBy', amount: { $sum: '$paymentRecords.amount' } } },
    ]),
    LeadCall.aggregate([
      { $match: { ...LIVE, startTime: win(start, end), callerId: { $in: teamIds } } },
      { $group: { _id: '$callerId', calls: { $sum: 1 }, connected: { $sum: { $cond: [{ $gte: [{ $ifNull: ['$durationSeconds', 0] }, CONNECTED_SECS] }, 1, 0] } } } },
    ]),
    Appointment.aggregate([
      { $match: LIVE },
      { $addFields: { _d: APPT_DATE, _owner: { $ifNull: ['$assignedTo', '$createdBy'] } } },
      { $match: { _d: win(start, end), _owner: { $in: teamIds } } },
      { $group: { _id: '$_owner', appointments: { $sum: 1 }, met: { $sum: { $cond: [{ $in: ['$status', APPT_MET] }, 1, 0] } } } },
    ]),
    Quotation.aggregate([
      { $match: { ...LIVE, createdAt: win(start, end), executive: { $in: teamIds } } },
      { $group: { _id: '$executive', quotations: { $sum: 1 } } },
    ]),
  ]);
  const by = (rows) => new Map(rows.map((r) => [String(r._id), r]));
  const O = by(tOrders); const C = by(tCash); const L = by(tCalls); const A = by(tAppts); const Q = by(tQuotes);

  // Pace against each person's revenue target: achieved so far vs the share of the target
  // the calendar says should be done by the end of the chosen day.
  const targetsBy = new Map();
  monthTargets.forEach((t) => { const k = String(t.employee); if (!targetsBy.has(k)) targetsBy.set(k, []); targetsBy.get(k).push(t); });
  const paceRows = await Promise.all(team.map(async (p) => {
    const ts = targetsBy.get(String(p._id)) || [];
    if (!ts.length) return null;
    let target = 0; let expected = 0; let achieved = 0;
    await Promise.all(ts.map(async (t) => {
      const span = Math.max(1, new Date(t.endDate) - new Date(t.startDate));
      const share = Math.min(1, Math.max(0, (cutoff - new Date(t.startDate)) / span));
      const [r] = await Order.aggregate([
        { $match: { ...LIVE, ...NOT_CANCELLED, salesExec: p._id } },
        { $addFields: { _d: ORDER_DATE } },
        { $match: { _d: win(new Date(t.startDate), new Date(Math.min(cutoff, new Date(t.endDate)))) } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$grandTotal', 0] } } } },
      ]);
      target += t.targetValue || 0; expected += (t.targetValue || 0) * share; achieved += r?.total || 0;
    }));
    return { id: String(p._id), target, expected: Math.round(expected), achieved };
  }));
  const pace = new Map(paceRows.filter(Boolean).map((r) => [r.id, r]));

  const teamRows = team.map((p) => {
    const k = String(p._id);
    const o = O.get(k) || {}; const l = L.get(k) || {}; const a = A.get(k) || {};
    const pc = pace.get(k) || null;
    const row = {
      id: k, name: p.name, role: p.role, photo: p.profileImage || null, attendance: stateOf(p),
      calls: l.calls || 0, connected: l.connected || 0,
      appointments: a.appointments || 0, met: a.met || 0,
      quotations: Q.get(k)?.quotations || 0,
      orders: o.orders || 0, value: o.value || 0,
      collected: C.get(k)?.amount || 0,
      pace: pc ? { ...pc, pct: pc.expected ? Math.round((pc.achieved / pc.expected) * 100) : null } : null,
    };
    row.active = row.calls + row.appointments + row.quotations + row.orders + (row.collected ? 1 : 0) > 0;
    return row;
  }).sort((x, y) => y.value - x.value || y.collected - x.collected || (y.calls + y.appointments * 5) - (x.calls + x.appointments * 5));

  // Every department, person by person.
  const departments = await getDepartments({ start, end, people, stateOf, team: teamRows });

  // Company month: sum of the revenue targets that cover the chosen day.
  const companyTarget = monthTargets.reduce((s, t) => s + (t.targetValue || 0), 0);
  const trendDays = Array.from({ length: 7 }, (_, i) => addDays(key, i - 6));
  const tO = new Map(trendOrders.map((r) => [r._id, r])); const tC = new Map(trendCash.map((r) => [r._id, r]));
  const rec = receivables[0] || {};
  const c = calls[0] || {}; const ap = appts[0] || {}; const pr = prospects[0] || {}; const qt = quotes[0] || {};

  return {
    date: key,
    isToday,
    generatedAt: now,
    money: {
      booked, bookedPrev, collected, collectedPrev,
      month: {
        sales: mtdSales.value, orders: mtdSales.count, collected: mtdCollected.amount,
        target: companyTarget, expected: Math.round(companyTarget * monthShare),
        dayOfMonth, daysInMonth: daysInMonth(key),
      },
      owed: { amount: rec.amount || 0, orders: rec.orders || 0, over60: rec.old || 0 },
      byMethod: byMethod.map((m) => ({ method: m._id || 'Other', amount: m.amount, count: m.count })),
    },
    pipeline: {
      leads,
      calls: { total: c.total || 0, connected: c.connected || 0, talkMinutes: Math.round((c.talkSeconds || 0) / 60), interested: c.interested || 0 },
      prospects: { count: pr.count || 0, hot: pr.hot || 0 },
      appointments: { total: ap.total || 0, met: ap.met || 0, won: ap.won || 0, cancelled: ap.cancelled || 0 },
      quotations: { count: qt.count || 0, value: qt.value || 0 },
      orders: booked,
    },
    // Live counts (as of now), whatever the chosen day.
    decisions: {
      advanceApprovals, paymentsToVerify, ordersToVerify, leaveRequests,
      lateDeliveries: { count: late[0]?.count || 0, value: late[0]?.value || 0 },
    },
    attendance,
    team: teamRows,
    departments,
    topOrders: topOrders.map((o) => ({
      id: String(o._id), orderNumber: o.orderNumber, client: o.clientSnapshot?.company || o.clientSnapshot?.name || '—',
      value: o.grandTotal || 0, advance: o.advancePaid || 0, due: o.balanceDue || 0, type: o.orderType || null, by: o.u?.[0]?.name || '—',
    })),
    trend: trendDays.map((d) => ({ date: d, sales: tO.get(d)?.value || 0, orders: tO.get(d)?.count || 0, collected: tC.get(d)?.amount || 0 })),
  };
};
