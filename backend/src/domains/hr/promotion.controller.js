const promotions = require('../../services/promotion.service');

const send = (status, fn) => async (req, res) => {
  try { res.status(status).json({ success: true, data: await fn(req) }); } catch (err) {
    if (!err.statusCode) console.error('[promotion]', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : 'Something went wrong. Please try again.' });
  }
};

// The older address. It follows the same rules, so HR's change still waits for approval.
exports.promoteEmployee = send(200, (req) => promotions.ask({
  employee: req.params.id, role: req.body.newRole, position: req.body.newPosition, department: req.body.newDepartment,
  reportsTo: req.body.newReportingManager, reports: req.body.reports, branch: req.body.branch, reason: req.body.reason,
}, req.user, req));
exports.getPromotionHistory = send(200, (req) => promotions.history(req.params.id));
exports.send = send;
