const Attendance = require('../../domains/hr/attendance.model');
const Approval = require('../../domains/hr/approval.model');
const { createAuditLog } = require('../../guards/audit.helper');
const mongoose = require('mongoose');
const User = require('../../domains/users/user.model');
const Branch = require('../../domains/hr/branch.model');
const self = require('../../services/selfAttendance.service');
const { performanceUserIds } = require('../../utils/performanceScope');

const MAX_EDITS = 2;
const OLD_DAYS = 2;

exports.markAttendance = async (req, res) => {
  try {
    const { employeeId, date, status, loginTime, logoutTime, notes, department } = req.body;
    const existing = await Attendance.findOne({ employee: employeeId, date: new Date(date) });
    if (existing) return res.status(409).json({ message: 'Attendance already marked. Use edit endpoint.' });

    let workHours;
    if (loginTime && logoutTime) {
      const [lh, lm] = loginTime.split(':').map(Number);
      const [oh, om] = logoutTime.split(':').map(Number);
      workHours = ((oh * 60 + om) - (lh * 60 + lm)) / 60;
    }

    const record = await Attendance.create({
      employee: employeeId, date: new Date(date), status,
      loginTime, logoutTime, workHours, notes,
      markedBy: req.user._id, department,
    });
    await createAuditLog({ action: 'ATTENDANCE_MARKED', performedBy: req.user, targetEmployee: employeeId, newValue: { date, status }, req });
    res.status(201).json({ message: 'Attendance marked.', record });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.editAttendance = async (req, res) => {
  try {
    const { newStatus, reason, loginTime, logoutTime } = req.body;
    if (!reason) return res.status(400).json({ message: 'Edit reason is required.' });
    const record = await Attendance.findById(req.params.id);
    if (!record) return res.status(404).json({ message: 'Record not found.' });

    if (record.editCount >= MAX_EDITS)
      return res.status(403).json({ message: `Maximum ${MAX_EDITS} edits allowed per record.` });

    const daysDiff = (Date.now() - new Date(record.date)) / (1000 * 60 * 60 * 24);
    if (daysDiff > OLD_DAYS && !['ADMIN', 'MD_CEO'].includes(req.user.role)) {
      const approval = await Approval.create({
        type: 'ATTENDANCE_EDIT_OLD', targetEmployee: record.employee,
        initiatedBy: req.user._id, status: 'PENDING',
        previousValue: { status: record.status }, newValue: { status: newStatus }, hrNotes: reason,
      });
      return res.status(202).json({ message: 'Edit requires Admin approval for old records.', approvalId: approval._id });
    }

    record.editLog.push({ editedBy: req.user._id, editedAt: new Date(), previousStatus: record.status, newStatus, reason });
    record.editCount += 1;
    if (newStatus) record.status = newStatus;
    if (loginTime) record.loginTime = loginTime;
    if (logoutTime) record.logoutTime = logoutTime;
    await record.save();
    await createAuditLog({ action: 'ATTENDANCE_EDITED', performedBy: req.user, targetEmployee: record.employee, previousValue: { status: record.status }, newValue: { status: newStatus }, req, notes: reason });
    res.json({ message: 'Attendance updated.', editCount: record.editCount });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getAttendance = async (req, res) => {
  try {
    const { employeeId, month, year, department, status, date } = req.query;
    const filter = {};
    // ?date=today or ?date=YYYY-MM-DD: that one day.
    if (date) filter.date = self.dayDate(date === 'today' ? self.dayKey() : String(date).slice(0, 10));
    if (employeeId) filter.employee = employeeId;
    if (department) filter.department = department;
    if (status) filter.status = status;
    if (month && year) {
      filter.date = { $gte: new Date(year, month - 1, 1), $lte: new Date(year, month, 0, 23, 59, 59) };
    }
    const records = await Attendance.find(filter).populate('employee', 'name department role').populate('markedBy', 'name').sort({ date: -1 }).limit(500);
    res.json({ records, total: records.length });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getReport = async (req, res) => {
  try {
    const { month, year, department } = req.query;
    if (!month || !year) return res.status(400).json({ message: 'Month and year required.' });
    const filter = { date: { $gte: new Date(year, month - 1, 1), $lte: new Date(year, month, 0, 23, 59, 59) } };
    if (department) filter.department = department;
    const report = await Attendance.aggregate([
      { $match: filter },
      { $group: { _id: { employee: '$employee', status: '$status' }, count: { $sum: 1 } } },
      { $group: { _id: '$_id.employee', statusBreakdown: { $push: { status: '$_id.status', count: '$count' } }, totalDays: { $sum: '$count' } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'employee' } },
      { $unwind: '$employee' },
      { $project: { employeeName: '$employee.name', department: '$employee.department', role: '$employee.role', statusBreakdown: 1, totalDays: 1 } },
    ]);
    res.json({ report, month, year });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Self check-in / check-out (every signed-in employee) ─────────────────────────
const sendErr = (res, err) => (err.statusCode
  ? res.status(err.statusCode).json({ message: err.message, code: err.code, ...err.extra })
  : res.status(500).json({ message: err.message }));

exports.myToday = async (req, res) => {
  try { res.json({ success: true, data: await self.today(req.user._id) }); } catch (err) { sendErr(res, err); }
};
exports.checkIn = async (req, res) => {
  try { res.json({ success: true, data: await self.checkIn(req.user._id, req.body) }); } catch (err) { sendErr(res, err); }
};
exports.checkOut = async (req, res) => {
  try { res.json({ success: true, data: await self.checkOut(req.user._id, req.body) }); } catch (err) { sendErr(res, err); }
};

// ── Day board: who is in, late, out in the field, on leave or not checked in ─────
// Management and HR see everyone; managers see their team.
exports.board = async (req, res) => {
  try {
    const ids = await performanceUserIds(req.user);
    const full = ids === null;
    if (!full && ids.length <= 1) return res.status(403).json({ message: 'Only HR, management and managers can see the attendance board.' });
    const key = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : self.dayKey();
    const isToday = key === self.dayKey();
    const isFuture = key > self.dayKey();

    const userFilter = { status: { $nin: ['INACTIVE', 'SUSPENDED', 'TERMINATED'] }, role: { $nin: self.EXEMPT_ROLES } };
    if (!full) userFilter._id = { $in: ids.map((i) => new mongoose.Types.ObjectId(String(i))) };
    if (req.query.branch === 'none') userFilter.homeBranch = null;
    else if (mongoose.isValidObjectId(req.query.branch)) userFilter.homeBranch = req.query.branch;
    const people = await User.find(userFilter).select('name role department profileImage homeBranch').populate('homeBranch', 'name code').sort({ name: 1 }).limit(1000).lean();
    const recs = await Attendance.find({ employee: { $in: people.map((p) => p._id) }, date: self.dayDate(key) }).lean();
    const byUser = new Map(recs.map((r) => [String(r.employee), r]));

    const counts = { onTime: 0, late: 0, field: 0, leave: 0, notIn: 0, total: people.length };
    const rows = people.map((p) => {
      const r = byUser.get(String(p._id));
      let state;
      if (r && ['LEAVE', 'HOLIDAY'].includes(r.status)) state = r.status;
      else if (r && r.status === 'ABSENT') state = 'ABSENT';
      else if (r?.checkIn?.at) state = r.onTime === false ? 'LATE' : 'ON_TIME';
      else if (r) state = 'MARKED';          // HR marked them present by hand
      else state = isToday || isFuture ? 'NOT_IN' : 'ABSENT';
      if (state === 'ON_TIME' || state === 'MARKED') counts.onTime += 1;
      if (state === 'LATE') counts.late += 1;
      if (state === 'LEAVE' || state === 'HOLIDAY') counts.leave += 1;
      if (state === 'NOT_IN' || state === 'ABSENT') counts.notIn += 1;
      if (r?.mode === 'FIELD' && r?.checkIn?.at) counts.field += 1;
      return {
        _id: p._id, name: p.name, role: p.role, department: p.department, profileImage: p.profileImage,
        mode: self.modeFor(p.role), branch: p.homeBranch ? { _id: p.homeBranch._id, name: p.homeBranch.name, code: p.homeBranch.code } : null,
        state, loginTime: r?.loginTime || null, logoutTime: r?.logoutTime || null, lateMinutes: r?.lateMinutes || 0,
        checkIn: r?.checkIn?.at ? r.checkIn : null, checkOut: r?.checkOut?.at ? r.checkOut : null, workHours: r?.workHours ?? null,
      };
    });
    const branches = await Branch.find({ isActive: true }).select('name code').sort({ name: 1 }).lean();
    res.json({ success: true, data: { date: key, isToday, counts, rows, branches } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};