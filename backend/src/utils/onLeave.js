/** Who is on approved leave on an India day, and until which day. */
const { dayKey, dayStart, DAY_MS } = require('../domains/targets/targetDates');

const APPROVED = ['HR_APPROVED', 'ADMIN_APPROVED'];

/** Approved leave that touches this day. Leave dates are saved as plain days. */
const coversDay = (key) => ({ status: { $in: APPROVED }, fromDate: { $lt: new Date(dayStart(key).getTime() + DAY_MS) }, toDate: { $gte: dayStart(key) } });

/** Map of user id -> last day of their leave, for the people away today (or on `key`). */
async function onLeave(ids, key = dayKey(new Date())) {
  const rows = await require('../domains/hr/leave.model').find({ ...(ids && { employee: { $in: ids } }), ...coversDay(key) }).select('employee toDate').lean();
  const out = new Map();
  rows.forEach((l) => { const id = String(l.employee); const last = dayKey(l.toDate); if (!out.has(id) || out.get(id) < last) out.set(id, last); });
  return out;
}

module.exports = { APPROVED, coversDay, onLeave };
