const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/analytics.controller');
const { protect, authorize } = require('../../guards/auth.guard');

router.get('/stats', protect, ctrl.getDashboardStats);
router.get('/dashboard-summary', protect, ctrl.getDashboardSummary);
router.get('/sidebar-badges', protect, ctrl.getSidebarBadges);
router.get('/team-performance', protect, ctrl.getTeamPerformance);
// Managers only; who counts as "team" is decided inside, never by the request.
router.get('/manager-board', protect, ctrl.getManagerBoard);
// Company-wide money and people: owners only (MD, CEO and MD_CEO count as ADMIN after protect).
router.get('/owner-daily', protect, authorize('ADMIN', 'COO'), ctrl.getOwnerDailyReport);

// Each salesperson's day. Who sees whom is decided inside (performanceScope).
router.get('/sales-daily', protect, ctrl.getSalesDailyReport);
router.get('/conversion', protect, ctrl.getConversionReport);
router.get('/hr', protect, authorize('ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR'), ctrl.getHrReport);

module.exports = router;
