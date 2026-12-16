const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/analytics.controller');
const { protect } = require('../../guards/auth.guard');

router.get('/stats', protect, ctrl.getDashboardStats);
router.get('/dashboard-summary', protect, ctrl.getDashboardSummary);
router.get('/sidebar-badges', protect, ctrl.getSidebarBadges);
router.get('/team-performance', protect, ctrl.getTeamPerformance);

module.exports = router;
