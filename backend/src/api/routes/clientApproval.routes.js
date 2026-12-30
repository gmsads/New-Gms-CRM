const express = require('express');
const router = express.Router();
const svc = require('../../services/clientApproval.service');
const settlement = require('../controllers/settlement.controller');
const { protect, authorize } = require('../../guards/auth.guard');

const send = (fn) => async (req, res) => {
  try { res.json({ success: true, data: await fn(req) }); } catch (err) {
    const changed = ['VersionError', 'DocumentNotFoundError'].includes(err.name);
    const status = changed ? 409 : err.statusCode || err.status || 500;
    if (status === 500) console.error('[Client approval]', err);
    res.status(status).json({ success: false, message: changed ? 'This order was just decided or changed. Refresh and look again.' : status === 500 ? 'Something went wrong. Please try again.' : err.message });
  }
};
const deciders = authorize(...svc.DECIDERS);
// Sales people follow their own (or their team's) orders here; they decide nothing.
const viewers = authorize(...svc.DECIDERS, 'SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER');

router.use(protect);
router.get('/', viewers, send((q) => svc.list(q.user)));
router.get('/count', viewers, send((q) => svc.count(q.user)));
router.get('/unpaid', authorize('BRANCH_HEAD'), send((q) => svc.unpaid(q.user, q.query.search)));
router.post('/orders/:id/approve', deciders, send((q) => svc.decideHold(q.params.id, 'approve', q.body, q.user, q)));
router.post('/orders/:id/reject', deciders, send((q) => svc.decideHold(q.params.id, 'reject', q.body, q.user, q)));
router.post('/settle/:id/:requestId/approve', authorize('ADMIN', 'MD_CEO'), settlement.approveRequest);
router.post('/settle/:id/:requestId/reject', authorize('ADMIN', 'MD_CEO'), settlement.rejectRequest);
router.post('/settle/:id/:requestId/cancel', authorize('ACCOUNTS', 'BRANCH_HEAD'), settlement.cancelRequest);

module.exports = router;
