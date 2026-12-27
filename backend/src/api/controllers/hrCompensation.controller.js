const safeBody = require('../../utils/safeBody');
const Compensation = require('../../domains/hr/compensation.model');

// Fields only the review endpoint may set; create/update must not let a client approve or pay.
const REVIEW_FIELDS = ['status', 'managerApprovedBy', 'hrApprovedBy', 'rejectionReason', 'reviewLog', 'payrollMonth'];

// Review steps: from status -> { next status, roles that may do it }.
// Manager sign-off is management's (ADMIN/MD_CEO), so HR cannot approve its own entry alone.
const REVIEW_STEPS = {
  SUBMITTED:        { next: 'MANAGER_APPROVED', roles: ['ADMIN', 'MD_CEO'] },
  MANAGER_APPROVED: { next: 'HR_APPROVED',      roles: ['HR', 'ADMIN', 'MD_CEO'] },
  HR_APPROVED:      { next: 'COMPLETED',        roles: ['HR', 'ADMIN', 'MD_CEO'] },
};

// --- Compensation ---
exports.getCompensations = async (req, res) => {
  try {
    const compensations = await Compensation.find()
      .populate('employee', 'name email role department')
      .populate('reviewLog.by', 'name role')
      .sort({ date: -1 });
    res.json(compensations);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/** PATCH /compensations/:id/review  { action: 'approve' | 'reject', note } — one step at a time. */
exports.reviewCompensation = async (req, res) => {
  try {
    const { action } = req.body || {};
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    if (!['approve', 'reject'].includes(action)) return res.status(400).json({ message: 'Action must be approve or reject.' });
    const comp = await Compensation.findById(req.params.id);
    if (!comp) return res.status(404).json({ message: 'Compensation not found' });
    if (comp.payrollMonth) return res.status(409).json({ message: 'This entry is part of a payroll month. It is marked paid when that salary is paid.' });
    const step = REVIEW_STEPS[comp.status];
    if (!step) return res.status(409).json({ message: 'This entry is already closed.' });
    if (!step.roles.includes(req.user.role)) {
      return res.status(403).json({ message: comp.status === 'SUBMITTED' ? 'The manager step needs Admin or MD/CEO.' : 'You cannot review this step.' });
    }
    if (action === 'reject' && !note) return res.status(400).json({ message: 'Please give a reason for rejecting.' });

    const nextStatus = action === 'reject' ? 'REJECTED' : step.next;
    // Only move it if nobody else changed it meanwhile (two people clicking at once).
    const set = { status: nextStatus };
    if (nextStatus === 'MANAGER_APPROVED') set.managerApprovedBy = req.user._id;
    if (nextStatus === 'HR_APPROVED') set.hrApprovedBy = req.user._id;
    if (nextStatus === 'REJECTED') set.rejectionReason = note;
    const updated = await Compensation.findOneAndUpdate(
      { _id: comp._id, status: comp.status, payrollMonth: null },
      { $set: set, $push: { reviewLog: { action: nextStatus, by: req.user._id, at: new Date(), note: note || undefined } } },
      { new: true },
    ).populate('employee', 'name email role department').populate('reviewLog.by', 'name role');
    if (!updated) return res.status(409).json({ message: 'Someone else reviewed this entry just now. Please refresh.' });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.createCompensation = async (req, res) => {
  try {
    if (!(Number(req.body?.amount) > 0)) return res.status(400).json({ message: 'Enter an amount more than zero.' });
    const compensation = new Compensation(safeBody(req.body, { deny: REVIEW_FIELDS }));
    await compensation.save();
    res.status(201).json(compensation);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateCompensation = async (req, res) => {
  try {
    const existing = await Compensation.findById(req.params.id).select('status');
    if (!existing) return res.status(404).json({ message: 'Compensation not found' });
    // Once approval has started, the amount and details are locked.
    if (existing.status !== 'SUBMITTED') return res.status(409).json({ message: 'This entry is already under review and cannot be edited.' });
    if (req.body?.amount !== undefined && !(Number(req.body.amount) > 0)) return res.status(400).json({ message: 'Enter an amount more than zero.' });
    const compensation = await Compensation.findByIdAndUpdate(req.params.id, safeBody(req.body, { deny: REVIEW_FIELDS }), { new: true, runValidators: true });
    if (!compensation) return res.status(404).json({ message: 'Compensation not found' });
    res.json(compensation);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.deleteCompensation = async (req, res) => {
  try {
    const existing = await Compensation.findById(req.params.id).select('payrollMonth');
    if (existing?.payrollMonth) return res.status(409).json({ message: 'This entry is part of a payroll month and cannot be deleted.' });
    const compensation = await Compensation.findOneAndDelete({ _id: req.params.id, payrollMonth: null });
    if (!compensation) return res.status(404).json({ message: 'Compensation not found' });
    res.json({ message: 'Compensation deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
