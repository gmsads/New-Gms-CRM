const appointmentWorkflow = require('../../services/workflows/appointmentWorkflow.service');
const logger = require('../../utils/logger');

const getReqContext = (req) => ({
  ipAddress: req.ip,
  userAgent: req.headers['user-agent'],
  device: req.headers['user-agent']
});

// The workflow throws plain Errors; map their messages to HTTP status codes so that
// user mistakes (past date, missing remark) come back as 4xx instead of 500.
const statusFor = (err) => {
  if (err.statusCode) return err.statusCode;
  const msg = err.message || '';
  if (/not found/i.test(msg)) return 404;
  if (/access denied/i.test(msg)) return 403;
  if (err.name === 'ValidationError' || err.name === 'CastError') return 400;
  if (/cannot be in the past|is required|mandatory|invalid transition/i.test(msg)) return 400;
  return 500;
};

const fail = (res, err, where) => {
  const status = statusFor(err);
  if (status >= 500) logger.error(`[appointments:${where}] ${err.stack || err.message}`);
  res.status(status).json({ success: false, message: err.message });
};

// ── POST /api/appointments ───────────────────────────────────────────────────
exports.create = async (req, res) => {
  try {
    const { handledBy, firstOwner, handedAt, ...body } = req.body || {}; // set by a work handover only
    const appointment = await appointmentWorkflow.createAppointment(body, req.user, getReqContext(req));
    res.status(201).json({ success: true, data: appointment });
  } catch (err) {
    if (err.code === 'DUPLICATE_APPOINTMENT') {
      return res.status(409).json({ success: false, message: err.message, existingAppointment: err.existingAppointment });
    }
    fail(res, err, 'create');
  }
};

// ── GET /api/appointments ────────────────────────────────────────────────────
exports.list = async (req, res) => {
  try {
    const appointments = await appointmentWorkflow.listAppointments(req.user, req.query);
    res.json({ success: true, data: appointments });
  } catch (err) {
    fail(res, err, 'list');
  }
};

// ── PATCH /api/appointments/:id/assign ────────────────────────────────────────
exports.assign = async (req, res) => {
  try {
    const { assignedTo } = req.body;
    const appointment = await appointmentWorkflow.assignAppointment(req.params.id, assignedTo, req.user._id, getReqContext(req));
    res.json({ success: true, data: appointment });
  } catch (err) {
    fail(res, err, 'assign');
  }
};

// ── PATCH /api/appointments/:id/reschedule ────────────────────────────────────
exports.reschedule = async (req, res) => {
  try {
    const appointment = await appointmentWorkflow.rescheduleAppointment(req.params.id, req.body, req.user._id, getReqContext(req));
    res.json({ success: true, data: appointment });
  } catch (err) {
    fail(res, err, 'reschedule');
  }
};

// ── PATCH /api/appointments/:id/status ────────────────────────────────────────
exports.updateStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const appointment = await appointmentWorkflow.updateStatus(req.params.id, status, req.user, req.body, getReqContext(req));
    res.json({ success: true, data: appointment });
  } catch (err) {
    fail(res, err, 'status');
  }
};

// ── POST /api/appointments/:id/remarks ────────────────────────────────────────
exports.addRemark = async (req, res) => {
  try {
    const remark = await appointmentWorkflow.addRemark(req.params.id, req.body, req.user, getReqContext(req));
    res.json({ success: true, data: remark });
  } catch (err) {
    fail(res, err, 'remark');
  }
};

// ── GET /api/appointments/:id/timeline ────────────────────────────────────────
exports.getTimeline = async (req, res) => {
  try {
    const timeline = await appointmentWorkflow.getTimeline(req.params.id);
    res.json({ success: true, data: timeline });
  } catch (err) {
    fail(res, err, 'timeline');
  }
};

// ── GET /api/appointments/stats ───────────────────────────────────────────────
exports.getStats = async (req, res) => {
  try {
    const stats = await appointmentWorkflow.getStats(req.user, { scope: req.query.scope });
    res.json({ success: true, ...stats });
  } catch (err) {
    fail(res, err, 'stats');
  }
};

// ── GET /api/appointments/workload ─────────────────────────────────────────────
exports.getWorkload = async (req, res) => {
  try {
    const workload = await appointmentWorkflow.getWorkload(req.user);
    res.json({ success: true, data: workload });
  } catch (err) {
    fail(res, err, 'workload');
  }
};

// ── POST /api/appointments/:id/link-order ───────────────────────────────────────
// (This was exported twice; the second definition, kept here, is the one Express used.)
exports.linkOrder = async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'orderId is required' });
    }
    const appointment = await appointmentWorkflow.linkOrder(req.params.id, orderId, req.user);
    res.json({ success: true, message: 'Order linked successfully', appointment });
  } catch (err) {
    fail(res, err, 'link-order');
  }
};
