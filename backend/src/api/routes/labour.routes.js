const safeBody = require('../../utils/safeBody');
const express = require('express');
const router = express.Router();
const Labour = require('../../domains/service/models/labour.model');
const { protect, authorize } = require('../../guards/auth.guard');

router.get('/', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const labour = await Labour.find().sort({ createdAt: -1 });
    res.json({ success: true, data: labour });
  } catch (error) {
    next(error);
  }
});

router.post('/', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const labour = await Labour.create({
      ...req.body,
      createdBy: req.user._id
    });
    res.status(201).json({ success: true, data: labour });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const labour = await Labour.findByIdAndUpdate(req.params.id, safeBody(req.body), { new: true, runValidators: true });
    res.json({ success: true, data: labour });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const Order = require('../../domains/orders/order.model');
    const busy = await Order.exists({ 'lineItems.serviceWorkflow.labourIds': req.params.id, 'lineItems.serviceWorkflow.status': { $nin: ['Pending Service', 'Service Completed'] } });
    if (busy) return res.status(400).json({ success: false, message: 'This person is booked on an open job. Change that job first.' });
    const labour = await Labour.findByIdAndDelete(req.params.id);
    if (!labour) return res.status(404).json({ success: false, message: 'Not found.' });
    res.json({ success: true, data: labour });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
