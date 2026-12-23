const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../guards/auth.guard');
const { APPROVER_ROLES, REQUESTER_ROLES } = require('../../domains/vendors/approval');
const c = require('../controllers/vendorApproval.controller');

router.use(protect);
const team = authorize(...REQUESTER_ROLES, ...APPROVER_ROLES);
const approvers = authorize(...APPROVER_ROLES);

router.get('/count', approvers, c.count);
router.get('/queue', approvers, c.queue);
router.route('/vendors').get(team, c.listVendors).post(team, c.createVendor);
router.route('/vendors/:id').patch(team, c.updateVendor).delete(team, c.removeVendor);
router.post('/:kind/:id/:decision', approvers, c.decide);

module.exports = router;
