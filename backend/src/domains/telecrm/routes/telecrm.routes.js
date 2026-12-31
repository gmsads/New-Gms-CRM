const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/lead.controller');
const calls = require('../controllers/calls.controller');
const { protect } = require('../../../guards/auth.guard');

// Mount JWT protect guard on all remaining telecrm routes
router.use(protect);

// Leads Pool & My Leads work area
router.get('/leads', ctrl.getLeads);
router.post('/leads', ctrl.createManualLead);
router.post('/leads/import-my-leads', ctrl.importMyLeads);
router.post('/leads/distribute', ctrl.distributePoolLeads);
router.post('/leads/:id/convert', ctrl.convertLead);
router.get('/leads/:id/activity', ctrl.getLeadActivity);
router.post('/leads/:id/remark', ctrl.addRemark);
router.post('/leads/:id/ai-call', ctrl.aiCall);
router.get('/connected', ctrl.connected);
router.post('/leads/:id/followup', ctrl.addFollowup);

// Admin Dashboard stats
router.get('/dashboard', ctrl.getDashboardStats);

// Bulk Import & Distribution
router.post('/import/preview', ctrl.previewImport);
router.post('/import/commit', ctrl.commitImport);

// Campaigns
router.get('/campaigns', ctrl.listCampaigns);
router.post('/campaigns', ctrl.createCampaign);
router.post('/campaigns/:id/rules', ctrl.saveCampaignRules);

// On-Demand Batching
router.post('/on-demand', ctrl.assignOnDemand);

// Telephony & Disposition
router.post('/calls/initiate', ctrl.initiateCall);
router.post('/calls/popup', ctrl.saveCallDisposition);
// Company-number calls (Exotel). Its messages arrive at /api/webhooks/apps/exotel.
router.get('/calls/ready', calls.ready);
router.get('/calls/lookup', calls.lookup);
router.post('/calls/start', calls.start);
router.get('/calls/history', calls.list);
router.get('/calls/report', calls.report);
router.get('/calls/:id', calls.one);
router.post('/calls/:id/note', calls.note);
router.post('/calls/:id/about', calls.about);
router.get('/calls/:id/after', calls.after);
router.post('/calls/:id/lead', calls.lead);
router.post('/calls/:id/done', calls.dismiss);
router.get('/calls/:id/recording', calls.recording);

// Analytics
router.get('/reports/:type', (req, res, next) => {
  const allowedRoles = ['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
  const hasRole = req.user && allowedRoles.includes(req.user.role);
  const hasPerm = req.user && req.user.permissions?.some(p => p.key === 'TELESALES_LEADS' || p.key === 'REPORTS_ACCESS');
  if (hasRole || hasPerm) return next();
  return res.status(403).json({ message: 'Access denied to telecrm reports.' });
}, ctrl.getReports);

// Additive Enterprise Routes
router.get('/live-status/me', ctrl.getMyWorkingStatus);
router.get('/live-status', ctrl.getLiveWallboard);
router.post('/live-status', ctrl.updateWorkingStatus);
router.get('/config', ctrl.getEnterpriseConfig);
router.put('/config', ctrl.saveEnterpriseConfig);
router.post('/qa/:callId', ctrl.submitQaScore);
router.get('/qa', ctrl.listQaReviews);
router.get('/eod-report', ctrl.getEodAnalytics);
router.get('/audit', ctrl.getAuditTrail);
router.get('/fraud-alerts', ctrl.listFraudAlerts);
router.get('/ceo-funnel', ctrl.getCeoFunnel);
router.get('/scorecard', ctrl.getExecutiveScorecard);
router.get('/my-reports', ctrl.getMyReports);
router.post('/bulk-actions', ctrl.runBulkActions);

module.exports = router;
