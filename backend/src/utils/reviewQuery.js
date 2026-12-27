const escapeRegex = require('./escapeRegex');
function bad(message) { const error = new Error(message); error.status = 400; throw error; }
function pagination(query) {
  const page = Number(query.page || 1), limit = Number(query.limit || 25);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) bad('Invalid page or limit.');
  return { page, limit, skip: (page - 1) * limit };
}
function dateRange(query) {
  const result = {};
  for (const [key, op] of [['from', '$gte'], ['to', '$lt']]) {
    const value = query[key];
    if (!value) continue;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) bad('Use YYYY-MM-DD dates.');
    const day = new Date(value + 'T00:00:00.000Z');
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) bad('Invalid date.');
    result[op] = new Date(day.getTime() - 330 * 60000 + (key === 'to' ? 86400000 : 0));
  }
  if (result.$gte && result.$lt && result.$gte >= result.$lt) bad('End date must not precede start date.');
  return Object.keys(result).length ? result : null;
}
function searchRegex(query) {
  if (!query.search) return null;
  if (typeof query.search !== 'string' || query.search.length > 120) bad('Invalid search.');
  return new RegExp(escapeRegex(query.search.trim()), 'i');
}
module.exports = { bad, pagination, dateRange, searchRegex };
