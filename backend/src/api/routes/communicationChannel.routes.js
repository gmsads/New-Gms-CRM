const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/communicationChannel.controller');
const { protect } = require('../../guards/auth.guard');
const { can } = require('../../guards/role.guard');

// Communication Center setup: admin-level only (ADMIN, MD_CEO).
router.use(protect, can('admin:full'));

router.get('/channels', ctrl.listChannels);
router.post('/:channel/save', ctrl.saveChannel);
router.post('/:channel/active', ctrl.setActive);
router.post('/:channel/test', ctrl.testChannel);
router.post('/:channel/check', ctrl.checkChannel);
router.post('/:channel/disconnect', ctrl.disconnectChannel);

module.exports = router;
