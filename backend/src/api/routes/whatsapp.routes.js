const express = require('express');
const router = express.Router();
const controller = require('../controllers/whatsapp.controller');
const { protect } = require('../../guards/auth.guard');
const { can } = require('../../guards/role.guard');

router.use(protect);

const adminOnly = can('admin:full');

// Delivery log + retry (admin)
router.get('/logs', adminOnly, controller.getLogs);
router.post('/logs/:notificationId/retry', adminOnly, controller.retryLog);
router.get('/templates', adminOnly, controller.getTemplates);

// The automatic messages: on/off, exact text, and a test to one number (admin)
router.get('/messages', adminOnly, controller.getMessages);
router.patch('/messages/:event', adminOnly, controller.setMessage);
router.post('/messages/:event/test', adminOnly, controller.testMessage);

// Bulk "mark opted in" (admin)
router.post('/opt-in', adminOnly, controller.bulkOptIn);

module.exports = router;
