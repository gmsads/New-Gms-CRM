const express = require('express');
const router = express.Router();
const designController = require('../controllers/design.controller');
const { protect, authorize } = require('../../guards/auth.guard');
const { designUpload, DESIGN_MAX_MB, DESIGN_EXTENSIONS } = require('../../core/middlewares/upload.middleware');

// Base route: /api/design
// Who manages design work (managers by role, or design leads) is worked out per request by loadDesignRole.
const role = designController.loadDesignRole;
const MANAGERS = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER'];
const VIEW_ROLES = [...MANAGERS, 'SALES_MANAGER', 'SR_SALES_MANAGER', 'DESIGNER'];

// -- Upload rules, so the screen can check a file before sending it
router.get('/upload-rules', protect, (req, res) => res.json({ success: true, data: { maxMB: DESIGN_MAX_MB, extensions: DESIGN_EXTENSIONS } }));

// -- Services
router.get('/services', protect, authorize(...VIEW_ROLES), designController.getServices);
router.patch('/services/:orderId/:itemIndex/status', protect, authorize(...MANAGERS, 'DESIGNER'), role, designController.updateServiceStatus);
router.post('/services/:orderId/:itemIndex/files', protect, authorize(...MANAGERS, 'DESIGNER'), role, designUpload('designAsset'), designController.uploadServiceFile);

// -- What I may do, one job, and moving work (manager checks happen in the controller)
router.get('/me', protect, authorize(...VIEW_ROLES), role, designController.getMyDesignRole);
router.get('/services/:orderId/:itemIndex', protect, authorize(...VIEW_ROLES), role, designController.getServiceDetail);
router.patch('/services/:orderId/:itemIndex/assign', protect, authorize(...VIEW_ROLES), role, designController.assignService);
router.patch('/services/:orderId/:itemIndex/estimate', protect, authorize(...VIEW_ROLES), role, designController.setEstimate);
router.post('/services/:orderId/:itemIndex/remarks', protect, authorize(...VIEW_ROLES), role, designController.addRemark);
router.get('/assignment-board', protect, authorize(...VIEW_ROLES), role, designController.getAssignmentBoard);
router.post('/assign', protect, authorize(...VIEW_ROLES), role, designController.assignMany);
router.post('/assign-waiting', protect, authorize(...VIEW_ROLES), role, designController.assignWaiting);
router.post('/transfer', protect, authorize('DESIGNER'), role, designController.transferWork);

// -- Team: availability, rules
router.get('/team', protect, authorize(...VIEW_ROLES), role, designController.getTeam);
router.put('/settings', protect, authorize(...VIEW_ROLES), role, designController.updateSettings);
router.post('/away', protect, authorize(...VIEW_ROLES), role, designController.setAway);
router.delete('/away/:userId/:date', protect, authorize(...VIEW_ROLES), role, designController.clearAway);

// -- Designer reports (a designer sees their own; leaders and design leads may pick ?designer=id)
router.get('/reports/stats', protect, authorize(...VIEW_ROLES), role, designController.getReportStats);
router.get('/reports/clients', protect, authorize(...VIEW_ROLES), role, designController.getClientBoard);
router.get('/reports/proofs', protect, authorize(...VIEW_ROLES), role, designController.getProofs);
router.get('/designers', protect, authorize(...VIEW_ROLES), role, designController.getDesigners);

// -- Assets
router.get('/assets', protect, authorize('ADMIN', 'DESIGNER', 'OPERATION_MANAGER'), designController.getAssets);
router.post('/assets', protect, authorize('ADMIN', 'DESIGNER'), designUpload('designAsset'), designController.createAsset);

module.exports = router;
