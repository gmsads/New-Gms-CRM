// The years every calendar and year list offers, so they all match.
// The list grows by itself each new year.
export const FIRST_YEAR = 2015;

/** Newest first: [2026, 2025, … 2015]. Older or later years found in the data are added too. */
export function yearOptions(extra = []) {
  const now = new Date().getFullYear();
  const list = Array.from({ length: now - FIRST_YEAR + 1 }, (_, i) => now - i);
  const more = extra.map(Number).filter((y) => Number.isInteger(y) && y > 1900 && !list.includes(y));
  return [...new Set([...list, ...more])].sort((a, b) => b - a);
}
