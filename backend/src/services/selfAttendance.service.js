// Self check-in / check-out from the app.
//   Office staff: attendance is marked only inside their branch geofence.
//   Field roles (sales managers, operations managers, field executives): from anywhere.
//   Punctuality uses login time only: late = after the branch start time + grace minutes.
const Attendance = require('../domains/hr/attendance.model');
const Branch = require('../domains/hr/branch.model');
const User = require('../domains/users/user.model');

const TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const FIELD_ROLES = ['SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'FIELD_EXEC'];
// Top management and outside partners don't check in.
const EXEMPT_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'VENDOR', 'AGENT'];
const DEFAULT_DAY = { startTime: '09:30', graceMinutes: 15 };
const MAX_ACCURACY_M = 500;       // a fix rougher than this can't prove where someone is
const ACCURACY_ALLOWANCE_M = 100; // fence is widened by the fix's accuracy, up to this much

const parts = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(d).map((p) => [p.type, p.value]));
const dayKey = (d = new Date()) => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; };
const hhmm = (d) => { const p = parts(d); return `${p.hour}:${p.minute}`; };
// Same storage as HR-marked days: the calendar day at 00:00 UTC.
const dayDate = (key) => new Date(`${key}T00:00:00.000Z`);
const minutesOf = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

function distanceM(a, b) {
  const R = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h)))));
}

const fail = (status, code, message, extra = {}) => Object.assign(new Error(message), { statusCode: status, code, extra });

function readFix(body) {
  // Do not coerce null, blank strings, booleans or arrays into coordinates.
  const number = (value) => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
  const lat = number(body?.lat);
  const lng = number(body?.lng);
  const accuracy = body?.accuracy == null ? null : number(body.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    throw fail(400, 'NO_LOCATION', 'Turn on location so we can check you in.');
  }
  if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) {
    throw fail(400, 'INVALID_ACCURACY', 'The device reported invalid location accuracy. Try again.');
  }
  return { lat, lng, accuracy: accuracy === null ? null : Math.round(accuracy) };
}

const modeFor = (role) => (EXEMPT_ROLES.includes(role) ? 'EXEMPT' : FIELD_ROLES.includes(role) ? 'FIELD' : 'OFFICE');

async function loadUser(userId) {
  return User.findById(userId).select('name role department homeBranch').populate('homeBranch').lean();
}

function branchView(b) {
  if (!b) return null;
  return { _id: b._id, name: b.name, code: b.code, city: b.city, address: b.address, location: b.location, radiusMeters: b.radiusMeters, startTime: b.startTime, graceMinutes: b.graceMinutes };
}

function recordView(r) {
  if (!r) return null;
  return {
    _id: r._id, status: r.status, mode: r.mode, date: r.date, loginTime: r.loginTime, logoutTime: r.logoutTime, workHours: r.workHours,
    checkIn: r.checkIn?.at ? r.checkIn : null, checkOut: r.checkOut?.at ? r.checkOut : null, lateMinutes: r.lateMinutes || 0, onTime: r.onTime,
  };
}

// What the app needs to show the person their day.
async function today(userId) {
  const user = await loadUser(userId);
  if (!user) throw fail(404, 'NO_USER', 'User not found.');
  const key = dayKey();
  const rec = await Attendance.findOne({ employee: user._id, date: dayDate(key) }).lean();
  const branch = user.homeBranch && user.homeBranch.isActive !== false ? user.homeBranch : null;
  return { date: key, mode: modeFor(user.role), branch: branchView(branch), record: recordView(rec) };
}

async function checkIn(userId, body) {
  const user = await loadUser(userId);
  if (!user) throw fail(404, 'NO_USER', 'User not found.');
  const mode = modeFor(user.role);
  if (mode === 'EXEMPT') throw fail(400, 'EXEMPT', 'Your role does not need to check in.');
  const fix = readFix(body);
  const now = new Date();
  const key = dayKey(now);
  const branch = user.homeBranch && user.homeBranch.isActive !== false ? user.homeBranch : null;

  const existing = await Attendance.findOne({ employee: user._id, date: dayDate(key) });
  if (existing?.checkIn?.at) return { already: true, record: recordView(existing), branch: branchView(branch), mode };
  if (existing && ['LEAVE', 'HOLIDAY'].includes(existing.status)) {
    throw fail(409, 'ON_LEAVE', existing.status === 'LEAVE' ? "You're on leave today, so there's nothing to check in." : "Today is a holiday, so there's nothing to check in.");
  }

  let dist = null;
  if (mode === 'OFFICE') {
    if (!branch) throw fail(409, 'NO_BRANCH', 'You are not assigned to a branch yet. Ask HR to set your branch.');
    if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) {
      throw fail(422, 'ROUGH_LOCATION', `Your location is only accurate to about ${fix.accuracy} m. Move near a window or turn on precise location, then try again.`);
    }
    dist = distanceM(fix, branch.location);
    const allowed = branch.radiusMeters + Math.min(fix.accuracy || 0, ACCURACY_ALLOWANCE_M);
    if (dist > allowed) {
      throw fail(403, 'OUTSIDE_FENCE', `You're ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${dist} m`} from ${branch.name}. Check-in opens inside ${branch.radiusMeters} m of the branch.`, { distanceM: dist, radiusMeters: branch.radiusMeters, branch: branch.name });
    }
  } else if (branch) {
    dist = distanceM(fix, branch.location);
  }

  const day = branch ? { startTime: branch.startTime, graceMinutes: branch.graceMinutes } : DEFAULT_DAY;
  const lateMinutes = Math.max(0, minutesOf(hhmm(now)) - minutesOf(day.startTime));
  const onTime = lateMinutes <= day.graceMinutes;
  const checkInData = { at: now, lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, distanceM: dist };

  let rec = existing;
  if (rec) {
    // HR already marked the day (e.g. present): add the check-in details without changing their status.
    Object.assign(rec, { checkIn: checkInData, mode, branch: branch?._id, loginTime: rec.loginTime || hhmm(now), lateMinutes, onTime });
    await rec.save();
  } else {
    try {
      rec = await Attendance.create({
        employee: user._id, date: dayDate(key), status: 'PRESENT', mode, branch: branch?._id,
        checkIn: checkInData, loginTime: hhmm(now), lateMinutes, onTime, markedBy: user._id, department: user.department,
      });
    } catch (err) {
      if (err.code !== 11000) throw err; // two check-ins at once: the other one won
      rec = await Attendance.findOne({ employee: user._id, date: dayDate(key) });
    }
  }
  return { already: false, record: recordView(rec), branch: branchView(branch), mode };
}

// Logging out stores where and when. Performance ignores it; HR sees it.
async function checkOut(userId, body) {
  const rec = await Attendance.findOne({ employee: userId, date: dayDate(dayKey()) });
  if (!rec?.checkIn?.at) return { record: recordView(rec) };
  let fix = null;
  try { fix = readFix(body); } catch { fix = null; } // logging out without location is still recorded
  const now = new Date();
  let dist = null;
  if (fix && rec.branch) {
    const b = await Branch.findById(rec.branch).select('location').lean();
    if (b) dist = distanceM(fix, b.location);
  }
  rec.checkOut = { at: now, lat: fix?.lat, lng: fix?.lng, accuracy: fix?.accuracy, distanceM: dist };
  rec.logoutTime = hhmm(now);
  rec.workHours = Math.round(((now - rec.checkIn.at) / 36e5) * 100) / 100;
  await rec.save();
  return { record: recordView(rec) };
}

module.exports = { today, checkIn, checkOut, dayKey, dayDate, hhmm, distanceM, modeFor, FIELD_ROLES, EXEMPT_ROLES, TZ };
