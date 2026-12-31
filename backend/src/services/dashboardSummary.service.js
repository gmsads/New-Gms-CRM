// Server-side aggregates for the main dashboard and the sidebar badges.
//
// The dashboard used to download every order (up to 5,000), prospect and appointment and
// count them in the browser; the sidebar re-downloaded full prospect/appointment lists
// every 30 s just to show badge numbers. These functions return small grouped rows
// instead, so the payload no longer grows with the data.
//
// Visibility rules mirror the list endpoints exactly (order.controller#list,
// prospect.controller#list, appointmentWorkflow#listAppointments), so the numbers match
// what each role sees in those lists.
const { field: MEETING_OWNER } = require('../utils/meetingOwner');
const { orderScope } = require('../domains/orders/orderOwner');
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const { getAccessibleUserIds } = require('../utils/team.helper');
const { PERMISSIONS } = require('../guards/role.guard');
const lineStage = require('./lineStage');
const { DAY_MS, CANCELLED, NOT_HELD, AGE_BUCKETS, LATE_MATCH } = require('./orderAttention');

const EXEC_ROLES = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'];
const toOid = (ids) => ids.map((id) => new mongoose.Types.ObjectId(String(id)));

// The same date fallbacks the dashboard used client-side (o.createdAt || o.date || ...).
const ORDER_DATE = { $ifNull: ['$createdAt', { $ifNull: ['$date', '$orderDate'] }] };
const PROSPECT_DATE = { $ifNull: ['$createdAt', { $ifNull: ['$date', '$updatedAt'] }] };
const APPT_DATE = { $ifNull: ['$date', { $ifNull: ['$createdAt', '$startTime'] }] };

const safeTimezone = (tz) => {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return 'UTC';
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { return 'UTC'; }
};
const parseDate = (v) => {
  if (!v) return undefined;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d;
};
const range = (from, to) => {
  const r = { $type: 'date' };
  if (from) r.$gte = from;
  if (to) r.$lt = to;
  return r;
};

// A manager's dashboard has two views: 'own' is only what they did themselves, 'team' is everyone
// they can already see (themselves included, like the team lists). Any other value changes nothing.
// Neither can show more than the list pages do: 'own' only narrows.
const SCOPES = ['own', 'team'];
const cleanScope = (v) => (SCOPES.includes(v) ? v : null);
const visibleIds = (user, scope) => (scope === 'own' ? [String(user._id)] : getAccessibleUserIds(user));

async function getScopes(user, scope = null) {
  const ids = await visibleIds(user, scope);
  const oids = ids ? toOid(ids) : null;
  const order = { ...NOT_HELD }; // an order whose client is not approved yet is not a sale
  // Late orders and money still due are work to do, so orders handed over to them count there too.
  let orderWork = { ...NOT_HELD };
  if (oids) {
    order.salesExec = { $in: oids };
    orderWork = { ...NOT_HELD, ...orderScope(oids) };
    if (EXEC_ROLES.includes(user.role)) { order.status = { $ne: 'Pending_Approval' }; orderWork.status = order.status; }
  }
  return {
    // Designers only see orders assigned for design and never financials; production and
    // service roles have no orders:read at all. Neither sees order totals here.
    // A branch head opens the branch's orders on the orders page; this summary counts teams, so it stays without them.
    canOrders: PERMISSIONS['orders:read'].includes(user.role) && !['DESIGNER', 'BRANCH_HEAD'].includes(user.role),
    order,
    orderWork,
    prospect: oids ? { assignedTo: { $in: oids } } : {},
    appointment: oids ? { $or: [{ createdBy: { $in: oids } }, { assignedTo: { $in: oids } }] } : {},
  };
}

// Picture for each top product: by its productId, otherwise by a product with the same name.
// Both product schemas share the 'products' collection (thumbnail/galleryImages or image).
async function productImages(rows) {
  if (!rows.length) return [];
  const col = mongoose.connection.collection('products');
  const ids = rows.map((r) => r.productId).filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(String(id)));
  const names = rows.map((r) => r._id).filter(Boolean);
  const docs = await col.find(
    { $or: [{ _id: { $in: ids } }, { productName: { $in: names } }, { name: { $in: names } }] },
    { projection: { productName: 1, name: 1, thumbnail: 1, galleryImages: 1, image: 1 } },
  ).toArray().catch(() => []);
  const pic = (d) => d && (d.thumbnail || (d.galleryImages || [])[0] || d.image || null);
  return rows.map((r) => {
    const byId = r.productId && docs.find((d) => String(d._id) === String(r.productId));
    const byName = docs.find((d) => (d.productName || d.name) === r._id && pic(d));
    return pic(byId) || pic(byName) || null;
  });
}

const yearsOf = (Model, match, dateExpr, timezone) =>
  Model.aggregate([
    { $match: match },
    { $project: { _d: dateExpr } },
    { $match: { _d: { $type: 'date' } } },
    { $group: { _id: { $year: { date: '$_d', timezone } } } },
  ]).then((rows) => rows.map((r) => r._id));

/**
 * @param {object} user  req.user
 * @param {object} q     { from, to, trendFrom, trendTo, tz, scope } (ISO dates; tz is an IANA zone; scope own|team)
 */
exports.getDashboardSummary = async (user, q = {}) => {
  const timezone = safeTimezone(q.tz);
  const period = range(parseDate(q.from), parseDate(q.to));
  const trend = range(parseDate(q.trendFrom), parseDate(q.trendTo));
  const scope = cleanScope(q.scope);
  const s = await getScopes(user, scope);

  const ordersInPeriod = !s.canOrders ? [{}] : Order.aggregate([
    { $match: s.order },
    { $addFields: { _d: ORDER_DATE } },
    { $match: { _d: period } },
    {
      $facet: {
        groups: [
          {
            $group: {
              _id: { status: '$status', orderType: '$orderType', paymentStatus: '$paymentStatus' },
              count: { $sum: 1 },
              grandTotal: { $sum: { $ifNull: ['$grandTotal', 0] } },
              balanceDue: { $sum: { $ifNull: ['$balanceDue', 0] } },
              settled: { $sum: { $ifNull: ['$settledAmount', 0] } },
            },
          },
        ],
        products: [
          { $unwind: '$lineItems' },
          {
            $group: {
              _id: { $ifNull: ['$lineItems.description', { $ifNull: ['$lineItems.productName', { $ifNull: ['$lineItems.name', 'General Ad Service'] }] }] },
              quantity: { $sum: { $ifNull: ['$lineItems.quantity', 1] } },
              revenue: { $sum: { $ifNull: ['$lineItems.amount', 0] } },
              orderIds: { $addToSet: '$_id' },
              productId: { $first: '$lineItems.productId' },
            },
          },
          { $project: { quantity: 1, revenue: 1, productId: 1, orders: { $size: '$orderIds' } } },
          // By money earned: units are not comparable across products (5 banners vs 3 ad campaigns).
          { $sort: { revenue: -1, quantity: -1, _id: 1 } },
          { $group: { _id: null, n: { $sum: 1 }, rows: { $push: '$$ROOT' } } },
          { $project: { _id: 0, total: [{ n: '$n' }], top: { $slice: ['$rows', 5] } } },
        ],
        // Every job (order line) by where it stands: design, printing, installation, running, done.
        services: [
          { $match: lineStage.LIVE_ORDER },
          { $unwind: '$lineItems' },
          { $group: { _id: lineStage.stageExpr('$lineItems'), count: { $sum: 1 }, orders: { $addToSet: '$_id' } } },
          { $project: { count: 1, orders: { $size: '$orders' } } },
        ],
        // Sales people by order value booked in the period.
        byExec: [
          { $match: { status: { $nin: ['Cancelled', 'Canceled'] }, salesExec: { $ne: null } } },
          { $group: { _id: '$salesExec', revenue: { $sum: { $ifNull: ['$grandTotal', 0] } }, count: { $sum: 1 }, due: { $sum: { $ifNull: ['$balanceDue', 0] } } } },
          { $sort: { revenue: -1 } },
          { $limit: 6 },
          { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } },
          { $project: { revenue: 1, count: 1, due: 1, 'u.name': 1, 'u.profileImage': 1, 'u.avatar': 1 } },
        ],
      },
    },
  ]);

  // Daily buckets for the trend charts (cancelled orders excluded, as the charts did).
  const orderTrend = !s.canOrders ? [] : Order.aggregate([
    { $match: { ...s.order } },
    { $match: { status: { $nin: ['Cancelled', 'Canceled'] } } },
    { $addFields: { _d: ORDER_DATE } },
    { $match: { _d: trend } },
    { $addFields: { _p: { $dateToParts: { date: '$_d', timezone } } } },
    {
      $group: {
        // Day granularity only: grouping on the full parts object split buckets by time.
        _id: { year: '$_p.year', month: '$_p.month', day: '$_p.day' },
        count: { $sum: 1 },
        revenue: { $sum: { $ifNull: ['$grandTotal', 0] } },
        due: { $sum: { $ifNull: ['$balanceDue', 0] } },
        settled: { $sum: { $ifNull: ['$settledAmount', 0] } },
        agent: { $sum: { $cond: [{ $regexMatch: { input: { $ifNull: ['$orderType', ''] }, regex: 'agent', options: 'i' } }, 1, 0] } },
      },
    },
  ]);

  // "Needs attention", as of today (not limited to the chosen period): money still owed,
  // by how long ago the order was placed, the clients who owe most, and late deliveries.
  const now = new Date();
  const receivables = !s.canOrders ? [{}] : Order.aggregate([
    { $match: { $and: [s.orderWork, { status: { $nin: CANCELLED } }, { balanceDue: { $gt: 0 } }] } },
    { $addFields: { _age: { $subtract: [now, ORDER_DATE] } } },
    {
      $facet: {
        ages: [
          {
            $group: {
              _id: {
                $switch: {
                  branches: AGE_BUCKETS.slice(0, -1).map((b) => ({ case: { $lt: ['$_age', b.maxDays * DAY_MS] }, then: b.key })),
                  default: AGE_BUCKETS[AGE_BUCKETS.length - 1].key,
                },
              },
              amount: { $sum: '$balanceDue' },
              count: { $sum: 1 },
            },
          },
        ],
        debtors: [
          {
            $group: {
              _id: { $ifNull: ['$clientSnapshot.phone', '$clientSnapshot.name'] },
              name: { $first: { $ifNull: ['$clientSnapshot.company', '$clientSnapshot.name'] } },
              amount: { $sum: '$balanceDue' },
              count: { $sum: 1 },
            },
          },
          { $match: { _id: { $nin: [null, ''] } } },
          { $sort: { amount: -1 } },
          { $limit: 5 },
        ],
      },
    },
  ]);
  const late = !s.canOrders ? [] : Order.aggregate([
    { $match: { $and: [s.orderWork, LATE_MATCH(now)] } },
    { $group: { _id: null, count: { $sum: 1 }, value: { $sum: { $ifNull: ['$grandTotal', 0] } } } },
  ]);

  const prospectGroups = Prospect.aggregate([
    { $match: s.prospect },
    { $addFields: { _d: PROSPECT_DATE } },
    { $match: { _d: period } },
    { $group: { _id: { priority: '$priority', stage: '$stage' }, count: { $sum: 1 } } },
  ]);

  const appointmentGroups = Appointment.aggregate([
    { $match: s.appointment },
    { $addFields: { _d: APPT_DATE } },
    { $match: { _d: period } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const [ordersRes, trendRows, pRows, aRows, oYears, pYears, aYears, recvRes, lateRows] = await Promise.all([
    ordersInPeriod,
    orderTrend,
    prospectGroups,
    appointmentGroups,
    s.canOrders ? yearsOf(Order, s.order, ORDER_DATE, timezone) : [],
    yearsOf(Prospect, s.prospect, PROSPECT_DATE, timezone),
    yearsOf(Appointment, s.appointment, APPT_DATE, timezone),
    receivables,
    late,
  ]);
  const facet = ordersRes[0] || {};
  const recv = recvRes[0] || {};
  const ageRow = (k) => (recv.ages || []).find((r) => r._id === k) || {};
  const productFacet = (facet.products || [])[0] || {};
  const topProducts = productFacet.top || [];
  const images = await productImages(topProducts);

  return {
    timezone,
    scope, // the page checks this, so figures for one view are never shown under the other
    canOrders: s.canOrders,
    orders: (facet.groups || []).map((g) => ({
      status: g._id.status ?? null,
      orderType: g._id.orderType ?? null,
      paymentStatus: g._id.paymentStatus ?? null,
      count: g.count,
      grandTotal: g.grandTotal,
      balanceDue: g.balanceDue,
      settled: g.settled,
    })),
    products: topProducts.map((p, i) => ({
      name: p._id,
      quantity: p.quantity,
      revenue: p.revenue,
      orders: p.orders || 0,
      image: images[i] || null,
    })),
    productCount: productFacet.total?.[0]?.n || 0,
    services: (facet.services || []).map((g) => ({ stage: g._id, count: g.count, orders: g.orders })),
    byExec: (facet.byExec || []).map((g) => ({
      id: String(g._id),
      name: g.u?.[0]?.name || 'Unknown',
      photo: g.u?.[0]?.profileImage || g.u?.[0]?.avatar || null,
      revenue: g.revenue,
      orders: g.count,
      due: g.due,
    })),
    orderTrend: trendRows
      .map((r) => ({ year: r._id.year, month: r._id.month, day: r._id.day, count: r.count, revenue: r.revenue, due: r.due, agent: r.agent }))
      .sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day),
    prospects: pRows.map((g) => ({ priority: g._id.priority ?? null, stage: g._id.stage ?? null, count: g.count })),
    appointments: aRows.map((g) => ({ status: g._id ?? null, count: g.count })),
    years: [...new Set([...oYears, ...pYears, ...aYears])].filter(Boolean).sort((a, b) => a - b),
    // Null for roles that never see order money.
    attention: !s.canOrders ? null : {
      owedByAge: AGE_BUCKETS.map((b) => ({ key: b.key, label: b.label, amount: ageRow(b.key).amount || 0, count: ageRow(b.key).count || 0 })),
      topDebtors: (recv.debtors || []).map((d) => ({ client: String(d._id), name: d.name || String(d._id), amount: d.amount, count: d.count })),
      lateDeliveries: { count: lateRows[0]?.count || 0, value: lateRows[0]?.value || 0 },
    },
  };
};

// Sidebar badge counts that used to be computed from full lists in the browser.
exports.getSidebarBadges = async (user) => {
  const s = await getScopes(user);
  const notDeleted = { isDeleted: { $ne: true } };
  const [followUpsDue, myAppointmentsNoRemark, activeAppointments] = await Promise.all([
    Prospect.countDocuments({
      ...notDeleted,
      ...s.prospect,
      nextFollowUpDate: { $ne: null },
      stage: { $nin: ['Won', 'Lost'] },
      status: { $nin: ['Canceled', 'Order Confirmed', 'Sale Confirmed'] },
    }),
    Appointment.countDocuments({
      ...notDeleted,
      createdBy: user._id,
      $or: [{ remark: { $exists: false } }, { remark: null }, { remark: '' }],
    }),
    Appointment.countDocuments({
      ...notDeleted,
      ...s.appointment,
      status: { $nin: ['SALE_CONFIRMED', 'LOST', 'CANCELLED'] },
    }),
  ]);
  return { followUpsDue, myAppointmentsNoRemark, activeAppointments };
};

// ── Team performance: the same totals, split per salesperson ──────────────────────────
// Backs the manager "Team performance" and "Team targets" pages. People are the user's
// accessible team (getAccessibleUserIds); full-access roles see every sales role.
const User = require('../domains/users/user.model');
const Target = require('../domains/targets/target.model');
const { withLiveProgress } = require('./targetProgress.service');

const SALES_PEOPLE = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const APPT_MET = ['SALE_CONFIRMED', 'LOST', 'FOLLOWUP_REQUIRED'];
const APPT_CANCELLED = ['CANCELLED', 'CLIENT_NOT_AVAILABLE'];

/**
 * @param {object} user  req.user
 * @param {object} q     { from, to, scope } ISO dates for the period; scope own|team
 */
exports.getTeamPerformance = async (user, q = {}) => {
  const from = parseDate(q.from);
  const to = parseDate(q.to);
  const period = range(from, to);
  const scope = cleanScope(q.scope);
  const s = await getScopes(user, scope);
  const ids = await visibleIds(user, scope);

  const people = await User.find(
    ids
      ? { _id: { $in: toOid(ids) } }
      : { role: { $in: SALES_PEOPLE }, status: { $nin: ['INACTIVE', 'SUSPENDED'] } },
  ).select('name role profileImage').lean();
  const personIds = people.map((p) => p._id);

  const notCancelled = { status: { $nin: ['Cancelled', 'Canceled'] } };
  const [orderRows, prospectRows, apptRows, targets] = await Promise.all([
    !s.canOrders ? [] : Order.aggregate([
      { $match: { ...s.order, salesExec: { $in: personIds } } },
      { $match: notCancelled },
      { $addFields: { _d: ORDER_DATE } },
      { $match: { _d: period } },
      {
        $group: {
          _id: '$salesExec',
          orders: { $sum: 1 },
          revenue: { $sum: { $ifNull: ['$grandTotal', 0] } },
          due: { $sum: { $ifNull: ['$balanceDue', 0] } },
        },
      },
    ]),
    Prospect.aggregate([
      { $match: { $or: ['assignedTo', 'firstOwner', 'wonBy'].map((f) => ({ [f]: { $in: personIds } })), isDeleted: { $ne: true } } },
      { $addFields: { _d: PROSPECT_DATE } },
      { $match: { _d: period } },
      // Three credits per prospect: who added it, who won it, who has it now. They differ only after a handover.
      { $project: { credit: [
        { who: { $ifNull: ['$firstOwner', '$assignedTo'] }, added: 1 },
        { who: { $ifNull: ['$wonBy', '$assignedTo'] }, won: { $cond: [{ $or: [{ $eq: ['$stage', 'Won'] }, { $in: ['$status', ['Sale Confirmed', 'Order Confirmed']] }] }, 1, 0] } },
        { who: '$assignedTo', hot: { $cond: [{ $eq: ['$priority', 'Hot'] }, 1, 0] } },
      ] } },
      { $unwind: '$credit' },
      { $match: { 'credit.who': { $in: personIds } } },
      {
        $group: {
          _id: '$credit.who',
          prospects: { $sum: '$credit.added' },
          won: { $sum: '$credit.won' },
          hot: { $sum: '$credit.hot' },
        },
      },
    ]),
    Appointment.aggregate([
      { $match: { ...s.appointment, isDeleted: { $ne: true } } },
      // Owner is whoever it is assigned to, else whoever booked it.
      { $addFields: { _d: APPT_DATE, _owner: MEETING_OWNER } },
      { $match: { _owner: { $in: personIds } } },
      { $match: { _d: period } },
      {
        $group: {
          _id: '$_owner',
          appointments: { $sum: 1 },
          met: { $sum: { $cond: [{ $in: ['$status', APPT_MET] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $in: ['$status', APPT_CANCELLED] }, 1, 0] } },
        },
      },
    ]),
    // Targets that overlap the period at all.
    Target.find({
      employee: { $in: personIds },
      ...(to ? { startDate: { $lt: to } } : {}),
      ...(from ? { endDate: { $gte: from } } : {}),
    }).select('title targetType period startDate endDate targetValue achievedValue status employee').sort({ endDate: 1 }).lean(),
  ]);

  // The same live figures the person sees; sales only for viewers who may see order money.
  await Promise.all(targets.filter((t) => s.canOrders || !['Revenue Target', 'Collection Target'].includes(t.targetType)).map(withLiveProgress));

  const byId = (rows) => new Map(rows.map((r) => [String(r._id), r]));
  const O = byId(orderRows); const P = byId(prospectRows); const A = byId(apptRows);
  const name = new Map(people.map((p) => [String(p._id), p]));

  return {
    canOrders: s.canOrders,
    people: people.map((p) => {
      const k = String(p._id);
      const o = O.get(k) || {}; const pr = P.get(k) || {}; const a = A.get(k) || {};
      return {
        id: k,
        name: p.name,
        role: p.role,
        photo: p.profileImage || null,
        orders: o.orders || 0,
        revenue: s.canOrders ? (o.revenue || 0) : null,
        due: s.canOrders ? (o.due || 0) : null,
        prospects: pr.prospects || 0,
        won: pr.won || 0,
        hot: pr.hot || 0,
        appointments: a.appointments || 0,
        met: a.met || 0,
        cancelled: a.cancelled || 0,
      };
    }),
    targets: targets.map((t) => ({
      id: String(t._id),
      title: t.title,
      type: t.targetType,
      period: t.period,
      startDate: t.startDate,
      endDate: t.endDate,
      targetValue: t.targetValue,
      achievedValue: t.achievedValue || 0,
      status: t.status,
      employeeId: String(t.employee),
      employee: name.get(String(t.employee))?.name || 'Unknown',
    })),
  };
};

exports.cleanScope = cleanScope;
exports.visibleIds = visibleIds;
