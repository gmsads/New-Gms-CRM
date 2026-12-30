const Leave = require('../../domains/hr/leave.model');
const User = require('../../domains/users/user.model');
const Notification = require('../../domains/hr/notification.model');
const { createAuditLog } = require('../../guards/audit.helper');
const leaveCover = require('../../services/leaveCover.service');

// Check annual leave balance
const checkLeaveBalance = async (employeeId, leaveType, requestedDays) => {
  const currentYear = new Date().getFullYear();
  const start = new Date(currentYear, 0, 1);
  const end = new Date(currentYear, 11, 31);
  const used = await Leave.aggregate([
    { $match: { employee: employeeId, leaveType, status: { $in: ['HR_APPROVED', 'ADMIN_APPROVED'] }, fromDate: { $gte: start, $lte: end } } },
    { $group: { _id: null, total: { $sum: '$totalDays' } } },
  ]);
  const usedDays = used[0]?.total || 0;
  const limit = Leave.schema.statics?.LEAVE_LIMITS?.[leaveType] || Leave.LEAVE_LIMITS?.[leaveType] || 999;
  return { usedDays, limit, remaining: limit - usedDays, canTake: (usedDays + requestedDays) <= limit };
};

const LEAVE_VIEW_ALL = ['HR', 'ADMIN', 'MD_CEO', 'CEO', 'COO'];

// My balance for this year, per leave type
exports.getMyBalance = async (req, res) => {
  try {
    const limits = Leave.LEAVE_LIMITS || {};
    const year = new Date().getFullYear();
    const rows = await Leave.aggregate([
      { $match: { employee: req.user._id, fromDate: { $gte: new Date(year, 0, 1), $lte: new Date(year, 11, 31, 23, 59, 59) } } },
      { $group: { _id: { type: '$leaveType', status: '$status' }, days: { $sum: '$totalDays' } } },
    ]);
    const balance = Object.keys(limits).map((type) => {
      const sum = (pred) => rows.filter((r) => r._id.type === type && pred(r._id.status)).reduce((s, r) => s + (r.days || 0), 0);
      const used = sum((s) => s === 'HR_APPROVED' || s === 'ADMIN_APPROVED');
      const pending = sum((s) => s === 'PENDING');
      return { type, limit: limits[type], used, pending, remaining: Math.max(0, limits[type] - used) };
    });
    res.json({ year, balance });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Withdraw my own request while it is still waiting
exports.cancelMyLeave = async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id);
    if (!leave || String(leave.employee) !== String(req.user._id)) return res.status(404).json({ message: 'Leave not found.' });
    if (leave.status !== 'PENDING') return res.status(400).json({ message: 'Only a request that is still waiting can be withdrawn.' });
    leave.status = 'CANCELLED';
    await leave.save();
    await createAuditLog({ action: 'LEAVE_CANCELLED', performedBy: req.user, targetEmployee: req.user._id, newValue: { leaveStatus: 'CANCELLED' }, req });
    res.json({ message: 'Leave request withdrawn.', leave });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.submitLeave = async (req, res) => {
  try {
    const { leaveType, fromDate, toDate, reason, attachmentUrl } = req.body;
    const from = new Date(fromDate), to = new Date(toDate);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return res.status(400).json({ message: 'Pick both dates.' });
    if (to < from) return res.status(400).json({ message: 'The last day can\'t be before the first day.' });
    if (!reason || !String(reason).trim()) return res.status(400).json({ message: 'Add a reason.' });
    const totalDays = Math.floor((to - from) / (1000 * 60 * 60 * 24)) + 1;

    const clash = await Leave.findOne({
      employee: req.user._id,
      status: { $in: ['PENDING', 'HR_APPROVED', 'ADMIN_APPROVED'] },
      fromDate: { $lte: to }, toDate: { $gte: from },
    }).select('_id');
    if (clash) return res.status(400).json({ message: 'You already have leave asked for on some of these days.' });

    const balance = await checkLeaveBalance(req.user._id, leaveType, totalDays);
    if (!balance.canTake) {
      return res.status(400).json({ message: `Leave limit exceeded. Remaining: ${balance.remaining} days for ${leaveType}.` });
    }

    const leave = await Leave.create({
      employee: req.user._id, leaveType, fromDate: from, toDate: to,
      reason, attachmentUrl, leaveBalanceAtRequest: balance.remaining,
    });

    await createAuditLog({ action: 'LEAVE_SUBMITTED', performedBy: req.user, targetEmployee: req.user._id, newValue: { leaveType, totalDays }, req });

    const hrs = await User.find({ role: 'HR', status: 'ACTIVE' }).select('_id');
    if (hrs.length > 0) {
      await Notification.insertMany(hrs.map(hr => ({
        recipient: hr._id, type: 'LEAVE_SUBMITTED',
        title: `Leave Request — ${req.user.name}`,
        message: `${req.user.name} requested ${totalDays} day(s) of ${leaveType} leave.`,
        priority: 'MEDIUM', relatedEntity: { entityType: 'Leave', entityId: leave._id },
      })));
    }

    res.status(201).json({ message: 'Leave submitted successfully.', leave, balance });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.getLeaves = async (req, res) => {
  try {
    const { status, employeeId, leaveType, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (status) {
      if (status.includes(',')) {
        filter.status = { $in: status.split(',') };
      } else {
        filter.status = status;
      }
    }
    if (leaveType) filter.leaveType = leaveType;
    // Only HR and top management see other people's leave; everyone else sees their own.
    // ?mine=1 lets reviewers see just their own too (the "My Leaves" page).
    if (!LEAVE_VIEW_ALL.includes(req.user.role) || req.query.mine === '1') filter.employee = req.user._id;
    else if (employeeId) filter.employee = employeeId;

    const skip = (page - 1) * limit;
    const [leaves, total] = await Promise.all([
      Leave.find(filter).populate('employee', 'name department role').populate('hrReviewedBy', 'name').populate('adminReviewedBy', 'name').populate('cover.people', 'name').sort('-createdAt').skip(skip).limit(Number(limit)),
      Leave.countDocuments(filter),
    ]);
    res.json({ leaves, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.hrReviewLeave = async (req, res) => {
  try {
    const { action, notes } = req.body; // action: 'APPROVE' | 'REJECT'
    const leave = await Leave.findById(req.params.id).populate('employee', 'name _id');
    if (!leave) return res.status(404).json({ message: 'Leave not found.' });
    if (leave.status !== 'PENDING') return res.status(400).json({ message: 'Leave already reviewed.' });

    leave.status = action === 'APPROVE' ? 'HR_APPROVED' : 'HR_REJECTED';
    leave.hrReviewedBy = req.user._id;
    leave.hrReviewedAt = new Date();
    leave.hrNotes = notes || '';
    await leave.save();

    const auditAction = action === 'APPROVE' ? 'LEAVE_HR_APPROVED' : 'LEAVE_HR_REJECTED';
    await createAuditLog({ action: auditAction, performedBy: req.user, targetEmployee: leave.employee._id, newValue: { leaveStatus: leave.status }, req });

    await Notification.create({
      recipient: leave.employee._id, type: action === 'APPROVE' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      title: `Leave ${action === 'APPROVE' ? 'Approved' : 'Rejected'} by HR`,
      message: notes || `Your leave request has been ${action === 'APPROVE' ? 'approved' : 'rejected'} by HR.`,
      priority: 'HIGH', relatedEntity: { entityType: 'Leave', entityId: leave._id },
    });

    await leaveCover.afterReview(leave._id, req.user);
    res.json({ message: `Leave ${action === 'APPROVE' ? 'approved' : 'rejected'} by HR.`, leave });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.adminOverrideLeave = async (req, res) => {
  try {
    const { action, notes } = req.body;
    const leave = await Leave.findById(req.params.id).populate('employee', 'name _id');
    if (!leave) return res.status(404).json({ message: 'Leave not found.' });

    leave.status = action === 'APPROVE' ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED';
    leave.adminReviewedBy = req.user._id;
    leave.adminReviewedAt = new Date();
    leave.adminNotes = notes || '';
    await leave.save();

    const auditAction = action === 'APPROVE' ? 'LEAVE_ADMIN_APPROVED' : 'LEAVE_ADMIN_REJECTED';
    await createAuditLog({ action: auditAction, performedBy: req.user, targetEmployee: leave.employee._id, newValue: { leaveStatus: leave.status }, req });

    await Notification.create({
      recipient: leave.employee._id, type: action === 'APPROVE' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      title: `Leave ${action === 'APPROVE' ? 'Approved' : 'Rejected'} by Admin`,
      message: notes || `Your leave has been ${action === 'APPROVE' ? 'approved' : 'rejected'} by Admin.`,
      priority: 'CRITICAL', relatedEntity: { entityType: 'Leave', entityId: leave._id },
    });

    await leaveCover.afterReview(leave._id, req.user);
    res.json({ message: `Admin override applied: ${leave.status}`, leave });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
