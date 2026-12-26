const express = require('express');
const router = express.Router();
const c = require('../controllers/production.controller');
const { protect, authorize } = require('../../guards/auth.guard');
const { designUpload } = require('../../core/middlewares/upload.middleware');

router.use(protect);
router.use((req, res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); }); // DELETE and empty POSTs come without a body

// Managers run production; printers (PRODUCTION_EXEC) work their own jobs.
// Each action checks again who may do it (for example, only managers pass quality check).
const MANAGER_ROLES = c.MANAGER_ROLES;
const ALL_PROD_ROLES = [...MANAGER_ROLES, 'PRODUCTION_EXEC'];
const any = authorize(...ALL_PROD_ROLES);
const managers = authorize(...MANAGER_ROLES);

router.get('/jobs', any, c.getProductionJobs);
router.get('/team', any, c.getTeam);
router.get('/reports', managers, c.getReports);
router.get('/activity', managers, c.getActivity);
router.get('/jobs/:orderId/:itemIndex', any, c.getJob);

router.post('/jobs/:orderId/:itemIndex/assign', managers, c.assignJob);
router.post('/jobs/:orderId/:itemIndex/start', any, c.startJob);
router.post('/jobs/:orderId/:itemIndex/photos', any, designUpload('photo'), c.uploadProof);
router.post('/jobs/:orderId/:itemIndex/proofs', any, designUpload('photo'), c.uploadProof); // older screens
router.post('/jobs/:orderId/:itemIndex/send-qc', any, c.sendToQc);
router.post('/jobs/:orderId/:itemIndex/qc', managers, c.performQC);
router.post('/jobs/:orderId/:itemIndex/handover', managers, c.handover);
router.post('/jobs/:orderId/:itemIndex/delay', any, c.reportDelay);
router.delete('/jobs/:orderId/:itemIndex/delay', any, c.reportDelay);
router.patch('/jobs/:orderId/:itemIndex/status', any, c.updateStatus); // older screens

module.exports = router;
