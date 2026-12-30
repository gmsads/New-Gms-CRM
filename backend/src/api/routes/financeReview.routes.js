const router = require('express').Router();
const Order = require('../../domains/orders/order.model');
const Payment = require('../../domains/payments/payment.model');
const RefundCase = require('../../domains/finance/refundCase.model');
const { protect, authorize, requirePermission } = require('../../guards/auth.guard');
const { logActivity } = require('../../utils/audit.logger');
const { CANCELLED, NOT_HELD } = require('../../services/orderAttention');
const { bad, pagination, dateRange, searchRegex } = require('../../utils/reviewQuery');
// Transactions, refunds, revenue and order stages for the office. Nothing here moves money or changes a balance.
const readFinance = authorize('ADMIN', 'MD_CEO', 'COO', 'ACCOUNTS');
// Report screens also open for people Admin has given "Reports" access.
const readReports = (req, res, next) => (['ADMIN', 'MD_CEO', 'COO', 'ACCOUNTS'].includes(req.user.role) ? next() : requirePermission('REPORTS_ACCESS')(req, res, next));
const requestFinance = authorize('ADMIN', 'MD_CEO', 'ACCOUNTS');
const safe = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'There is already a refund request for this payment.' });
    if (err.status) return res.status(err.status).json({ message: err.message });
    console.error('[Finance review]', err.message);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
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
      sums: [{ $group: { _id: '$paymentRecords.status', amount: { $sum: '$paymentRecords.amount' }, count: { $sum: 1 } } }],
      rows: [{ $skip: skip }, { $limit: limit },
        { $lookup: { from: Payment.collection.name, localField: 'paymentRecords.paymentId', foreignField: '_id', as: 'linked' } },
        { $project: { _id: 0, orderId: '$_id', orderNumber: 1, clientName: '$clientSnapshot.name', company: '$clientSnapshot.company',
          receiptId: '$paymentRecords._id', paymentId: '$paymentRecords.paymentId', amount: '$paymentRecords.amount',
          method: '$paymentRecords.method', receivedAt: '$paymentRecords.receivedAt', status: '$paymentRecords.status',
          paymentType: { $ifNull: [{ $arrayElemAt: ['$linked.paymentType', 0] }, 'Receipt'] } } }]
    } }
  ]);
  const total = result?.count[0]?.total || 0;
  res.json({ rows: result?.rows || [], sums: result?.sums || [], total, page, pages: Math.ceil(total / limit) });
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
  if (!receipt || receipt.status !== 'Verified') bad('Only a verified payment can be refunded.');
  if (await Payment.exists({ order: order._id, paymentType: 'Refund', status: { $ne: 'Rejected' } })) bad('This order already has an older refund entry. Check that first.');
  const amountPaise = paise(receipt.amount);
  if (receipt.paymentId) {
    const linked = await Payment.findById(receipt.paymentId).select('order status paymentType amount');
    if (!linked || String(linked.order) !== String(order._id) || linked.status !== 'Verified' || linked.paymentType === 'Refund' || paise(linked.amount) !== amountPaise) bad('This payment does not match its original entry. Ask Accounts to check it.');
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
  const requested = paise(amount), why = note(reason, 'Reason');
  const source = await eligibleReceipt(orderId, receiptId);
  if (requested > source.amountPaise) bad('The refund cannot be more than the payment.');
  await RefundCase.init();
  const row = await RefundCase.create({
    order: source.order._id, receipt: source.receipt._id,
    receiptKey: String(source.order._id) + ':' + String(source.receipt._id),
    orderNumber: source.order.orderNumber, amountPaise: requested, receiptAmountPaise: source.amountPaise,
    reason: why, requestedBy: req.user._id
  });
  await logActivity({ action: 'REFUND_REQUESTED', performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'RefundCase', targetId: row._id, newValue: { orderNumber: row.orderNumber, amount: requested / 100 }, req });
  res.status(201).json({ id: row._id, status: row.status });
}));
// Admin decides. The person who asked can only take their own request back.
router.patch('/refunds/:id', requestFinance, safe(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) bad('Invalid request ID.');
  const { decision, decisionNote } = req.body || {};
  if (decision === 'WITHDRAWN') {
    const gone = await RefundCase.findOneAndUpdate(
      { _id: req.params.id, status: 'PENDING', requestedBy: req.user._id },
      { $set: { status: 'WITHDRAWN', decidedBy: req.user._id, decidedAt: new Date() }, $unset: { receiptKey: 1 } },
      { returnDocument: 'after' }
    );
    if (!gone) return res.status(409).json({ message: 'You can take back only your own request, before it is decided.' });
    await logActivity({ action: 'REFUND_WITHDRAWN', performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'RefundCase', targetId: gone._id, newValue: { orderNumber: gone.orderNumber, amount: gone.amountPaise / 100 }, req });
    return res.json({ id: gone._id, status: gone.status });
  }
  if (req.user.role === 'ACCOUNTS') return res.status(403).json({ message: 'Only Admin can decide a refund.' });
  if (!['APPROVED', 'REJECTED'].includes(decision)) bad('Choose approve or reject.');
  const reason = note(decisionNote, 'Decision note');
  const row = await RefundCase.findById(req.params.id);
  if (!row || row.status !== 'PENDING') return res.status(409).json({ message: 'This request was already decided.' });
  if (String(row.requestedBy) === String(req.user._id)) return res.status(403).json({ message: 'You asked for this refund, so another Admin must decide it.' });
  if (decision === 'APPROVED') {
    const source = await eligibleReceipt(String(row.order), String(row.receipt));
    if (source.amountPaise < row.amountPaise) bad('The payment amount has changed since this was asked. Reject it and ask again.');
  }
  const updated = await RefundCase.findOneAndUpdate(
    { _id: row._id, status: 'PENDING', requestedBy: { $ne: req.user._id } },
    { $set: { status: decision, decidedBy: req.user._id, decidedAt: new Date(), decisionNote: reason }, ...(decision === 'REJECTED' ? { $unset: { receiptKey: 1 } } : {}) },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) return res.status(409).json({ message: 'This request was already decided.' });
  await logActivity({ action: 'REFUND_' + decision, performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'RefundCase', targetId: updated._id, newValue: { orderNumber: updated.orderNumber, amount: updated.amountPaise / 100 }, req });
  res.json({ id: updated._id, status: updated.status });
}));
router.get('/revenue', readReports, safe(async (req, res) => {
  const range = dateRange(req.query);
  // Same rule as the order value on the Admin dashboard: every order that is not cancelled.
  const match = { ...activeOrder, ...NOT_HELD, status: { $ne: 'Cancelled' } };
  if (range) match.createdAt = range;
  const rows = await Order.aggregate([
    { $match: match },
    { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m', timezone: 'Asia/Kolkata' } },
      orders: { $sum: 1 }, booked: { $sum: '$grandTotal' }, collected: { $sum: '$totalPaid' }, outstanding: { $sum: '$balanceDue' }, settled: { $sum: { $ifNull: ['$settledAmount', 0] } } } },
    { $sort: { _id: -1 } }
  ]);
  res.json({ rows, totals: rows.reduce((t, r) => ({ orders: t.orders + r.orders, booked: t.booked + r.booked, collected: t.collected + r.collected, outstanding: t.outstanding + r.outstanding, settled: t.settled + r.settled }), { orders: 0, booked: 0, collected: 0, outstanding: 0, settled: 0 }) });
}));
// Money given up on orders, by the day it was settled. Undone settlements are left out.
router.get('/settlements', requestFinance, safe(async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const range = dateRange(req.query), search = searchRegex(req.query);
  const filter = { ...activeOrder, status: { $nin: CANCELLED }, settledAmount: { $gt: 0 } };
  if (search) filter.$or = [{ orderNumber: search }, { 'clientSnapshot.name': search }, { 'clientSnapshot.company': search }];
  const fault = ['OURS', 'CLIENT', 'BOTH', 'NONE'].includes(req.query.fault) ? req.query.fault : '';
  const all = req.query.all === 'true'; // the Excel file holds every row, not one page
  const part = (f) => ({ $sum: { $cond: [{ $eq: ['$live.fault', f] }, '$givenUp', 0] } });
  const byFault = { ours: part('OURS'), client: part('CLIENT'), both: part('BOTH') };
  const digits = { $reduce: { input: { $regexFindAll: { input: { $ifNull: ['$clientSnapshot.phone', ''] }, regex: '[0-9]' } }, initialValue: '', in: { $concat: ['$$value', '$$this.match'] } } };
  const [result] = await Order.aggregate([
    { $match: filter },
    { $set: { phone10: digits } },
    { $set: { phone10: { $cond: [{ $gte: [{ $strLenCP: '$phone10' }, 10] }, { $substrCP: ['$phone10', { $max: [0, { $subtract: [{ $strLenCP: '$phone10' }, 10] }] }, 10] }, ''] } } },
    { $set: { live: { $filter: { input: '$settlements', cond: { $not: ['$$this.undoneAt'] } } } } },
    // Less than what was typed when the client paid part of it later.
    { $set: { share: { $divide: ['$settledAmount', { $max: [{ $sum: '$live.amount' }, 0.01] }] } } },
    { $unwind: '$live' },
    { $set: { givenUp: { $round: [{ $multiply: ['$live.amount', '$share'] }, 2] } } },
    ...(range ? [{ $match: { 'live.at': range } }] : []),
    ...(fault ? [{ $match: { 'live.fault': fault === 'NONE' ? null : fault } }] : []),
    { $sort: { 'live.at': -1, 'live._id': 1 } },
    { $facet: {
      sums: [{ $group: { _id: null, total: { $sum: 1 }, amount: { $sum: '$givenUp' }, orders: { $addToSet: '$_id' }, ...byFault } }, { $set: { orders: { $size: '$orders' } } }],
      people: [{ $group: { _id: '$salesExec', amount: { $sum: '$givenUp' }, orders: { $addToSet: '$_id' } } }, { $set: { orders: { $size: '$orders' } } },
        { $sort: { amount: -1, _id: 1 } }, { $limit: 50 },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } }, { $project: { amount: 1, orders: 1, name: { $first: '$u.name' } } }],
      // One client's losses together, known by the last 10 digits of the mobile number, or the name when there is none.
      clients: [{ $group: { _id: { $cond: [{ $gt: [{ $strLenCP: '$phone10' }, 0] }, '$phone10', { $toLower: { $ifNull: ['$clientSnapshot.company', '$clientSnapshot.name'] } }] }, company: { $first: { $ifNull: ['$clientSnapshot.company', ''] } }, name: { $first: '$clientSnapshot.name' }, phone: { $first: '$phone10' }, amount: { $sum: '$givenUp' }, orders: { $addToSet: '$_id' }, ...byFault } },
        { $set: { orders: { $size: '$orders' } } }, { $sort: { amount: -1, _id: 1 } }, { $limit: all ? 1000 : 50 }],
      rows: [...(all ? [{ $limit: 5000 }] : [{ $skip: skip }, { $limit: limit }]),
        { $lookup: { from: 'users', localField: 'salesExec', foreignField: '_id', as: 'u' } },
        { $project: { _id: 0, id: '$live._id', orderId: '$_id', orderNumber: 1, clientName: '$clientSnapshot.name', company: '$clientSnapshot.company',
          value: '$grandTotal', received: '$totalPaid', amount: '$givenUp', balance: '$balanceDue', reason: '$live.reason', fault: '$live.fault', by: '$live.byName', approvedBy: '$live.approvedByName', at: '$live.at', executive: { $first: '$u.name' } } }]
    } }
  ]);
  const s = result?.sums[0] || { total: 0, amount: 0, orders: 0, ours: 0, client: 0, both: 0 };
  res.json({ rows: result?.rows || [], people: result?.people || [], clients: result?.clients || [], ours: s.ours, client: s.client, both: s.both, total: s.total, amount: s.amount, orders: s.orders, page, pages: Math.ceil(s.total / limit) });
}));
router.get('/workflow', readReports, safe(async (req, res) => {
  const range = dateRange(req.query), match = { ...activeOrder };
  if (range) match.createdAt = range;
  const rows = await Order.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 }, booked: { $sum: '$grandTotal' } } }, { $sort: { count: -1, _id: 1 } }]);
  res.json({ rows, total: rows.reduce((s, row) => s + row.count, 0) });
}));
module.exports = router;
