const Order = require('../../domains/orders/order.model');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const OrderApproval = require('../../domains/approvals/approval.model');
const auditWorkflow = require('./auditWorkflow.service');
const { ORDER_TRANSITIONS, validateOrderTransition } = require('../../workflows/order.workflow'); // We can reuse logic or copy it.
const eventBus = require('../../core/events/eventBus.service');
const domainEvents = require('../../core/events/domainEvents');

const mongoose = require('mongoose');
const safeBody = require('../../utils/safeBody');
const { isHeld } = require('../orderAttention');
const ORDER_SERVER_FIELDS = require('../../domains/orders/orderServerFields');
const { isDesignChoice, applyDesignChoice, mergeLineItems } = require('../../domains/orders/designChoice');
const { finishSnapshot, cleanAddress, hasAddress, addressText, realGst } = require('../../utils/customerDetails');

const clientApproval = require('../clientApproval.service');
const { checkLowestCost } = require('../lowestCost.service');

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
      if (!isHeld(order)) eventBusInternal.emit('ORDER_CONFIRMED', { order, user, reqContext });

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
        await checkLowestCost(sanitizedUpdate.lineItems, sanitizedUpdate.orderType || oldOrder.orderType, { oldOrder, quotationId: oldOrder.quotation });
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
      // A different client, or a bigger order than the one approved, needs a fresh look.
      const recheck = await clientApproval.recheckAfterEdit(order, oldOrder, user);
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
      if (recheck) await clientApproval.tellApprovers(order, user);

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
  /**
   * Corrects who the order is for, after it is confirmed. Writes the client details only, so amounts,
   * products, payments and other departments' work cannot change. The phone is left out: tracking
   * links and client matching depend on it.
   */
  async updateClientDetails(orderId, data, user, reqContext = {}) {
    const old = await Order.findById(orderId).lean();
    if (!old || old.isDeleted) throw new Error('Order not found.');
    if (old.orderType === 'Historical') throw new Error('Imported old orders cannot be changed.');
    if (['Cancelled', 'Canceled'].includes(old.status)) throw new Error('This order is cancelled, so its details cannot be changed.');

    const was = old.clientSnapshot || {};
    const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');
    const next = { ...was };
    for (const k of ['name', 'company', 'email', 'alternateMobile', 'panNumber']) if (typeof data[k] === 'string') next[k] = str(data[k]);
    if (typeof data.gstNumber === 'string') next.gstin = realGst(data.gstNumber) || 'Unregistered';
    for (const k of ['billingAddress', 'shippingAddress']) if (hasAddress(data[k])) next[k] = cleanAddress(data[k]);

    if (!next.name) throw new Error('The contact person is required.');
    if (!hasAddress(next.billingAddress)) throw new Error('The billing address is required.');
    if (next.email && !/^\S+@\S+\.\S+$/.test(next.email)) throw new Error('Check the email address.');
    const gst = realGst(next.gstin);
    if (gst !== realGst(was.gstin) && gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gst)) throw new Error('Check the GST number (15 characters).');

    const billing = (s) => JSON.stringify([s.company || '', realGst(s.gstin), s.panNumber || '', hasAddress(s.billingAddress) ? addressText(s.billingAddress) : '']);
    if (billing(next) !== billing(was)) {
      const Invoice = require('../../domains/sales/invoices/invoice.model');
      const issued = await Invoice.findOne({ order: old._id, status: 'ISSUED' }).select('invoiceNumber').lean();
      if (issued) throw new Error(`Invoice ${issued.invoiceNumber} is already issued, so the company, GST, PAN and billing address cannot change. The delivery address and contact details can.`);
      next.address = ''; // rebuilt from the corrected address
      finishSnapshot(next);
    }

    let order = await Order.findByIdAndUpdate(orderId, {
      $set: { clientSnapshot: next },
      $push: { timeline: { event: 'Client details corrected', detail: `Corrected by ${user.name}`, by: user._id, byRole: user.role, at: new Date() } },
    }, { returnDocument: 'after', runValidators: true }).lean();
    // Another GST or second number can show that this is a client with old dues.
    if (next.alternateMobile !== was.alternateMobile || realGst(next.gstin) !== realGst(was.gstin)) {
      const doc = await Order.findById(orderId);
      const recheck = await clientApproval.recheckAfterEdit(doc, old, user);
      if (doc.isModified()) await doc.save();
      if (recheck) await clientApproval.tellApprovers(doc, user);
      order = doc.toObject();
    }
    await auditWorkflow.trackUpdate('Order', orderId, user._id, old, order, reqContext);
    return order;
  }

  /** Only the type changes. Prices, GST and payments stay as the order was made. */
  async changeOrderType(orderId, orderType, user, reqContext = {}) {
    const NAMES = { retail: 'Retail', agent: 'Agent', corporate: 'Corporate', renewal: 'Retail renewal', agentRenewal: 'Agent renewal', corporateRenewal: 'Corporate renewal' };
    if (typeof orderType !== 'string' || !Object.hasOwn(NAMES, orderType)) throw new Error('Pick the order type from the list.');
    const old = await Order.findById(orderId).lean();
    if (!old || old.isDeleted) throw new Error('Order not found.');
    if (old.orderType === 'Historical') throw new Error('Imported old orders cannot be changed.');
    if (['Cancelled', 'Canceled'].includes(old.status)) throw new Error('This order is cancelled, so its type cannot be changed.');
    if (old.orderType === orderType) return old;
    const order = await Order.findByIdAndUpdate(orderId, {
      $set: { orderType },
      $push: { timeline: { event: 'Order type changed', detail: `${NAMES[old.orderType] || old.orderType || 'Not set'} to ${NAMES[orderType]}, by ${user.name}`, by: user._id, byRole: user.role, at: new Date() } },
    }, { returnDocument: 'after' }).lean();
    await auditWorkflow.trackUpdate('Order', orderId, user._id, old, order, reqContext);
    return order;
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
