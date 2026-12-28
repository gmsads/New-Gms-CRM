'use strict';
// All telecalling schedules and day buckets use the company's business timezone (IST).
const IST_OFFSET = 330 * 60 * 1000;
function istDateKey(value = new Date()) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getTime() + IST_OFFSET).toISOString().slice(0, 10);
}
function istDayBounds(value = new Date()) {
  const day = istDateKey(value);
  if (!day) throw new Error('Invalid date');
  const start = new Date(day + 'T00:00:00+05:30');
  return { start, end: new Date(start.getTime() + 86400000 - 1) };
}
function parseIstSchedule(date, time = '10:00') {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const d = new Date(date + 'T' + time + ':00+05:30');
  if (Number.isNaN(d.getTime()) || istDateKey(d) !== date) return null;
  return d;
}
module.exports = { istDateKey, istDayBounds, parseIstSchedule };
