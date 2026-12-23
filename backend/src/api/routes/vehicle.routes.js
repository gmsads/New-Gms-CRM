const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../guards/auth.guard');
const { APPROVER_ROLES, REQUESTER_ROLES } = require('../../domains/vendors/approval');
const c = require('../controllers/vendorApproval.controller');

// Vehicles added by the service team wait for approval, like vendors.
router.use(protect, authorize(...REQUESTER_ROLES, ...APPROVER_ROLES));
router.route('/').get(c.listVehicles).post(c.createVehicle);
router.route('/:id').put(c.updateVehicle).delete(c.removeVehicle);

module.exports = router;
