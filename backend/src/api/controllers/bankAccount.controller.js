const mongoose = require('mongoose');
const BankAccount = require('../../domains/finance/bankAccount.model');
const VendorPayment = require('../../domains/vendors/vendorPayment.model');
const catchAsync = require('../../utils/catchAsync');
const AppError = require('../../utils/appError');

const EDITABLE = ['name', 'type', 'bankName', 'accountHolder', 'accountNumber', 'ifsc',
  'branchName', 'upiId', 'openingBalance', 'openingDate', 'isActive', 'notes'];

const pick = (body = {}) => {
  const out = {};
  for (const k of EDITABLE) if (body[k] !== undefined) out[k] = body[k];
  if (out.name !== undefined) out.name = String(out.name).trim();
  if (out.openingBalance !== undefined) out.openingBalance = Number(out.openingBalance) || 0;
  if (out.openingDate === '') out.openingDate = null;
  return out;
};

const PAID = ['Paid', 'Partial'];

const nameTaken = async (name, exceptId) => {
  const rx = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  const q = { name: rx, isDeleted: false };
  if (exceptId) q._id = { $ne: exceptId };
  return !!(await BankAccount.exists(q));
};

// GET /api/bank-accounts : every account, with how much has been paid out of it
exports.list = catchAsync(async (req, res) => {
  const accounts = await BankAccount.find({ isDeleted: false }).sort({ isActive: -1, name: 1 }).lean();
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

  const totals = await VendorPayment.aggregate([
    { $match: { isDeleted: false, status: { $in: PAID }, bankAccount: { $in: accounts.map((a) => a._id) } } },
    { $addFields: { when: { $ifNull: ['$paidDate', '$createdAt'] } } },
    { $group: {
      _id: '$bankAccount',
      paidOut: { $sum: '$amount' },
      paidOutThisMonth: { $sum: { $cond: [{ $gte: ['$when', monthStart] }, '$amount', 0] } },
      payments: { $sum: 1 },
      lastPaidAt: { $max: '$when' },
    } },
  ]);
  const byId = new Map(totals.map((t) => [String(t._id), t]));

  const data = accounts.map((a) => {
    const t = byId.get(String(a._id)) || {};
    return { ...a, paidOut: t.paidOut || 0, paidOutThisMonth: t.paidOutThisMonth || 0, payments: t.payments || 0, lastPaidAt: t.lastPaidAt || null };
  });
  res.status(200).json({ success: true, data: { accounts: data } });
});

// POST /api/bank-accounts
exports.create = catchAsync(async (req, res, next) => {
  const body = pick(req.body);
  if (!body.name) return next(new AppError('Give the account a name, for example "HDFC Current".', 400));
  if (await nameTaken(body.name)) return next(new AppError(`An account named "${body.name}" already exists.`, 400));
  const account = await BankAccount.create({ ...body, createdBy: req.user._id });
  res.status(201).json({ success: true, data: { account } });
});

// PATCH /api/bank-accounts/:id
exports.update = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new AppError('Account not found.', 404));
  const body = pick(req.body);
  if (body.name === '') return next(new AppError('The account name can\'t be empty.', 400));
  if (body.name && await nameTaken(body.name, req.params.id)) return next(new AppError(`An account named "${body.name}" already exists.`, 400));
  const account = await BankAccount.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, body, { new: true, runValidators: true });
  if (!account) return next(new AppError('Account not found.', 404));
  res.status(200).json({ success: true, data: { account } });
});

// DELETE /api/bank-accounts/:id : removes an unused account; one with payments is only closed
exports.remove = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new AppError('Account not found.', 404));
  const account = await BankAccount.findOne({ _id: req.params.id, isDeleted: false });
  if (!account) return next(new AppError('Account not found.', 404));

  const used = await VendorPayment.exists({ bankAccount: account._id, isDeleted: false });
  if (used) {
    account.isActive = false;
    await account.save();
    return res.status(200).json({ success: true, closed: true, message: 'This account has payments, so it was closed instead of deleted. Its history is kept.' });
  }
  account.isDeleted = true;
  account.deletedAt = new Date();
  account.deletedBy = req.user._id;
  await account.save();
  res.status(200).json({ success: true, deleted: true });
});
