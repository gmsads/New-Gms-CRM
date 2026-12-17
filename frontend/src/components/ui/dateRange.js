// Shared helper for From–To date filters.
/** True when a date (Date, string or timestamp) falls on or between the two day keys. Empty ends are open. */
export const inDateRange = (value, from, to) => {
  if (!from && !to) return true;
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (!from || k >= from) && (!to || k <= to);
};
