const Order = require('../../domains/orders/order.model');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const OrderApproval = require('../../domains/approvals/approval.model');
const auditWorkflow = require('./auditWorkflow.service');
const { ORDER_TRANSITIONS, validateOrderTransition } = require('../../workflows/order.workflow'); // We can reuse logic or copy it.
const eventBus = require('../../core/events/eventBus.service');
const domainEvents = require('../../core/events/domainEvents');

const mongoose = require('mongoose');
const safeBody = require('../../utils/safeBody');
const ORDER_SERVER_FIELDS = require('../../domains/orders/orderServerFields');
const { isDesignChoice, applyDesignChoice, mergeLineItems } = require('../../domains/orders/designChoice');
const { finishSnapshot } = require('../../utils/customerDetails');

class OrderWorkflowService {
  async confirmOrder(orderId, user, reqContext = {}) {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const { confirmOrder } = require('../../workflows/order.workflow');
      const oldOrder = await Order.findById(orderId).session(session).lean();
      
      const order = await confirmOrder(orderId, user, session);
      
      await auditWorkflow.trackUpdate('Order', orderId, user._id, oldOrder, order.toObject(), reqContext);
      
      const eventBusInternal = require('./eventBus');
      eventBusInternal.emit('ORDER_CONFIRMED', { order, user, reqContext });

      await session.commitTransaction();
      session.endSession();
      return order;
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      throw error;
    }
  }

  async updateOrderStatus(orderId, targetStatus, user, extraData = {}, reqContext = {}) {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const { updateOrderStatus } = require('../../workflows/order.workflow');
      const oldOrder = await Order.findById(orderId).session(session).lean();

      const order = await updateOrderStatus(orderId, targetStatus, user, extraData, session);

      await auditWorkflow.trackUpdate('Order', orderId, user._id, oldOrder, order.toObject(), reqContext);
      
      await session.commitTransaction();
      session.endSession();
      return order;
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      throw error;
    }
  }

  async updateOrder(orderId, data, user, reqContext = {}) {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const oldOrder = await Order.findById(orderId).session(session).lean();
      if (!oldOrder) throw new Error('Order not found.');

      const isPrivileged = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD'].includes(user.role);
      
      if (!isPrivileged) {
        const ageInMs = new Date() - new Date(oldOrder.createdAt);
        if (ageInMs > 24 * 60 * 60 * 1000) {
          throw new Error('Edit window expired. Only privileged roles can modify orders after 24 hours.');
        }
      }

      if (!['Draft', 'Pending_Approval'].includes(oldOrder.status)) {
        throw new Error('Only Draft or Pending orders can be edited.');
      }

      // Concurrency check inside transaction
      if (data.__v !== undefined && data.__v !== oldOrder.__v) {
        throw { name: 'VersionError' };
      }

      // Drop Mongo operators, system fields and server-owned order fields (payments, status, owner,
      // approvals). Dotted keys are checked by their root, so "paymentRecords.0.status" is dropped too.
      const sanitizedUpdate = safeBody(data, { deny: ORDER_SERVER_FIELDS });

      // The edit form sends a design choice, not a stored status (it used to make every edit fail).
      const designChoice = isDesignChoice(sanitizedUpdate.designStatus) ? sanitizedUpdate.designStatus : null;
      if (designChoice) delete sanitizedUpdate.designStatus;
      if (Array.isArray(sanitizedUpdate.lineItems)) {
        if (!sanitizedUpdate.lineItems.length) throw new Error('An order needs at least one product or service.');
        sanitizedUpdate.lineItems = mergeLineItems(oldOrder.lineItems, sanitizedUpdate.lineItems);
      }
      // Details the form does not show stay as they were.
      if (sanitizedUpdate.clientSnapshot && typeof sanitizedUpdate.clientSnapshot === 'object') {
        sanitizedUpdate.clientSnapshot = finishSnapshot({ ...oldOrder.clientSnapshot, ...sanitizedUpdate.clientSnapshot });
      }

      const order = await Order.findByIdAndUpdate(orderId, { $set: sanitizedUpdate }, { new: true, runValidators: true, session });
      applyDesignChoice(order, designChoice, {
        userId: user._id, rootFile: sanitizedUpdate.designFileUrl,
        keepIds: new Set((oldOrder.lineItems || []).map((l) => String(l._id))),
      });
      order.addTimelineEvent('Order Updated', `Updated by ${user.name}`, user);
      await order.save({ session });

      // An approval still waiting must show the new amount.
      if (order.grandTotal !== oldOrder.grandTotal) {
        const OrderApproval = require('../../domains/approvals/approval.model');
        const paid = order.paymentRecords.filter((p) => p.status !== 'Rejected').reduce((t, p) => t + p.amount, 0);
        await OrderApproval.updateMany({ order: order._id, status: 'Pending' }, { $set: {
          grandTotal: order.grandTotal,
          clientName: order.clientSnapshot?.name || 'Unknown',
          advancePct: order.grandTotal > 0 ? Number(((paid / order.grandTotal) * 100).toFixed(2)) : 0,
        } }, { session });
      }

      await auditWorkflow.trackUpdate('Order', orderId, user._id, oldOrder, order.toObject(), reqContext);
      
      await session.commitTransaction();
      session.endSession();

      // Check if delivery date or timeline was updated
      const oldDateStr = oldOrder.deliveryDate ? new Date(oldOrder.deliveryDate).toISOString() : null;
      const newDateStr = order.deliveryDate ? new Date(order.deliveryDate).toISOString() : null;
      if (
        (data.deliveryDate && oldDateStr !== newDateStr) ||
        (data.deliveryTimeline && oldOrder.deliveryTimeline !== order.deliveryTimeline)
      ) {
        eventBus.publish(domainEvents.DELIVERY_DATE_UPDATED, {
          ...order.toObject(),
          oldDeliveryDate: oldOrder.deliveryDate,
          newDeliveryDate: order.deliveryDate,
          oldTimeline: oldOrder.deliveryTimeline,
          newTimeline: order.deliveryTimeline
        }).catch(err => {
          console.error('[OrderWorkflowService] Error publishing DELIVERY_DATE_UPDATED event:', err.message);
        });
      }

      return order;
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      throw error;
    }
  }
  async deleteOrder(orderId, user, reqContext = {}) {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new Error('Order not found.');

      const isPrivileged = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD'].includes(user.role);
      
      if (!isPrivileged) {
        const ageInMs = new Date() - new Date(order.createdAt);
        if (ageInMs > 24 * 60 * 60 * 1000) {
          throw new Error('Delete window expired. Only privileged roles can delete orders after 24 hours.');
        }
      }

      // Existing workflow safety restriction for deletion: typically we shouldn't delete Completed orders
      // An import that could not read the sheet left orders with no client at all; Admin may clear those.
      const snap = order.clientSnapshot || {};
      const brokenImport = snap.name === 'Historical Client' && !snap.phone && !snap.company;
      if (['Completed', 'Delivered'].includes(order.status) && !(brokenImport && ['ADMIN', 'MD_CEO'].includes(user.role))) {
        throw new Error('Cannot delete an order that is already completed or delivered.');
      }

      const oldOrderObj = order.toObject();

      await order.softDelete(user._id);
      
      order.addTimelineEvent('Order Deleted', `Deleted by ${user.name}`, user);
      await order.save({ session });

      await auditWorkflow.trackUpdate('Order', orderId, user._id, oldOrderObj, order.toObject(), reqContext);
      
      await session.commitTransaction();
      session.endSession();

      return order;
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      throw error;
    }
  }
}

module.exports = new OrderWorkflowService();
