const escapeRegex = require('../../utils/escapeRegex');
const Invoice = require('../../domains/sales/invoices/invoice.model');
const invoiceService = require('../../domains/sales/invoices/invoice.service');
const Order = require('../../domains/orders/order.model');
const mongoose = require('mongoose');
const { getManagedUserIds } = require('../../utils/team.helper');

// Keep financial documents within a sales employee's own/managed customer orders.
// Admin, CEO/MD (mapped to admin), COO and Accounts retain unrestricted finance access.
const invoiceOrderScope = async user => {
  const ids = await getManagedUserIds(user);
  return ids === null ? {} : { salesExec: { $in: ids } };
};
async function allowedOrder(user, id) {
  return Boolean(await Order.exists({ _id: id, ...await invoiceOrderScope(user) }));
}

// POST /api/invoices
exports.generateInvoice = async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'orderId is required' });
    }

    if (!mongoose.isValidObjectId(orderId)) return res.status(400).json({ success: false, message: 'Invalid orderId' });
    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (!await allowedOrder(req.user, order._id)) return res.status(403).json({ success: false, message: 'Order is outside your permitted scope.' });
    const invoice = await invoiceService.issueInvoice(order, req.user);
    res.status(201).json({ success: true, data: invoice });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/invoices
exports.listInvoices = async (req, res) => {
  try {
    const { 
      page = 1, limit = 20, search, invoiceType, gstType, 
      financialYear, status, orderNumber 
    } = req.query;

    const filter = {};
    if (invoiceType && invoiceType !== 'All') filter.invoiceType = invoiceType;
    if (gstType && gstType !== 'All') filter.gstType = gstType;
    if (financialYear && financialYear !== 'All') filter.financialYear = financialYear;
    if (status && status !== 'All') filter.status = status;

    if (search) {
      filter.$or = [
        { invoiceNumber: { $regex: escapeRegex(search), $options: 'i' } },
        { 'customerSnapshot.name': { $regex: escapeRegex(search), $options: 'i' } },
        { 'customerSnapshot.company': { $regex: escapeRegex(search), $options: 'i' } },
        { 'customerSnapshot.gstin': { $regex: escapeRegex(search), $options: 'i' } }
      ];
    }

    // Combine order-number search with the authorization filter; neither can override the other.
    const scope = await invoiceOrderScope(req.user);
    if (orderNumber || Object.keys(scope).length) {
      const orders = await Order.find({ ...scope, ...(orderNumber ? { orderNumber: { $regex: escapeRegex(orderNumber), $options: 'i' } } : {}) }).select('_id').lean();
      filter.order = { $in: orders.map(o => o._id) };
    }

    const skip = (page - 1) * limit;

    const [invoices, total] = await Promise.all([
      Invoice.find(filter)
        .populate('order', 'orderNumber orderType')
        .populate('issuedBy', 'name email')
        .sort({ invoiceDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Invoice.countDocuments(filter)
    ]);

    // Summary calculation (only for the filtered data)
    let summary = { totalInvoices: total, gstInvoices: 0, nonGstInvoices: 0, cancelled: 0 };
    if (total > 0 && !search) {
      // Pre-calculate some top level metrics if not heavily filtered
      const agg = await Invoice.aggregate([
        { $match: filter },
        { $group: { 
            _id: { type: '$invoiceType', status: '$status' }, 
            count: { $sum: 1 } 
          } 
        }
      ]);
      
      agg.forEach(a => {
        if (a._id.status === 'CANCELLED') summary.cancelled += a.count;
        if (a._id.type === 'GST') summary.gstInvoices += a.count;
        if (a._id.type === 'NON_GST') summary.nonGstInvoices += a.count;
      });
    }

    res.json({
      success: true,
      data: invoices,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      summary
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/invoices/:id
exports.getInvoice = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid invoice ID' });
    const invoice = await Invoice.findById(req.params.id)
      .populate('order', 'orderNumber orderType')
      .populate('issuedBy', 'name email')
      .lean();
      
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });
    const scope = await invoiceOrderScope(req.user);
    if (Object.keys(scope).length && (!invoice.order?._id || !await Order.exists({ _id: invoice.order._id, ...scope }))) return res.status(403).json({ success: false, message: 'Invoice is outside your permitted scope.' });
    res.json({ success: true, data: invoice });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/invoices/:id/cancel
exports.cancelInvoice = async (req, res) => {
  try {
    const { reason } = req.body;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid invoice ID' });
    const invoice = await Invoice.findById(req.params.id);
    
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });
    if (invoice.status === 'CANCELLED') return res.status(400).json({ success: false, message: 'Invoice is already cancelled' });

    invoice.status = 'CANCELLED';
    invoice.cancelledBy = req.user._id;
    invoice.cancelledAt = new Date();
    invoice.cancellationReason = reason || 'Cancelled by Admin';

    await invoice.save();
    res.json({ success: true, message: 'Invoice cancelled successfully', data: invoice });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
