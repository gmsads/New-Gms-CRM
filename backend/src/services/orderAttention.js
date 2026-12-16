// Shared rules for the dashboard's "Needs attention" card and the order list it opens,
// so a number on the dashboard and the list behind it always match.
const DAY_MS = 86400000;
const CANCELLED = ['Cancelled', 'Canceled'];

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
const LATE_MATCH = (now = new Date()) => ({ deliveryDate: { $lt: now }, status: { $nin: DONE } });

/** Order-list filter for one age bucket: still owed and placed in that age window. */
const ageFilter = (key, now = new Date()) => {
  const b = AGE_BUCKETS.find((x) => x.key === key);
  if (!b) return null;
  const createdAt = { $lte: new Date(now - b.minDays * DAY_MS) };
  if (b.maxDays != null) createdAt.$gt = new Date(now - b.maxDays * DAY_MS);
  return { balanceDue: { $gt: 0 }, status: { $nin: CANCELLED }, createdAt };
};

module.exports = { DAY_MS, CANCELLED, AGE_BUCKETS, LATE_MATCH, ageFilter };
