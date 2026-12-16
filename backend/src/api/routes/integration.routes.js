const express = require('express');
const router = express.Router();
const integrationController = require('../controllers/integration.controller');
const { protect } = require('../../guards/auth.guard');
const { can } = require('../../guards/role.guard');

router.use(protect);

// Read returns masked data only (no secrets).
router.get('/', integrationController.getIntegrations);

// Changing or testing integrations is admin-level only (ADMIN, MD_CEO).
const adminOnly = can('admin:full');
router.post('/toggle', adminOnly, integrationController.toggleIntegration);
router.post('/connect', adminOnly, integrationController.connectIntegration);
router.post('/disconnect', adminOnly, integrationController.disconnectIntegration);
router.post('/test', adminOnly, integrationController.testIntegration);

module.exports = router;
