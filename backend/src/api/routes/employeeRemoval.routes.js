const express = require('express');
const router = express.Router();
const removal = require('../../services/employeeRemoval.service');
const { protect, authorize, adminOnly, hrOnly } = require('../../guards/auth.guard');

const send = (fn) => async (req, res) => {
  try { res.json({ success: true, data: await fn(req) }); } catch (err) {
    if (!err.statusCode) console.error('[delete employee]', err);
    res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : 'Something went wrong. Please try again.' });
  }
};
const deciders = authorize('ADMIN', 'MD_CEO', 'BRANCH_HEAD');

router.use(protect);
router.get('/', authorize('ADMIN', 'MD_CEO', 'BRANCH_HEAD', 'HR'), send((q) => removal.list(q.user)));
router.get('/count', deciders, send((q) => removal.count(q.user)));
router.post('/', hrOnly, send((q) => removal.ask(q.body, q.user, q)));
router.post('/restore/:employee', adminOnly, send((q) => removal.restore(q.params.employee, q.user, q)));
router.post('/:id/cancel', authorize('HR'), send((q) => removal.cancel(q.params.id, q.user, q)));
router.post('/:id/approve', deciders, send((q) => removal.decide(q.params.id, 'approve', q.body, q.user, q)));
router.post('/:id/reject', deciders, send((q) => removal.decide(q.params.id, 'reject', q.body, q.user, q)));

module.exports = router;
