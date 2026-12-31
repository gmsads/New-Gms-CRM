const express = require('express');
const router  = express.Router();

const { protect, authorize }        = require('../../guards/auth.guard');
const { can }                       = require('../../guards/role.guard');
const { enforceAdvanceThreshold }   = require('../../guards/payment.guard');
const {
  requireVerifiedPayment,
  requireDesignApproval,
  requireDeliveryProof,
  requireClientReview,
} = require('../../guards/delivery.guard');
const { validateOrderStatusMiddleware } = require('../../workflows/order.workflow');
const ctrl = require('../controllers/order.controller');
// Sales people reach only their own (or their team's) orders.
const { ownSalesOrder } = require('../../guards/ownRecord.guard');

router.use(protect);

router.get('/',        can('orders:read'),   ctrl.list);
router.get('/search',  can('orders:read'),   ctrl.searchClient);
router.get('/returning', can('orders:read'), ctrl.returningClient);
router.get('/client-check', can('orders:create'), ctrl.clientCheck);
router.get('/stats',   can('orders:read'),   ctrl.stats);
router.get('/:id',     can('orders:read'),   ownSalesOrder, ctrl.getOne);

const idempotency = require('../middlewares/idempotency');

// Bulk import makes orders that arrive already verified, paid and completed, so only Admin
// (MD, CEO and MD_CEO count as ADMIN after protect) and Accounts may use it. Owner's decision, H5.
router.post('/bulk', authorize('ADMIN', 'ACCOUNTS'), ctrl.bulkImport);
router.post('/', idempotency, can('orders:create'), ctrl.create);

router.post('/:id/confirm',
  idempotency,
  can('orders:create'),
  ownSalesOrder,
  ctrl.confirm
);

router.post('/:id/approve-advance',
  can('orders:approve_low_advance'),
  ctrl.approveAdvance
);

router.patch('/:id/status',
  can('orders:update'),
  ownSalesOrder,
  validateOrderStatusMiddleware,
  requireVerifiedPayment,
  requireDesignApproval,
  requireDeliveryProof,
  requireClientReview,
  ctrl.updateStatus
);

const { selfOrManager } = require('../../guards/role.guard');
const Order = require('../../domains/orders/order.model');
const { isOrderOf } = require('../../domains/orders/orderOwner');
const { getAccessibleUserIds } = require('../../utils/team.helper');

// Middleware to load order and verify ownership/team access
const loadAndVerifyOrderAccess = async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    
    const accessibleIds = await getAccessibleUserIds(req.user);
    if (accessibleIds !== null) {
      // accessibleIds is an array of allowed user IDs for this user
      if (!isOrderOf(accessibleIds, order)) {
        return res.status(403).json({ message: 'Access denied. You do not have permission to modify this order.' });
      }
    }
    
    req.resource = order;
    next();
  } catch (err) {
    next(err);
  }
};

router.patch('/:id/line-items/:itemIndex', can('orders:update'), ownSalesOrder, ctrl.updateLineItem);
router.delete('/:id/line-items/:itemIndex', can('orders:update'), ownSalesOrder, ctrl.deleteLineItem);
router.patch('/:id', can('orders:update'), loadAndVerifyOrderAccess, ctrl.update);
// A wrong or missing address on an order that is already confirmed. Amounts, products and payments stay locked.
router.patch('/:id/client-details',
  authorize('SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS', 'ADMIN'),
  ownSalesOrder, ctrl.updateClientDetails);
// Retail, corporate or agent: management corrects it at any stage. CEO and MD count as ADMIN after protect.
router.patch('/:id/order-type', authorize('ADMIN', 'BRANCH_HEAD'), ownSalesOrder, ctrl.changeOrderType);
router.delete('/:id', can('orders:delete'), loadAndVerifyOrderAccess, ctrl.deleteOrder);
router.post('/:id/payments', can('orders:update'), ownSalesOrder, ctrl.addPayment);

// The client will not pay the rest: Admin, Accounts or the branch head closes the balance, each up to a limit.
// Above the limit it becomes a request for CEO, MD or Admin (see clientApproval.routes).
const settlement = require('../controllers/settlement.controller');
router.post('/:id/settle', authorize('ADMIN', 'ACCOUNTS', 'BRANCH_HEAD'), settlement.settle);
router.post('/:id/settle/:rowId/undo', authorize('ADMIN', 'ACCOUNTS'), settlement.undo);

const links = require('../controllers/paymentLink.controller');
const MONEY = authorize('SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS', 'ADMIN');
router.get('/:id/payment-links', MONEY, ownSalesOrder, links.list);
router.post('/:id/payment-links', MONEY, ownSalesOrder, links.create);
router.post('/:id/payment-links/:linkId/check', MONEY, ownSalesOrder, links.check);
router.post('/:id/payment-links/:linkId/cancel', MONEY, ownSalesOrder, links.cancel);
router.post('/:id/verify', can('orders:update'), ownSalesOrder, ctrl.verifyOrder);

module.exports = router;
