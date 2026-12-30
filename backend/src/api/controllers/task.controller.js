const Task = require('../../domains/sales/task.model');
const { isTeamLead, isIntern } = require('../../domains/hr/positions');
const { getLeadUserIds } = require('../../utils/team.helper');
const safeBody = require('../../utils/safeBody');

// GET /api/tasks
exports.getTasks = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.assignedTo) filter.assignedTo = req.query.assignedTo;
    const tasks = await Task.find(filter)
      .populate('assignedTo', 'name')
      .populate('createdBy', 'name')
      .sort('-createdAt');
    res.json(tasks);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/tasks/:id
exports.getTask = async (req, res) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('assignedTo', 'name')
      .populate('createdBy', 'name');
    if (!task) return res.status(404).json({ message: 'Task not found' });
    res.json(task);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/tasks
exports.createTask = async (req, res) => {
  try {
    const task = await Task.create({ ...safeBody(req.body), createdBy: req.user._id });
    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// PUT /api/tasks/:id
// Same roles that may delete tasks may edit any task.
const leadsTask = async (user, task) => isTeamLead(user) && task.assignedTo && (await getLeadUserIds(user)).includes(String(task.assignedTo));
const TASK_MANAGER_ROLES = ['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'HR', 'IT'];

exports.updateTask = async (req, res) => {
  try {
    // The route has no role check, so ownership is enforced here (any user could edit any task).
    const existing = await Task.findById(req.params.id).select('assignedTo createdBy').lean();
    if (!existing) return res.status(404).json({ message: 'Task not found' });

    const uid = String(req.user._id);
    const isManager = (TASK_MANAGER_ROLES.includes(req.user.role) && !isIntern(req.user)) || await leadsTask(req.user, existing);
    const isCreator = String(existing.createdBy) === uid;
    const isAssignee = String(existing.assignedTo) === uid;
    if (!isManager && !isCreator && !isAssignee) {
      return res.status(403).json({ message: 'You can only update tasks you created or are assigned to.' });
    }

    // An assignee who didn't create the task may only progress it, not reassign or rewrite it.
    const changes = (isManager || isCreator)
      ? safeBody(req.body)
      : safeBody(req.body, { allow: ['status', 'description'] });

    const task = await Task.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true });
    if (!task) return res.status(404).json({ message: 'Task not found' });
    res.json(task);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// DELETE /api/tasks/:id
exports.deleteTask = async (req, res) => {
  try {
    if (isIntern(req.user)) return res.status(403).json({ message: 'An intern cannot remove tasks.' });
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    res.json({ message: 'Task removed' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
