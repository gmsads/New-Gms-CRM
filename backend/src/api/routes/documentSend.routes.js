const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/documentSend.controller');
const { protect } = require('../../guards/auth.guard');

// Who may send which document is checked in the controller (role + own records for sales).
router.use(protect);
router.get('/:type/:id/send-info', ctrl.sendInfo);
router.post('/:type/:id/send', ctrl.send);

module.exports = router;
