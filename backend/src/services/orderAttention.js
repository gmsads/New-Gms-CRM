// Shared rules for the dashboard's "Needs attention" card and the order list it opens,
// so a number on the dashboard and the list behind it always match.
const DAY_MS = 86400000;
const CANCELLED = ['Cancelled', 'Canceled'];
// A new order from a client with old dues waits for approval. Until then it is not a sale and owes nothing.
const HELD = ['Waiting', 'Rejected'];
const NOT_HELD = { 'clientHold.status': { $nin: HELD } };
const isHeld = (order) => HELD.includes(order?.clientHold?.status);

// Money still owed, by days since the order was placed. Orders have no payment due
// date, so these are ages, not "overdue" periods.
const AGE_BUCKETS = [
  { key: '0-30', label: '0–30 days', minDays: 0, maxDays: 31 },
  { key: '31-60', label: '31–60 days', minDays: 31, maxDays: 61 },
  { key: '61-90', label: '61–90 days', minDays: 61, maxDays: 91 },
  { key: '90+', label: 'Over 90 days', minDays: 91, maxDays: null },
];

// Late delivery: the promised delivery date has passed and the order is not delivered yet.
const DONE = ['Delivered', 'Completed', 'Draft', ...CANCELLED];
const LATE_MATCH = (now = new Date()) => ({ ...NOT_HELD, deliveryDate: { $lt: now }, status: { $nin: DONE } });

/** Order-list filter for one age bucket: still owed and placed in that age window. */
const ageFilter = (key, now = new Date()) => {
  const b = AGE_BUCKETS.find((x) => x.key === key);
  if (!b) return null;
  const createdAt = { $lte: new Date(now - b.minDays * DAY_MS) };
  if (b.maxDays != null) createdAt.$gt = new Date(now - b.maxDays * DAY_MS);
  return { ...NOT_HELD, balanceDue: { $gt: 0 }, status: { $nin: CANCELLED }, createdAt };
};

// Money received above the order value. Differences under a rupee are only rounding.
const PAID_EXTRA = { $gt: [{ $subtract: [{ $ifNull: ['$totalPaid', 0] }, { $ifNull: ['$grandTotal', 0] }] }, 1] };

/**
 * Money of every order that matches a filter. "due" adds what each order still owes, as the
 * dashboard does, so one client's extra payment never hides another client's dues.
 * value - received - settled + extra = due. Cancelled, removed and held orders are left out.
 * due = dueUnpaid (nothing received yet) + duePartial (part received).
 */
const moneyTotals = async (Order, match) => {
  const cancelled = { $in: ['$status', CANCELLED] };
  const held = { $in: [{ $ifNull: ['$clientHold.status', ''] }, HELD] };
  const live = { $not: [{ $or: [cancelled, held] }] };
  const paid = { $ifNull: ['$totalPaid', 0] };
  const value = { $ifNull: ['$grandTotal', 0] };
  const settled = { $ifNull: ['$settledAmount', 0] };
  const owes = { $max: [0, { $subtract: [value, { $add: [paid, settled] }] }] };
  const sum = (v) => ({ $sum: { $cond: [live, v, 0] } });
  const [t] = await Order.aggregate([
    { $match: { $and: [match, { isDeleted: { $ne: true } }] } },
    {
      $group: {
        _id: null,
        value: sum(value),
        received: sum(paid),
        due: sum(owes),
        duePartial: sum({ $cond: [{ $gt: [paid, 0] }, owes, 0] }),
        settled: sum(settled),
        extra: sum({ $max: [0, { $subtract: [paid, value] }] }),
        cancelled: { $sum: { $cond: [cancelled, 1, 0] } },
        held: { $sum: { $cond: [{ $and: [held, { $not: [cancelled] }] }, 1, 0] } },
      },
    },
  ]);
  const r2 = (n) => Math.round((n || 0) * 100) / 100;
  return { value: r2(t?.value), received: r2(t?.received), due: r2(t?.due), dueUnpaid: r2((t?.due || 0) - (t?.duePartial || 0)), duePartial: r2(t?.duePartial), settled: r2(t?.settled), extra: r2(t?.extra), cancelled: t?.cancelled || 0, held: t?.held || 0 };
};

module.exports = { DAY_MS, CANCELLED, NOT_HELD, isHeld, AGE_BUCKETS, LATE_MATCH, ageFilter, PAID_EXTRA, moneyTotals };
