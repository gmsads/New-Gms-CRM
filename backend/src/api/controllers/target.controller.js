const escapeRegex = require('../../utils/escapeRegex');
const mongoose = require('mongoose');
const Target = require('../../domains/targets/target.model');
const User = require('../../domains/users/user.model');
const Order = require('../../domains/orders/order.model');
const Visit = require('../../domains/field/visits/visit.model');
const { madeBetween } = require('../../domains/field/visits/visitRules');
const { creditedSales } = require('../../services/fieldCredit.service');
const Appointment = require('../../domains/sales/appointments/appointment.model');
const { getManagedUserIds } = require('../../utils/team.helper');

// Who sees and manages whose targets. Executives see only their own. Everyone else
// gets the same team as orders and the dashboard (Team model, via getAccessibleUserIds),
// plus anyone who reports to them directly; full-access roles get null (everyone).
// Sales managers, branch heads and the admin-level heads set targets.
const ASSIGNERS = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'BRANCH_HEAD'];
// Fields an edit may change; ownership and the audit trail are never taken from the body.
const EDITABLE = ['title', 'branch', 'department', 'employee', 'role', 'targetType', 'category', 'difficultyLevel',
  'period', 'startDate', 'endDate', 'targetValue', 'achievedValue', 'weightage', 'notes', 'status'];

const targetScope = getManagedUserIds;
const inScope = (scope, employeeId) => !scope || scope.includes(String(employeeId));
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));

// Create a new target
exports.assignTarget = async (req, res) => {
  try {
    const data = req.body;
    
    // Authorization check
    if (!ASSIGNERS.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You are not authorized to assign targets.' });
    }
    if (!data?.employee || !inScope(await targetScope(req.user), data.employee)) {
      return res.status(403).json({ success: false, message: 'You can only assign targets to people on your team.' });
    }

    // One live target per person, type and period. If another head already set it,
    // show theirs instead of quietly adding a second, conflicting one.
    if (data.startDate && data.endDate) {
      const existing = await Target.findOne({
        employee: data.employee, targetType: data.targetType,
        status: { $nin: ['Expired', 'Missed'] },
        startDate: { $lte: new Date(data.endDate) }, endDate: { $gte: new Date(data.startDate) },
      }).populate('assignedBy', 'name role').lean();
      if (existing) {
        return res.status(409).json({
          success: false, code: 'TARGET_EXISTS', data: existing,
          message: `${existing.assignedBy?.name || 'Another head'} already set a ${existing.targetType.replace(' Target', '').toLowerCase()} target of ${existing.targetValue} for these dates.`,
        });
      }
    }

    const target = new Target({
      ...pick(data, EDITABLE),
      assignedBy: req.user._id,
      history: [{
        action: 'CREATED',
        performedBy: req.user._id,
        notes: 'Target assigned',
        newValue: data
      }]
    });

    await target.save();
    res.status(201).json({ success: true, data: target, message: 'Target assigned successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// Update an existing target
exports.updateTarget = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const target = await Target.findById(id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Target not found' });
    }

    if (!ASSIGNERS.includes(req.user.role)) {
       return res.status(403).json({ success: false, message: 'You are not authorized to update targets.' });
    }
    const scope = await targetScope(req.user);
    if (!inScope(scope, target.employee) || (updateData?.employee && !inScope(scope, updateData.employee))) {
      return res.status(403).json({ success: false, message: 'You can only change targets for people on your team.' });
    }

    const previousValue = target.toObject();

    Object.assign(target, pick(updateData, EDITABLE));
    
    target.history.push({
      action: 'UPDATED',
      performedBy: req.user._id,
      notes: 'Target details updated',
      previousValue,
      newValue: updateData
    });

    await target.save();
    res.json({ success: true, data: target, message: 'Target updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// Update target progress
exports.updateProgress = async (req, res) => {
  try {
    const { id } = req.params;
    const { achievedValue, notes } = req.body;

    const target = await Target.findById(id);
    if (!target) return res.status(404).json({ success: false, message: 'Target not found' });

    // Allow employee to update their own target, or managers
    const isOwn = target.employee.toString() === req.user._id.toString();
    if (!isOwn && !(ASSIGNERS.includes(req.user.role) && inScope(await targetScope(req.user), target.employee))) {
      return res.status(403).json({ success: false, message: 'Not authorized to update this target progress.' });
    }

    const previousValue = { achievedValue: target.achievedValue, status: target.status };
    
    target.achievedValue = achievedValue;
    
    target.history.push({
      action: 'PROGRESS_UPDATED',
      performedBy: req.user._id,
      notes: notes || 'Progress updated',
      previousValue,
      newValue: { achievedValue: target.achievedValue }
    });

    await target.save();
    res.json({ success: true, data: target, message: 'Progress updated.' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// Visits and appointments that count as done for a target.
const APPT_DONE = ['SALE_CONFIRMED', 'LOST', 'FOLLOWUP_REQUIRED', 'CLIENT_NOT_AVAILABLE'];

// Work out what the person has actually done in the target's dates, so nobody has to
// type progress in by hand. A manual figure still wins if it is higher.
async function withLiveProgress(target) {
  const emp = target.employee?._id || target.employee;
  if (!emp) return target;
  const range = { $gte: target.startDate, $lte: target.endDate };
  let actual = null;
  if (target.targetType === 'Revenue Target') {
    // Orders closed with a field executive are shared (see fieldCredit.service).
    actual = await creditedSales(emp, target.startDate, target.endDate);
  } else if (target.targetType === 'Client Visits Target') {
    actual = await Visit.countDocuments({ assignedTo: emp, ...madeBetween(target.startDate, new Date(new Date(target.endDate).getTime() + 1)) });
  } else if (target.targetType === 'Appointments Target') {
    actual = await Appointment.countDocuments({ assignedTo: emp, status: { $in: APPT_DONE }, updatedAt: range });
  }
  if (actual !== null) target.achievedValue = Math.max(target.achievedValue || 0, actual);
  return target;
}

// List targets with advanced filtering and RBAC
exports.listTargets = async (req, res) => {
  try {
    const { 
      branch, employee, department, role, period, 
      targetType, category, status, search, 
      page = 1, limit = 25 
    } = req.query;

    const filter = {};

    // Visibility: the shared team scope (see targetScope). An employee filter narrows
    // within it and never widens it.
    const scope = await targetScope(req.user);
    if (employee && !inScope(scope, employee)) {
      return res.json({ success: true, data: [], pagination: { total: 0, page: Number(page), pages: 0, hasMore: false } });
    }
    if (employee) filter.employee = employee;
    else if (scope) filter.employee = { $in: scope };
    if (branch) filter.branch = branch;
    if (department) filter.department = department;
    if (role) filter.role = role;
    if (period) filter.period = period;
    if (targetType) filter.targetType = targetType;
    if (category) filter.category = category;
    if (status) filter.status = status;

    if (search) {
      filter.title = { $regex: escapeRegex(search), $options: 'i' };
    }

    const skip = (page - 1) * limit;

    const [targets, total] = await Promise.all([
      Target.find(filter)
        .populate('employee', 'name email role profileImage')
        .populate('assignedBy', 'name role')
        .sort({ endDate: 1, createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .lean(),
      Target.countDocuments(filter)
    ]);

    const targetsWithProgress = await Promise.all(targets.map(withLiveProgress));

    res.json({
      success: true,
      data: targetsWithProgress,
      pagination: {
        total,
        page: Number(page),
        pages: Math.ceil(total / limit),
        hasMore: skip + targets.length < total
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Target Analytics Dashboard Data
exports.getAnalytics = async (req, res) => {
  try {
    const { branch, employee, period } = req.query;
    const match = {};

    const scope = await targetScope(req.user);
    if (employee && (!inScope(scope, employee) || !mongoose.isValidObjectId(employee))) {
      return res.json({ success: true, data: { overview: { totalAssigned: 0, achieved: 0, pending: 0, inProgress: 0, missed: 0 }, branchPerformance: [], topPerformers: [] } });
    }
    if (employee) match.employee = new mongoose.Types.ObjectId(employee);
    else if (scope) match.employee = { $in: scope.map((id) => new mongoose.Types.ObjectId(id)) };
    if (branch) match.branch = branch;
    if (period) match.period = period;

    // Run aggregations
    const overview = await Target.aggregate([
      { $match: match },
      { $group: {
          _id: null,
          totalAssigned: { $sum: 1 },
          achieved: { $sum: { $cond: [{ $in: ['$status', ['Achieved', 'Overachieved']] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] } },
          inProgress: { $sum: { $cond: [{ $eq: ['$status', 'In Progress'] }, 1, 0] } },
          missed: { $sum: { $cond: [{ $in: ['$status', ['Missed', 'Expired']] }, 1, 0] } }
      }}
    ]);

    // Branch-wise Performance
    const branchPerformance = await Target.aggregate([
      { $match: match },
      { $group: {
          _id: '$branch',
          totalTargets: { $sum: 1 },
          achievedTargets: { $sum: { $cond: [{ $in: ['$status', ['Achieved', 'Overachieved']] }, 1, 0] } }
      }},
      { $project: {
          branch: '$_id',
          totalTargets: 1,
          achievedTargets: 1,
          achievementRate: { $multiply: [{ $divide: ['$achievedTargets', { $cond: [{ $eq: ['$totalTargets', 0] }, 1, '$totalTargets'] }] }, 100] }
      }},
      { $sort: { achievementRate: -1 } }
    ]);

    // Top Performers (Employees)
    const topPerformers = await Target.aggregate([
      { $match: { ...match, status: { $in: ['Achieved', 'Overachieved'] } } },
      { $group: {
          _id: '$employee',
          achievedCount: { $sum: 1 },
          totalScore: { $sum: '$weightage' }
      }},
      { $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'userDetails'
      }},
      { $unwind: '$userDetails' },
      { $project: {
          name: '$userDetails.name',
          role: '$userDetails.role',
          achievedCount: 1,
          totalScore: 1
      }},
      { $sort: { achievedCount: -1, totalScore: -1 } },
      { $limit: 5 }
    ]);

    res.json({
      success: true,
      data: {
        overview: overview[0] || { totalAssigned: 0, achieved: 0, pending: 0, inProgress: 0, missed: 0 },
        branchPerformance,
        topPerformers
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.withLiveProgress = withLiveProgress;
