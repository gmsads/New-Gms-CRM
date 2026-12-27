const AuditLog = require('../../domains/hr/auditLog.model');
const { safeLog } = require('../../utils/hidePrivate');
const User = require('../../domains/users/user.model');
const { bad, pagination, dateRange, searchRegex } = require('../../utils/reviewQuery');

// GET /api/audit-logs — Admin/MD only, full trail
exports.getAuditLogs = async (req, res) => {
  try {
    const { action, performedBy, targetEmployee, from, to, page = 1, limit = 50 } = req.query;
    const filter = {};
    if (action) filter.action = action;
    if (performedBy) filter.performedBy = performedBy;
    if (targetEmployee) filter.targetEmployee = targetEmployee;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }
    const skip = (page - 1) * limit;
    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('performedBy', 'name role')
        .populate('targetEmployee', 'name role department')
        .sort({ createdAt: -1 })
        .skip(skip).limit(Number(limit)).lean(),
      AuditLog.countDocuments(filter),
    ]);
    res.json({ logs: logs.map(safeLog), total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/audit-logs/hr-activity — Admin monitoring of HR actions only
exports.getHRActivityLogs = async (req, res) => {
  try {
    const hrActions = [
      'EMPLOYEE_CREATED', 'ATTENDANCE_MARKED', 'ATTENDANCE_EDITED',
      'LEAVE_HR_APPROVED', 'LEAVE_HR_REJECTED', 'DOCUMENT_UPLOADED',
      'PROFILE_UPDATED', 'EXIT_INITIATED', 'PROBATION_REVIEWED',
    ];
    const { from, to, page = 1, limit = 30 } = req.query;
    const filter = { action: { $in: hrActions } };
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }
    const skip = (page - 1) * limit;
    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('performedBy', 'name role')
        .populate('targetEmployee', 'name')
        .sort({ createdAt: -1 })
        .skip(skip).limit(Number(limit)).lean(),
      AuditLog.countDocuments(filter),
    ]);

    // Suspicious activity detection
    const suspiciousFlags = [];
    const recentHour = new Date(Date.now() - 60 * 60 * 1000);
    const recentCreations = await AuditLog.countDocuments({ action: 'EMPLOYEE_CREATED', createdAt: { $gte: recentHour } });
    if (recentCreations >= 5) suspiciousFlags.push({ type: 'MASS_CREATION', message: `${recentCreations} employees created in the last hour.`, severity: 'HIGH' });
    const recentAttEdits = await AuditLog.countDocuments({ action: 'ATTENDANCE_EDITED', createdAt: { $gte: recentHour } });
    if (recentAttEdits >= 10) suspiciousFlags.push({ type: 'MASS_ATT_EDIT', message: `${recentAttEdits} attendance edits in the last hour.`, severity: 'CRITICAL' });

    res.json({ logs: logs.map(safeLog), total, suspiciousFlags, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── GET /api/audit-logs/screen/:view ────────────────────────────────────────
// The four Audit & Logs screens. They say what happened, to what and by whom; old and new
// values are not sent, only a short label (order number, name...) picked from a fixed list.
const LABELS = ['orderNumber', 'paymentNumber', 'quotationNumber', 'prospectNumber', 'invoiceNumber', 'month', 'leaveType', 'title', 'companyName', 'company', 'name'];
const labelOf = (log) => {
  for (const src of [log.newValue, log.previousValue]) {
    const key = src && typeof src === 'object' && LABELS.find((k) => typeof src[k] === 'string' && src[k].trim());
    if (key) return src[key].trim().slice(0, 80);
  }
  return '';
};
const DECISIONS = /APPROV|REJECT|VERIFIED|DECLIN|DECIDED|DISMISSED/;
const VIEWS = {
  activity: {},
  changes: { $or: [{ action: /UPDATED|EDITED|CHANGED|DELETED|RESTORED|RESET|PROMOT|DEACTIVATED|SUSPENDED|REACTIVATED/ }, { 'changedFields.0': { $exists: true } }] },
  logins: { action: 'LOGIN' },
  approvals: { action: DECISIONS },
};
exports.getScreenAuditLogs = async (req, res) => {
  try {
    if (!Object.hasOwn(VIEWS, req.params.view)) bad('Unknown screen.');
    const { page, limit, skip } = pagination(req.query);
    const range = dateRange(req.query);
    const search = searchRegex(req.query);
    const filters = [VIEWS[req.params.view]];
    if (range) filters.push({ createdAt: range });
    if (search) {
      const people = await User.find({ name: search }).select('_id').limit(200).lean();
      const ids = people.map((p) => p._id);
      // Actions are stored as PROFILE_UPDATED; people type "profile updated".
      const action = searchRegex({ search: String(req.query.search).trim().replace(/\s+/g, '_') });
      filters.push({ $or: [{ action }, { performedBy: { $in: ids } }, { targetEmployee: { $in: ids } }, ...LABELS.map((k) => ({ [`newValue.${k}`]: search }))] });
    }
    const filter = { $and: filters };
    const logins = req.params.view === 'logins' ? ' userAgent' : '';
    const [rows, total] = await Promise.all([
      AuditLog.find(filter)
        .select(`action performedBy performedByRole targetEmployee targetModel changedFields createdAt newValue.decision ${LABELS.flatMap((k) => [`newValue.${k}`, `previousValue.${k}`]).join(' ')}${logins}`)
        .populate('performedBy targetEmployee', 'name role').sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);
    const logs = rows.map(({ newValue, previousValue, ...log }) => ({ ...log, about: log.targetEmployee?.name || labelOf({ newValue, previousValue }),
      ...(['APPROVED', 'REJECTED'].includes(newValue?.decision) && { decision: newValue.decision }) }));
    res.json({ logs, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    if (!err.status) console.error('[Audit screen]', err.message);
    res.status(err.status || 500).json({ message: err.status ? err.message : 'The list could not be loaded. Please try again.' });
  }
};
