// HR Report for one month: attendance and lateness per person, leave, headcount movement,
// probations ending, hiring pipeline, and (for HR/admin only) payroll totals.
//
// Each working day of each person gets exactly one state, in this order:
//   1. their attendance record (matched by IST day, not by the exact stored time)
//   2. an approved leave covering that day
//   3. ABSENT for a past day with neither ("not marked")
// Today is not absent until it ends. Days before joining or after leaving do not count.
// People with no attendance record at all in the month are listed as "not tracked" and
// left out of the attendance %, so a missing check-in system does not read as mass absence.
const User = require('../domains/users/user.model');
const Attendance = require('../domains/hr/attendance.model');
const Leave = require('../domains/hr/leave.model');
const Branch = require('../domains/hr/branch.model');
const ExitProcess = require('../domains/hr/exitProcess.model');
const JobOpening = require('../domains/hr/jobOpening.model');
const Candidate = require('../domains/hr/candidate.model');
const Payslip = require('../domains/hr/payslip.model');
const PayrollSettings = require('../domains/hr/payrollSettings.model');
const { EXEMPT_ROLES } = require('./selfAttendance.service');
const { periodWindow, RULES } = require('./performanceReport.service');
const { lateMinutes, DEFAULT_DAY } = require('./lateness');
const { DAY_MS } = require('./orderAttention');

const TZ = 'Asia/Kolkata';
const PAY_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'HR'];
const LEAVE_APPROVED = ['HR_APPROVED', 'ADMIN_APPROVED'];
const LEAVE_LIMITS = { CASUAL: 12, SICK: 12, ANNUAL: 18 }; // shown balances (unpaid/maternity/paternity are not balances)
const REPEAT_LATE_DAYS = 3;
const CANDIDATE_STEPS = ['APPLIED', 'SCREENING', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'SELECTED', 'OFFER_SENT', 'JOINED'];

const istKey = (d) => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const round1 = (n) => Math.round(n * 10) / 10;

/** All IST day keys from a to b inclusive (both 'YYYY-MM-DD'). */
function keysBetween(a, b) {
  const out = [];
  for (let t = Date.UTC(...a.split('-').map((v, i) => (i === 1 ? v - 1 : +v))); ; t += DAY_MS) {
    const k = new Date(t).toISOString().slice(0, 10);
    if (k > b) break;
    out.push(k);
  }
  return out;
}

exports.getHrReport = async (viewer, period, now = new Date()) => {
  const win = periodWindow(period, TZ, now);
  const { start, end } = win;
  const todayKey = istKey(now);
  // Payslips are per month, so pay totals only show when a whole month is chosen.
  const showPay = PAY_ROLES.includes(viewer.role) && win.kind === 'month';

  // Staff: everyone except owners/vendors, active now or left during the month.
  const users = await User.find({
    role: { $nin: EXEMPT_ROLES },
    $or: [{ status: { $in: ['ACTIVE', 'PROBATION'] } }, { exitDate: { $gte: start, $lt: end } }],
  }).select('name role department profileImage homeBranch status dateOfJoining exitDate probationEndDate createdAt').sort({ name: 1 }).lean();
  const ids = users.map((u) => u._id);

  const yearStart = new Date(`${win.key.slice(0, 4)}-01-01T00:00:00+05:30`);
  const [att, leaves, yearLeaves, pendingLeaves, branches, exits, openings, candidates, allPayslips, paySettings] = await Promise.all([
    Attendance.find({ employee: { $in: ids }, date: { $gte: new Date(start.getTime() - DAY_MS), $lt: new Date(end.getTime() + DAY_MS) } })
      .select('employee date status loginTime logoutTime workHours checkIn onTime lateMinutes mode').lean(),
    Leave.find({ employee: { $in: ids }, status: { $in: LEAVE_APPROVED }, fromDate: { $lt: new Date(end.getTime() + 8 * DAY_MS) }, toDate: { $gte: start } })
      .select('employee leaveType fromDate toDate status').lean(),
    Leave.find({ employee: { $in: ids }, status: { $in: LEAVE_APPROVED }, fromDate: { $gte: yearStart, $lt: end } }).select('employee leaveType fromDate toDate').lean(),
    Leave.find({ status: 'PENDING' }).populate('employee', 'name role profileImage').select('employee leaveType fromDate toDate totalDays reason createdAt').sort({ fromDate: 1 }).limit(50).lean(),
    Branch.find({}).select('name startTime graceMinutes').lean(),
    ExitProcess.find({ $or: [{ resignationDate: { $gte: start, $lt: end } }, { status: { $nin: ['SETTLED', 'WITHDRAWN'] } }] })
      .populate('employee', 'name role department profileImage').select('employee resignationDate proposedLastDay status reason').lean(),
    JobOpening.find({ status: 'OPEN' }).select('title department vacancies createdAt').lean(),
    Candidate.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    showPay ? Payslip.find({ month: win.m, year: win.y }).select('employee grossEarnings netPay deductions status run').lean() : [],
    PayrollSettings.findOne({ key: 'main' }).select('holidays').lean(),
  ]);
  // The holiday list kept in payroll: a holiday nobody checked in on is not an absence.
  const holidays = new Set((paySettings?.holidays || []).map((h) => h.date));
  // Payslips made by payroll replace older hand-typed ones for the same month.
  const payslips = allPayslips.some((p) => p.run) ? allPayslips.filter((p) => p.run) : allPayslips;

  const branchDay = new Map(branches.map((b) => [String(b._id), { startTime: b.startTime || DEFAULT_DAY.startTime, graceMinutes: b.graceMinutes ?? DEFAULT_DAY.graceMinutes }]));

  // One record per person per IST day; prefer a self check-in over a hand-marked record.
  const recBy = new Map();
  att.forEach((r) => {
    const k = `${r.employee}|${istKey(r.date)}`;
    const cur = recBy.get(k);
    if (!cur || (!cur.checkIn?.at && r.checkIn?.at)) recBy.set(k, r);
  });
  // Joining day: the recorded one, else the earlier of account creation and first attendance
  // (accounts are often created after people started, or re-created).
  const firstAtt = new Map();
  att.forEach((r) => { const k = String(r.employee); const d = istKey(r.date); if (!firstAtt.has(k) || d < firstAtt.get(k)) firstAtt.set(k, d); });
  const joinKeyOf = (u) => {
    if (u.dateOfJoining) return istKey(u.dateOfJoining);
    const c = istKey(u.createdAt || now);
    const f = firstAtt.get(String(u._id));
    return f && f < c ? f : c;
  };
  const leaveBy = new Map(); // `${user}|${day}` -> leaveType
  leaves.forEach((l) => keysBetween(istKey(l.fromDate), istKey(l.toDate)).forEach((k) => leaveBy.set(`${l.employee}|${k}`, l.leaveType)));

  const days = win.days.filter((d) => d.working);
  const credit = { ON_TIME: 1, LATE: 1, HALF_DAY: 0.5, WFH: 1 };
  const daily = new Map(days.map((d) => [d.key, { key: d.key, day: d.day, weekday: d.weekday, present: 0, late: 0, expected: 0, future: !d.past && !d.today }]));

  const people = users.map((u) => {
    const joinKey = joinKeyOf(u);
    const exitKey = u.exitDate ? istKey(u.exitDate) : null;
    const day = branchDay.get(String(u.homeBranch)) || DEFAULT_DAY;
    const c = { ON_TIME: 0, LATE: 0, HALF_DAY: 0, WFH: 0, LEAVE: 0, HOLIDAY: 0, ABSENT: 0, UNMARKED: 0 };
    let lateMins = 0; let hours = 0; let hoursDays = 0; let records = 0; let counted = 0;
    const cal = [];
    days.forEach((d) => {
      if (d.key < joinKey || (exitKey && d.key > exitKey)) { cal.push(null); return; }
      if (!d.past && !d.today) { cal.push('FUTURE'); return; }
      const rec = recBy.get(`${u._id}|${d.key}`);
      let s;
      if (rec) {
        records += 1;
        if (rec.status === 'LEAVE') s = 'LEAVE';
        else if (rec.status === 'HOLIDAY') s = 'HOLIDAY';
        else if (rec.status === 'ABSENT') s = 'ABSENT';
        else if (rec.status === 'HALF_DAY') s = 'HALF_DAY';
        else if (rec.status === 'WORK_FROM_HOME') s = 'WFH';
        else {
          const m = lateMinutes(rec, day) || 0;
          s = m > 0 ? 'LATE' : 'ON_TIME';
          if (m > 0) lateMins += m;
        }
        if (rec.workHours > 0) { hours += rec.workHours; hoursDays += 1; }
      } else if (leaveBy.has(`${u._id}|${d.key}`)) s = 'LEAVE';
      else if (holidays.has(d.key)) s = 'HOLIDAY';
      else if (d.today) { cal.push('TODAY'); return; }
      else s = 'UNMARKED';
      c[s] += 1;
      cal.push(s);
      if (s !== 'LEAVE' && s !== 'HOLIDAY') counted += 1;
    });
    const tracked = records > 0;
    const worked = c.ON_TIME + c.LATE + c.WFH + c.HALF_DAY * 0.5;
    if (tracked) {
      days.forEach((d, i) => {
        const s = cal[i];
        if (!s || s === 'FUTURE' || s === 'TODAY' || s === 'LEAVE' || s === 'HOLIDAY') return;
        const row = daily.get(d.key);
        row.expected += 1;
        row.present += credit[s] || 0;
        if (s === 'LATE') row.late += 1;
      });
    }
    return {
      id: String(u._id), name: u.name, role: u.role, department: u.department || 'Other', photo: u.profileImage || null,
      tracked, counts: c, workingDays: counted, worked: round1(worked), attendancePct: tracked ? pct(worked, counted) : null,
      lateDays: c.LATE, avgLateMinutes: c.LATE ? Math.round(lateMins / c.LATE) : 0,
      absentDays: c.ABSENT + c.UNMARKED, unmarkedDays: c.UNMARKED, leaveDays: c.LEAVE,
      avgHours: hoursDays ? round1(hours / hoursDays) : null,
      calendar: cal,
      joined: u.dateOfJoining && u.dateOfJoining >= start && u.dateOfJoining < end,
      exitDate: u.exitDate || null,
      probationEnds: u.probationEndDate || null,
      todayState: (() => {
        const rec = recBy.get(`${u._id}|${todayKey}`);
        if (rec) return rec.status === 'LEAVE' ? 'LEAVE' : rec.status === 'ABSENT' ? 'ABSENT' : rec.status === 'HOLIDAY' ? 'HOLIDAY' : 'IN';
        return leaveBy.has(`${u._id}|${todayKey}`) ? 'LEAVE' : 'NOT_IN';
      })(),
    };
  });

  const tracked = people.filter((p) => p.tracked);
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const totals = {
    staff: people.length,
    tracked: tracked.length,
    workingDays: days.filter((d) => d.past || d.today).length,
    workingDaysTotal: days.length,
    attendancePct: pct(sum(tracked, (p) => p.worked), sum(tracked, (p) => p.workingDays)),
    lateDays: sum(tracked, (p) => p.lateDays),
    lateMinutes: sum(tracked, (p) => p.lateDays * p.avgLateMinutes),
    absentDays: sum(tracked, (p) => p.absentDays),
    unmarkedDays: sum(tracked, (p) => p.unmarkedDays),
    leaveDays: sum(people, (p) => p.leaveDays),
    avgHours: (() => { const h = tracked.filter((p) => p.avgHours); return h.length ? round1(sum(h, (p) => p.avgHours) / h.length) : null; })(),
  };

  // By department.
  const deptMap = new Map();
  people.forEach((p) => { if (!deptMap.has(p.department)) deptMap.set(p.department, []); deptMap.get(p.department).push(p); });
  const departments = [...deptMap.entries()].map(([name, ps]) => {
    const tr = ps.filter((p) => p.tracked);
    return { name, staff: ps.length, tracked: tr.length, attendancePct: pct(sum(tr, (p) => p.worked), sum(tr, (p) => p.workingDays)), lateDays: sum(tr, (p) => p.lateDays), absentDays: sum(tr, (p) => p.absentDays), leaveDays: sum(ps, (p) => p.leaveDays) };
  }).sort((a, b) => b.staff - a.staff);

  // Today and the coming week: who is out.
  const weekEnd = keysBetween(todayKey, istKey(new Date(now.getTime() + 6 * DAY_MS)));
  const names = new Map(users.map((u) => [String(u._id), u]));
  const outSoon = leaves
    .filter((l) => istKey(l.toDate) >= todayKey && istKey(l.fromDate) <= weekEnd[weekEnd.length - 1])
    .map((l) => { const u = names.get(String(l.employee)); return { id: String(l.employee), name: u?.name || 'Unknown', role: u?.role || null, photo: u?.profileImage || null, type: l.leaveType, from: l.fromDate, to: l.toDate, today: istKey(l.fromDate) <= todayKey }; })
    .sort((a, b) => new Date(a.from) - new Date(b.from));

  // Leave this month by type, and balances used this year.
  const byType = {};
  people.forEach((p) => {
    p.calendar.forEach((s, i) => {
      if (s !== 'LEAVE') return;
      const t = leaveBy.get(`${p.id}|${days[i].key}`) || 'Marked on attendance';
      byType[t] = (byType[t] || 0) + 1;
    });
  });
  const usedYear = new Map();
  yearLeaves.forEach((l) => {
    const n = keysBetween(istKey(l.fromDate), istKey(l.toDate)).filter((k) => RULES.workWeek.includes(new Date(`${k}T12:00:00Z`).getUTCDay())).length;
    const k = `${l.employee}|${l.leaveType}`;
    usedYear.set(k, (usedYear.get(k) || 0) + n);
  });
  const lowBalance = [];
  people.forEach((p) => Object.entries(LEAVE_LIMITS).forEach(([type, limit]) => {
    const used = usedYear.get(`${p.id}|${type}`) || 0;
    if (used >= limit - 2 && used > 0) lowBalance.push({ id: p.id, name: p.name, type, used, left: Math.max(0, limit - used) });
  }));

  // Headcount movement.
  const startKey = win.firstKey;
  const endKey = win.isCurrent ? todayKey : win.lastKey;
  // No joining date recorded: count them as on the rolls (the CRM account date is not a joining date).
  const onRoll = (k) => users.filter((u) => (!u.dateOfJoining || istKey(u.dateOfJoining) <= k) && (!u.exitDate || istKey(u.exitDate) >= k)).length;
  const headStart = onRoll(startKey);
  const headEnd = onRoll(endKey);
  const exitsInMonth = exits.filter((e) => e.resignationDate >= start && e.resignationDate < end && e.status !== 'WITHDRAWN');
  const in30 = new Date(now.getTime() + 30 * DAY_MS);

  const report = {
    month: { key: win.key, kind: win.kind, label: win.label, from: win.firstKey, to: win.lastKey, isCurrent: win.isCurrent, isFuture: win.isFuture },
    totals,
    departments,
    people: people.map(({ calendar, ...p }) => ({ ...p, calendar })),
    days: days.map((d) => ({ key: d.key, day: d.day, weekday: d.weekday })),
    daily: [...daily.values()].map((d) => ({ ...d, pct: pct(d.present, d.expected) })),
    repeatLate: tracked.filter((p) => p.lateDays >= REPEAT_LATE_DAYS).sort((a, b) => b.lateDays - a.lateDays || b.avgLateMinutes - a.avgLateMinutes)
      .map((p) => ({ id: p.id, name: p.name, role: p.role, photo: p.photo, lateDays: p.lateDays, avgLateMinutes: p.avgLateMinutes })),
    notTracked: people.filter((p) => !p.tracked).map((p) => ({ id: p.id, name: p.name, role: p.role, photo: p.photo })),
    today: {
      key: todayKey,
      in: people.filter((p) => p.todayState === 'IN').length,
      leave: people.filter((p) => p.todayState === 'LEAVE').length,
      notIn: people.filter((p) => p.todayState === 'NOT_IN' && p.tracked).length,
    },
    leave: {
      pending: pendingLeaves.filter((l) => l.employee).map((l) => ({ id: String(l._id), name: l.employee.name, role: l.employee.role, photo: l.employee.profileImage || null, type: l.leaveType, from: l.fromDate, to: l.toDate, days: l.totalDays, reason: l.reason, asked: l.createdAt })),
      outSoon,
      byType: Object.entries(byType).map(([type, d]) => ({ type, days: d })).sort((a, b) => b.days - a.days),
      lowBalance: lowBalance.sort((a, b) => a.left - b.left).slice(0, 12),
    },
    headcount: {
      start: headStart, end: headEnd,
      joined: people.filter((p) => p.joined).map((p) => ({ id: p.id, name: p.name, role: p.role })),
      exits: exitsInMonth.filter((e) => e.employee).map((e) => ({ name: e.employee.name, role: e.employee.role, resigned: e.resignationDate, lastDay: e.proposedLastDay, status: e.status, reason: e.reason || '' })),
      exitsOpen: exits.filter((e) => e.employee && !['SETTLED', 'WITHDRAWN'].includes(e.status)).length,
      attritionPct: pct(exitsInMonth.length, (headStart + headEnd) / 2),
      probationSoon: users.filter((u) => u.probationEndDate && u.probationEndDate >= now && u.probationEndDate <= in30)
        .map((u) => ({ id: String(u._id), name: u.name, role: u.role, ends: u.probationEndDate })).sort((a, b) => new Date(a.ends) - new Date(b.ends)),
      joiningDatesMissing: users.filter((u) => !u.dateOfJoining).length,
    },
    hiring: {
      openings: openings.length,
      vacancies: openings.reduce((s, o) => s + (o.vacancies || 0), 0),
      roles: openings.map((o) => ({ title: o.title, department: o.department, vacancies: o.vacancies || 1, openDays: Math.floor((now - new Date(o.createdAt)) / DAY_MS) })),
      pipeline: CANDIDATE_STEPS.map((s) => ({ status: s, count: candidates.find((c) => c._id === s)?.n || 0 })),
      rejected: candidates.find((c) => c._id === 'REJECTED')?.n || 0,
    },
  };
  if (showPay) {
    report.payroll = {
      payslips: payslips.length,
      staff: people.length,
      gross: payslips.reduce((s, p) => s + (p.grossEarnings || 0), 0),
      net: payslips.reduce((s, p) => s + (p.netPay || 0), 0),
      deductions: payslips.reduce((s, p) => s + (p.deductions || 0), 0),
    };
  }
  return report;
};

exports.HR_REPORT_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR'];
