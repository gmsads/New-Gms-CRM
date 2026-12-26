const express = require('express');
const router = express.Router();
const Order = require('../../domains/orders/order.model');
const { protect } = require('../../guards/auth.guard');
const { authorize } = require('../../guards/role.guard');
const c = require('../controllers/service.controller');
const { serviceOpen } = require('../../services/jobFlow.service');
const { designUpload } = require('../../core/middlewares/upload.middleware');

// ── Service jobs (one order line item each) ───────────────────────────────────
// Managers run service; fitters (SERVICE_EXEC) see and work only their own jobs.
const managers = authorize(...c.MANAGER_ROLES);
const anyService = authorize(...c.MANAGER_ROLES, 'SERVICE_EXEC');
const body = (req, res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); };
router.get('/jobs', protect, anyService, c.getJobs);
router.get('/resources', protect, anyService, c.getResources);
router.get('/reports', protect, managers, c.getReports);
router.get('/activity', protect, managers, c.getActivity);
router.get('/jobs/:orderId/:itemIndex', protect, anyService, c.getJob);
router.post('/jobs/:orderId/:itemIndex/transfer', protect, managers, body, c.transfer);
router.post('/jobs/:orderId/:itemIndex/schedule', protect, anyService, body, c.schedule);
router.post('/jobs/:orderId/:itemIndex/start', protect, anyService, body, c.start);
router.post('/jobs/:orderId/:itemIndex/photos', protect, anyService, designUpload('photo'), body, c.addPhoto);
router.post('/jobs/:orderId/:itemIndex/signoff', protect, anyService, body, c.askSignoff);
router.post('/jobs/:orderId/:itemIndex/complete', protect, managers, body, c.complete);
router.post('/jobs/:orderId/:itemIndex/delay', protect, anyService, body, c.delay);
router.delete('/jobs/:orderId/:itemIndex/delay', protect, anyService, body, c.delay);

// ── Older endpoints, kept for the site visits, proofs and confirmations pages ──
// They follow the same rules: no work on a locked job, and executives only on their own.
const refuse = (req, item) => {
  if (!serviceOpen(item)) return 'This job is still in design or printing. It opens when printing is finished and checked.';
  if (req.user.role === 'SERVICE_EXEC' && String(item.serviceWorkflow?.serviceExecutiveId || '') !== String(req.user._id)) return 'This job is with someone else.';
  return null;
};

// GET /api/service/queue (Ready for Service or Pending Service)
router.get('/queue', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const orders = await Order.find({
      orderType: { $ne: 'Historical' },
      'lineItems': { 
        $elemMatch: { 
          $or: [
            { 'serviceWorkflow.status': 'Pending Service' },
            { 'productionWorkflow.status': { $in: ['Ready For Service', 'Production Completed', 'Completed'] }, 'serviceWorkflow.status': { $ne: 'Service Completed' } }
          ]
        } 
      }
    }).populate('salesExec', 'name')
      .populate('client', 'company name')
      .sort({ deliveryDate: 1 }); // Priority sorted

    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
});

// GET /api/service/active (Scheduled, In Progress, etc)
router.get('/active', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const activeStatuses = ['Scheduled', 'Labour Assigned', 'Vendor Assigned', 'In Transit', 'Installation Started', 'Installation In Progress', 'Installation Completed', 'Client Confirmation Pending'];
    const orders = await Order.find({
      orderType: { $ne: 'Historical' },
      'lineItems.serviceWorkflow.status': { $in: activeStatuses }
    }).populate('salesExec', 'name')
      .populate('lineItems.serviceWorkflow.serviceExecutiveId', 'name')
      .populate('lineItems.serviceWorkflow.vendorId', 'companyName')
      .populate('lineItems.serviceWorkflow.labourIds', 'name')
      .populate('lineItems.serviceWorkflow.vehicleId', 'vehicleNumber')
      .sort({ deliveryDate: 1 });

    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
});

// GET /api/service/completed
router.get('/completed', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const orders = await Order.find({
      'lineItems.serviceWorkflow.status': 'Service Completed'
    }).populate('salesExec', 'name')
      .populate('lineItems.serviceWorkflow.serviceExecutiveId', 'name')
      .sort({ updatedAt: -1 });

    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
});

// GET /api/service/my-tasks (For Service Exec)
router.get('/my-tasks', protect, authorize('SERVICE_EXEC'), async (req, res, next) => {
  try {
    const orders = await Order.find({
      orderType: { $ne: 'Historical' },
      'lineItems.serviceWorkflow.serviceExecutiveId': req.user._id,
      'lineItems.serviceWorkflow.status': { $ne: 'Service Completed' }
    }).populate('salesExec', 'name')
      .sort({ deliveryDate: 1 });

    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
});

// POST /api/service/jobs/:orderId/:itemIndex/assign (older; the schedule action replaces it)
router.post('/jobs/:orderId/:itemIndex/assign', protect, authorize('SERVICE_MANAGER', 'ADMIN', 'MD_CEO'), async (req, res, next) => {
  try {
    const { serviceExecutiveId, vendorId, labourIds, vehicleId, scheduleDate } = req.body || {};
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    const item = order.lineItems[Number(req.params.itemIndex)];
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });

    if (refuse(req, item)) return res.status(400).json({ success: false, message: refuse(req, item) });
    if (!item.serviceWorkflow) item.serviceWorkflow = {};

    if (serviceExecutiveId) item.serviceWorkflow.serviceExecutiveId = serviceExecutiveId;
    const vendorWas = { vendorId: item.serviceWorkflow.vendorId, date: item.serviceWorkflow.scheduleDate };
    if (vendorId) item.serviceWorkflow.vendorId = vendorId;
    if (labourIds) item.serviceWorkflow.labourIds = labourIds;
    if (vehicleId) item.serviceWorkflow.vehicleId = vehicleId;
    if (scheduleDate) item.serviceWorkflow.scheduleDate = scheduleDate;

    // Update status based on assignment
    if (scheduleDate && item.serviceWorkflow.status === 'Pending Service') {
      item.serviceWorkflow.status = 'Scheduled';
    }
    if (labourIds && labourIds.length > 0) item.serviceWorkflow.status = 'Labour Assigned';
    if (vendorId) item.serviceWorkflow.status = 'Vendor Assigned';

    item.serviceWorkflow.auditLogs.push({
      action: 'Assigned Resources',
      updatedBy: req.user._id,
      role: req.user.role,
      remarks: 'Assigned execution resources'
    });

    await order.save();
    require('../../services/clientMessages.service').vendorAssigned({ id: item._id, vendorId: item.serviceWorkflow.vendorId, work: `${item.description} (${order.orderNumber})`, date: item.serviceWorkflow.scheduleDate, place: item.serviceWorkflow.siteAddress || order.clientSnapshot?.address }, vendorWas);
    res.json({ success: true, data: order });
  } catch (error) {
    next(error);
  }
});

// PUT /api/service/status/:orderId/item/:itemId
router.put('/status/:orderId/item/:itemId', protect, authorize('SERVICE_EXEC', 'SERVICE_MANAGER', 'ADMIN'), async (req, res, next) => {
  try {
    const { status, installedQuantity, remarks } = req.body;
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (order.orderType === 'Historical') {
      return res.status(400).json({ success: false, message: 'Historical orders are completed old data and disabled for workflow modification' });
    }

    const item = order.lineItems.id(req.params.itemId);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });

    if (refuse(req, item)) return res.status(400).json({ success: false, message: refuse(req, item) });
    const previousStatus = item.serviceWorkflow.status;
    
    // Service Manager Approval Logic
    if (status === 'Service Completed' && req.user.role !== 'SERVICE_MANAGER' && req.user.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Only Service Manager can approve completion' });
    }

    if (status === 'Service Completed') {
      // Validate photos & confirmation
      const hasBefore = item.serviceWorkflow.proofs.some(p => p.type === 'BEFORE');
      const hasDuring = item.serviceWorkflow.proofs.some(p => p.type === 'DURING');
      const hasAfter = item.serviceWorkflow.proofs.some(p => p.type === 'AFTER');
      const hasSignature = item.serviceWorkflow.proofs.some(p => p.type === 'SIGNATURE');
      
      if (!hasBefore || !hasDuring || !hasAfter || !hasSignature) {
        return res.status(400).json({ success: false, message: 'All proofs (Before, During, After, Signature) are required for completion' });
      }
      item.serviceWorkflow.completedAt = new Date();
    }

    item.serviceWorkflow.status = status;
    
    if (installedQuantity !== undefined) {
      item.installedQuantity = installedQuantity;
      item.remainingQuantity = item.quantity - installedQuantity;
    }

    item.serviceWorkflow.auditLogs.push({
      action: 'Status Update',
      previousStatus,
      newStatus: status,
      updatedBy: req.user._id,
      role: req.user.role,
      remarks: remarks || `Status changed to ${status}`
    });

    await order.save();
    res.json({ success: true, data: order });
  } catch (error) {
    next(error);
  }
});

// POST /api/service/proof/:orderId/item/:itemId
router.post('/proof/:orderId/item/:itemId', protect, authorize('SERVICE_EXEC', 'SERVICE_MANAGER', 'ADMIN'), async (req, res, next) => {
  try {
    const { type, url } = req.body;
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    const item = order.lineItems.id(req.params.itemId);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });

    if (refuse(req, item)) return res.status(400).json({ success: false, message: refuse(req, item) });
    item.serviceWorkflow.proofs.push({
      type,
      url,
      uploadedBy: req.user._id
    });

    item.serviceWorkflow.auditLogs.push({
      action: 'Proof Upload',
      updatedBy: req.user._id,
      role: req.user.role,
      remarks: `Uploaded ${type} proof`
    });

    await order.save();
    res.json({ success: true, data: order });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
