const router = require('express').Router();
const Order = require('../../domains/orders/order.model');
const Payment = require('../../domains/payments/payment.model');
const RefundCase = require('../../domains/finance/refundCase.model');
const { protect, authorize, adminOnly } = require('../../guards/auth.guard');
const { logActivity } = require('../../utils/audit.logger');
const { bad, pagination, dateRange, searchRegex } = require('../../utils/reviewQuery');
const readFinance = authorize('ADMIN', 'MD_CEO', 'COO', 'ACCOUNTS');
const requestFinance = authorize('ADMIN', 'MD_CEO', 'ACCOUNTS');
const safe = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'A refund request already exists for this receipt.' });
    if (err.status) return res.status(err.status).json({ message: err.message });
    console.error('[Finance review]', err.message);
    res.status(500).json({ message: 'Unable to complete finance request.' });
  }
};
const activeOrder = { isDeleted: { $ne: true } };
router.use(protect);
router.get('/transactions', readFinance, safe(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const range = dateRange(req.query), search = searchRegex(req.query);
  const filter = { ...activeOrder };
  if (search) filter.$or = [{ orderNumber: search }, { 'clientSnapshot.name': search }, { 'clientSnapshot.company': search }];
  const receiptFilter = {};
  if (range) receiptFilter['paymentRecords.receivedAt'] = range;
  if (req.query.status) {
    if (!['Pending', 'Verified', 'Rejected'].includes(req.query.status)) bad('Invalid receipt status.');
    receiptFilter['paymentRecords.status'] = req.query.status;
  }
  const [result] = await Order.aggregate([
    { $match: filter }, { $unwind: '$paymentRecords' }, { $match: receiptFilter },
    { $sort: { 'paymentRecords.receivedAt': -1, _id: 1, 'paymentRecords._id': 1 } },
    { $facet: {
      count: [{ $count: 'total' }],
      rows: [{ $skip: skip }, { $limit: limit },
        { $lookup: { from: Payment.collection.name, localField: 'paymentRecords.paymentId', foreignField: '_id', as: 'linked' } },
        { $project: { _id: 0, orderId: '$_id', orderNumber: 1, clientName: '$clientSnapshot.name', company: '$clientSnapshot.company',
          receiptId: '$paymentRecords._id', paymentId: '$paymentRecords.paymentId', amount: '$paymentRecords.amount',
          method: '$paymentRecords.method', receivedAt: '$paymentRecords.receivedAt', status: '$paymentRecords.status',
          paymentType: { $ifNull: [{ $arrayElemAt: ['$linked.paymentType', 0] }, 'Receipt'] } } }]
    } }
  ]);
  const total = result?.count[0]?.total || 0;
  res.json({ rows: result?.rows || [], total, page, pages: Math.ceil(total / limit) });
}));
function paise(n) {
  const amount = Number(n), rounded = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(rounded) || Math.abs(amount * 100 - rounded) > 0.00001) bad('Enter a positive amount with at most two decimal places.');
  return rounded;
}
async function eligibleReceipt(orderId, receiptId) {
  if (![orderId, receiptId].every(id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))) bad('Choose a valid receipt.');
  const order = await Order.findOne({ _id: orderId, ...activeOrder }).select('orderNumber paymentRecords');
  const receipt = order?.paymentRecords?.id(receiptId);
  if (!receipt || receipt.status !== 'Verified') bad('Only verified receipts are eligible.');
  if (await Payment.exists({ order: order._id, paymentType: 'Refund', status: { $ne: 'Rejected' } })) bad('This order has a legacy refund record; reconcile it before requesting another refund.');
  const amountPaise = paise(receipt.amount);
  if (receipt.paymentId) {
    const linked = await Payment.findById(receipt.paymentId).select('order status paymentType amount');
    if (!linked || String(linked.order) !== String(order._id) || linked.status !== 'Verified' || linked.paymentType === 'Refund' || paise(linked.amount) !== amountPaise) bad('Linked receipt requires manual reconciliation.');
  }
  return { order, receipt, amountPaise };
}
function note(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 500) bad(label + ' is required (max 500 characters).');
  return value.trim();
}
router.get('/refunds', readFinance, safe(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const [rows, total, legacyCount] = await Promise.all([
    RefundCase.find().sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate('requestedBy decidedBy', 'name').lean(),
    RefundCase.countDocuments(),
    Payment.countDocuments({ paymentType: 'Refund' })
  ]);
  res.json({ rows, total, page, pages: Math.ceil(total / limit), legacyCount });
}));
router.post('/refunds', requestFinance, safe(async (req, res) => {
  const { orderId, receiptId, amount, reason } = req.body || {};
  if (typeof amount !== 'number' && typeof amount !== 'string') bad('Enter a valid amount.');
  const requested = paise(amount);
  const source = await eligibleReceipt(orderId, receiptId);
  if (requested > source.amountPaise) bad('Refund request exceeds the verified receipt.');
  await RefundCase.init();
  const row = await RefundCase.create({
    order: source.order._id, receipt: source.receipt._id,
    receiptKey: String(source.order._id) + ':' + String(source.receipt._id),
    orderNumber: source.order.orderNumber, amountPaise: requested, receiptAmountPaise: source.amountPaise,
    reason: note(reason, 'Reason'), requestedBy: req.user._id
  });
  await logActivity({ action: 'REFUND_REQUESTED', performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'RefundCase', targetId: row._id, req });
  res.status(201).json({ id: row._id, status: row.status });
}));
router.patch('/refunds/:id', adminOnly, safe(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) bad('Invalid request ID.');
  const { decision, decisionNote } = req.body || {};
  if (!['APPROVED', 'REJECTED'].includes(decision)) bad('Choose approve or reject.');
  const reason = note(decisionNote, 'Decision note');
  const row = await RefundCase.findById(req.params.id);
  if (!row || row.status !== 'PENDING') return res.status(409).json({ message: 'Request is no longer pending.' });
  if (String(row.requestedBy) === String(req.user._id)) return res.status(403).json({ message: 'Another administrator must review your request.' });
  if (decision === 'APPROVED') {
    const source = await eligibleReceipt(String(row.order), String(row.receipt));
    if (source.amountPaise < row.amountPaise) bad('Receipt amount has changed; reconcile first.');
  }
  const updated = await RefundCase.findOneAndUpdate(
    { _id: row._id, status: 'PENDING', requestedBy: { $ne: req.user._id } },
    { $set: { status: decision, decidedBy: req.user._id, decidedAt: new Date(), decisionNote: reason }, ...(decision === 'REJECTED' ? { $unset: { receiptKey: 1 } } : {}) },
    { new: true, runValidators: true }
  );
  if (!updated) return res.status(409).json({ message: 'Request was already reviewed.' });
  await logActivity({ action: 'REFUND_' + decision, performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'RefundCase', targetId: updated._id, req });
  res.json({ id: updated._id, status: updated.status });
}));
router.get('/revenue', readFinance, safe(async (req, res) => {
  const range = dateRange(req.query);
  const match = { ...activeOrder, status: { $nin: ['Draft', 'Pending_Approval', 'Cancelled'] } };
  if (range) match.createdAt = range;
  const rows = await Order.aggregate([
    { $match: match },
    { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m', timezone: 'Asia/Kolkata' } },
      orders: { $sum: 1 }, booked: { $sum: '$grandTotal' }, collected: { $sum: '$totalPaid' }, outstanding: { $sum: '$balanceDue' } } },
    { $sort: { _id: -1 } }
  ]);
  res.json({ rows, totals: rows.reduce((t, r) => ({ orders: t.orders + r.orders, booked: t.booked + r.booked, collected: t.collected + r.collected, outstanding: t.outstanding + r.outstanding }), { orders: 0, booked: 0, collected: 0, outstanding: 0 }) });
}));
router.get('/workflow', adminOnly, safe(async (req, res) => {
  const range = dateRange(req.query), match = { ...activeOrder };
  if (range) match.createdAt = range;
  const rows = await Order.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 }, booked: { $sum: '$grandTotal' } } }, { $sort: { count: -1, _id: 1 } }]);
  res.json({ rows, total: rows.reduce((s, row) => s + row.count, 0) });
}));
module.exports = router;
