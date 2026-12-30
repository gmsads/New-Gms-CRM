/** Everything about one employee on one page, for HR and Admin. */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Team = require('../domains/hr/team.model');
const Attendance = require('../domains/hr/attendance.model');
const Leave = require('../domains/hr/leave.model');
const SalaryRecord = require('../domains/hr/salaryRecord.model');
const SalaryAdvance = require('../domains/hr/salaryAdvance.model');
const Payslip = require('../domains/hr/payslip.model');
const { titleOf } = require('../domains/hr/positions');
const Promotion = require('../domains/hr/promotion.model');
const Training = require('../domains/hr/training.model');
const AuditLog = require('../domains/hr/auditLog.model');
const ExitProcess = require('../domains/hr/exitProcess.model');
const assets = require('./companyAssets.service');
const letters = require('./hrLetters.service');
const handover = require('./handover.service');
const { istKey, monthLabel } = require('./payrollCalc');

const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const DAY_MS = 864e5;

exports.fileOf = async (id, user) => {
  if (!mongoose.isValidObjectId(id)) throw fail('Employee not found', 404);
  const doc = await User.findOne({ _id: id, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true })
    .select('+aadhaarNumber +panNumber -password -passwordResetToken -passwordResetExpires').populate('reportingManager', 'name role').populate('homeBranch', 'name').populate('createdBy', 'name').lean();
  if (!doc) throw fail('Employee not found', 404);
  const { aadhaarNumber, panNumber, documents = [], currentSalary, ...employee } = doc;
  const last4 = (v) => (v ? String(v).slice(-4) : '');
  const thisMonth = istKey(new Date()).slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${thisMonth}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); }).reverse();
  const from = new Date(`${months[0]}-01T00:00:00+05:30`);
  const yearStart = new Date(`${thisMonth.slice(0, 4)}-01-01T00:00:00+05:30`);
  const seePay = !(['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(doc.role) && !['ADMIN', 'MD_CEO'].includes(user.role));

  const [teams, reports, att, leaves, salaries, advances, slips, promotions, trainings, log, exit, items, made, work, removal, promotion] = await Promise.all([
    Team.find({ $or: [{ members: id }, { manager: id }, { teamLeader: id }] }).select('name').lean(),
    User.countDocuments({ reportingManager: id, status: { $ne: 'INACTIVE' } }),
    Attendance.find({ employee: id, date: { $gte: new Date(from.getTime() - DAY_MS) } }).select('date status onTime lateMinutes').lean(),
    Leave.find({ employee: id }).select('leaveType fromDate toDate totalDays status reason').sort({ fromDate: -1 }).limit(50).lean(),
    seePay ? SalaryRecord.find({ employee: id }).sort({ fromMonth: -1, createdAt: -1 }).lean() : [],
    seePay ? SalaryAdvance.find({ employee: id }).sort({ createdAt: -1 }).lean() : [],
    seePay ? Payslip.find({ employee: id, run: { $exists: true } }).select('monthKey netPay paidAt').sort({ monthKey: -1 }).limit(24).lean() : [],
    Promotion.find({ employee: id }).sort({ effectiveDate: -1 }).lean(),
    Training.find({ 'assignedTo.employee': id }).select('title startDate endDate assignedTo').lean(),
    AuditLog.find({ targetEmployee: id }).populate('performedBy', 'name').sort({ createdAt: -1 }).limit(30).select('action performedBy createdAt changedFields').lean(),
    ExitProcess.findOne({ employee: id }).select('status proposedLastDay').lean(),
    assets.ofPerson(id), letters.list(id),
    // HR may open an Admin's page, but not hand over an Admin's work.
    handover.preview(id, user).catch((e) => { if (e.statusCode === 403) return null; throw e; }),
    require('./employeeRemoval.service').pendingFor(id),
    require('./promotion.service').pendingFor(id),
  ]);

  const byDay = new Map(); att.forEach((a) => byDay.set(istKey(a.date), a));
  const attendance = months.map((m) => {
    const days = [...byDay].filter(([k]) => k.startsWith(m)).map(([, a]) => a);
    const n = (...s) => days.filter((a) => s.includes(a.status)).length;
    return { month: m, label: monthLabel(m), present: n('PRESENT', 'WORK_FROM_HOME'), half: n('HALF_DAY'), absent: n('ABSENT'), leave: n('LEAVE'), late: days.filter((a) => a.onTime === false || a.lateMinutes > 0).length };
  });
  const approved = salaries.filter((s) => s.status === 'APPROVED');
  return {
    employee: { ...employee, savedIds: { aadhaar: last4(aadhaarNumber), pan: last4(panNumber) } },
    teams: teams.map((t) => t.name), reports, attendance,
    leaves: { list: leaves, usedThisYear: leaves.filter((l) => ['HR_APPROVED', 'ADMIN_APPROVED'].includes(l.status) && l.fromDate >= yearStart).reduce((s, l) => s + (l.totalDays || 0), 0), waiting: leaves.filter((l) => l.status === 'PENDING').length },
    pay: seePay ? {
      salary: approved.find((s) => s.fromMonth <= thisMonth)?.amount || null,
      history: salaries.map((s) => ({ id: String(s._id), amount: s.amount, fromMonth: s.fromMonth, status: s.status, reason: s.reason || '' })),
      advances: advances.map((a) => ({ id: String(a._id), amount: a.amount, status: a.status, givenAt: a.givenAt, balance: a.status === 'GIVEN' ? a.amount - a.recovered.reduce((s, r) => s + r.amount, 0) : null })),
      payslips: slips.map((s) => ({ id: String(s._id), label: monthLabel(s.monthKey), net: s.netPay, paid: !!s.paidAt })),
    } : null,
    assets: items, uploads: documents.map((url) => ({ url, name: decodeURIComponent(String(url).split('/').pop()) })), letters: made,
    promotions: promotions.map((p) => ({ kind: p.kind, from: titleOf(p.previousRole, p.previousPosition), to: titleOf(p.newRole, p.newPosition), at: p.effectiveDate, reason: p.reason })),
    trainings: trainings.map((t) => ({ title: t.title, start: t.startDate, end: t.endDate, status: t.assignedTo.find((a) => String(a.employee) === String(id))?.status })),
    work, removal, promotion, exit: exit ? { status: ExitProcess.statusOf(exit.status), lastDay: exit.proposedLastDay || null } : null,
    log: log.map((l) => ({ at: l.createdAt, by: l.performedBy?.name || '', action: l.action, fields: l.changedFields || [] })),
  };
};
