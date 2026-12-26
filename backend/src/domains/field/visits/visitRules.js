// What counts as a visit that was really made, and on which day. Every report, target and
// dashboard uses this one rule, so the same day always shows the same number.
//
// The visit form saves the outcome (follow-up, order confirmed, not-interested) as the status,
// so a visit is made when it is Completed, has a check-in, or was saved with an outcome for a day
// that had already come. A visit saved for a later day is only planned until it is recorded.
const OUTCOMES = ['follow-up', 'order confirmed', 'not-interested'];
const NOT_MADE = ['Cancelled', 'Canceled', 'In Progress', 'Started'];
const IST_MS = 330 * 60000; // India time; also covers a visit saved between midnight and 5:30 am

const DAY_EXPR = { $ifNull: ['$checkOut.time', { $ifNull: ['$checkIn.time', '$scheduledDate'] }] };
const MADE_EXPR = {
  $and: [
    { $not: [{ $in: [{ $ifNull: ['$status', ''] }, NOT_MADE] }] },
    {
      $or: [
        { $eq: ['$status', 'Completed'] },
        { $gt: ['$checkIn.time', null] },
        { $and: [{ $in: [{ $ifNull: ['$status', ''] }, OUTCOMES] }, { $lte: ['$scheduledDate', { $add: ['$createdAt', IST_MS] }] }] },
      ],
    },
  ],
};

/** Mongo filter: visits made in [from, to). */
const madeBetween = (from, to) => ({
  isDeleted: { $ne: true },
  $expr: { $and: [MADE_EXPR, { $gte: [DAY_EXPR, from] }, { $lt: [DAY_EXPR, to] }] },
});

/** The same rule for a visit already loaded. */
const isMade = (v) => {
  if (!v || NOT_MADE.includes(v.status)) return false;
  if (v.status === 'Completed' || v.checkIn?.time) return true;
  return OUTCOMES.includes(v.status) && Boolean(v.scheduledDate) && new Date(v.scheduledDate) <= new Date(new Date(v.createdAt).getTime() + IST_MS);
};
const visitDay = (v) => v.checkOut?.time || v.checkIn?.time || v.scheduledDate || null;

/** 'YYYY-MM-DD' in India, and the start of that day. */
const istKey = (d) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
const istStart = (key) => new Date(`${key}T00:00:00+05:30`);

module.exports = { OUTCOMES, NOT_MADE, madeBetween, isMade, visitDay, istKey, istStart };
