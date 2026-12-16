// One rule for "late", shared by the HR, Owner's Daily and Daily Sales reports.
//   Self check-in records carry onTime/lateMinutes, worked out against the branch start + grace.
//   Records HR marked by hand carry only loginTime ("09:52"): compare it with the same start + grace.
// Returns minutes late (0 = on time), or null when the record is not a worked day.
const DEFAULT_DAY = { startTime: '09:30', graceMinutes: 15 };
const WORKED = ['PRESENT', 'WORK_FROM_HOME', 'HALF_DAY'];

const minutesOf = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

function lateMinutes(rec, day = DEFAULT_DAY) {
  if (!rec || !WORKED.includes(rec.status)) return null;
  if (typeof rec.onTime === 'boolean') return rec.onTime ? 0 : Math.max(1, rec.lateMinutes || 0);
  const login = minutesOf(rec.loginTime);
  const start = minutesOf(day?.startTime || DEFAULT_DAY.startTime);
  if (login == null || start == null) return 0;
  const late = login - start;
  const grace = Number.isFinite(day?.graceMinutes) ? day.graceMinutes : DEFAULT_DAY.graceMinutes;
  return late > grace ? late : 0;
}

const isLate = (rec, day) => (lateMinutes(rec, day) || 0) > 0;

module.exports = { lateMinutes, isLate, DEFAULT_DAY, minutesOf };
