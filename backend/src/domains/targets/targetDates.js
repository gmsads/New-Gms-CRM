// India calendar days for targets, whatever time zone the server runs in.
const DAY_MS = 864e5;
const IST_MS = 5.5 * 3600e3;

/** 'YYYY-MM-DD' of a moment in India. */
const dayKey = (d) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
/** The moment that India day starts. */
const dayStart = (key) => new Date(`${key}T00:00:00+05:30`);
/** From the start of the first day up to, not including, the day after the last. */
const windowOf = (t) => ({ start: dayStart(dayKey(t.startDate)), end: new Date(dayStart(dayKey(t.endDate)).getTime() + DAY_MS) });

module.exports = { DAY_MS, dayKey, dayStart, windowOf };
