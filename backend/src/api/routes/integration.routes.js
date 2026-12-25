const express = require('express');
const router = express.Router();
const c = require('../controllers/integration.controller');
const { protect } = require('../../guards/auth.guard');
const { can } = require('../../guards/role.guard');

// Private links and keys are shown here, so every part is admin only (ADMIN, MD, CEO).
router.use(protect, can('admin:full'));

router.get('/', c.getIntegrations);
router.post('/toggle', c.toggleIntegration);
router.post('/connect', c.connectIntegration);
router.post('/disconnect', c.disconnectIntegration);
router.post('/check', c.checkNow);
router.get('/log/:provider', c.getLog);
router.post('/log/:id/retry', c.retryLog);
router.get('/catalogue', c.catalogue);
router.post('/custom', c.saveCustom);
router.delete('/custom/:id', c.deleteCustom);
router.post('/custom/:id/test', c.testCustom);
router.get('/custom/:id/last', c.lastCustom);
router.get('/sent/:provider', c.getSent);
router.post('/sent/:id/retry', c.retrySent);

module.exports = router;
