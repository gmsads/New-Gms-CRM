const safeBody = require('../../utils/safeBody');
const express = require('express');
const router = express.Router();
const Vehicle = require('../../domains/service/models/vehicle.model');
const { protect, authorize } = require('../../guards/auth.guard');

router.get('/', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const vehicles = await Vehicle.find().sort({ createdAt: -1 });
    res.json({ success: true, data: vehicles });
  } catch (error) {
    next(error);
  }
});

router.post('/', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const vehicle = await Vehicle.create({
      ...req.body,
      createdBy: req.user._id
    });
    res.status(201).json({ success: true, data: vehicle });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const vehicle = await Vehicle.findByIdAndUpdate(req.params.id, safeBody(req.body), { new: true, runValidators: true });
    res.json({ success: true, data: vehicle });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const Order = require('../../domains/orders/order.model');
    const busy = await Order.exists({ 'lineItems.serviceWorkflow.vehicleId': req.params.id, 'lineItems.serviceWorkflow.status': { $nin: ['Pending Service', 'Service Completed'] } });
    if (busy) return res.status(400).json({ success: false, message: 'This vehicle is booked on an open job. Change that job first.' });
    const vehicle = await Vehicle.findByIdAndDelete(req.params.id);
    if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    res.json({ success: true, data: vehicle });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
