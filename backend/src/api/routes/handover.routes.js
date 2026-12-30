const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../guards/auth.guard');
const { createAuditLog } = require('../../guards/audit.helper');
const handover = require('../../services/handover.service');
const leaveCover = require('../../services/leaveCover.service');

router.use(protect);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const send = (fn, action) => async (req, res) => {
  try {
    const data = await fn(req);
    if (action) await createAuditLog({ action, performedBy: req.user, targetEmployee: data.employee, newValue: { moved: data.moved ?? data.items ?? data.back }, req });
    res.json({ success: true, data });
  } catch (e) {
    if (e.name === 'CastError') return res.status(404).json({ success: false, message: 'Not found.' });
    if (!e.statusCode) console.error('[Handover]', e.message);
    return res.status(e.statusCode || 500).json({ success: false, message: e.statusCode ? e.message : 'Something went wrong. Please try again.' });
  }
};
const MANAGERS = (req, res, next) => (handover.runsHandover(req.user) ? next() : authorize(...handover.USERS)(req, res, next));

router.get('/mine', send((r) => handover.mine(r.user)));
router.get('/inbox', MANAGERS, send((r) => handover.inbox(r.user)));
router.get('/team', MANAGERS, send((r) => handover.team(r.user)));
router.get('/receivers', MANAGERS, send((r) => handover.receivers(r.user, String(r.query.lane || ''), String(r.query.owner || ''))));
router.post('/share', MANAGERS, send((r) => handover.share(r.body, r.user), 'WORK_SHARED'));
router.get('/leaves', MANAGERS, send((r) => leaveCover.list(r.user)));
router.post('/leaves/:id', MANAGERS, send((r) => leaveCover.plan(r.params.id, r.body, r.user), 'WORK_HANDED_OVER'));
router.get('/people/:id', MANAGERS, send((r) => handover.preview(r.params.id, r.user)));
router.get('/people/:id/record', MANAGERS, send((r) => handover.record(r.params.id, r.user)));
router.post('/people/:id/start', MANAGERS, send((r) => handover.start(r.params.id, r.body, r.user), 'WORK_HANDED_OVER'));
router.post('/people/:id/give-back', MANAGERS, send((r) => handover.giveBack(r.params.id, r.user), 'WORK_GIVEN_BACK'));

module.exports = router;
