const mongoose = require('mongoose');
const VendorPayment = require('../../domains/vendors/vendorPayment.model');
const Vendor = require('../../domains/vendors/vendor.model');
const VendorAssignment = require('../../domains/vendors/vendorAssignment.model');
const BankAccount = require('../../domains/finance/bankAccount.model');
const { APPROVED_ONLY } = require('../../domains/vendors/approval');
const messages = require('../../services/clientMessages.service');
const ledger = require('../../domains/vendors/vendorLedger.service');
const catchAsync = require('../../utils/catchAsync');
const AppError = require('../../utils/appError');
const APIFeatures = require('../../utils/apiFeatures');

const TYPES = ['Advance', 'Partial', 'Full', 'Other'];
const METHODS = ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Other'];
const EDITABLE = ['amount', 'paymentType', 'assignment', 'bankAccount', 'paymentMethod',
  'transactionId', 'paymentProofUrl', 'paidDate', 'notes'];

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const pick = (body = {}) => {
  const out = {};
  for (const k of EDITABLE) if (body[k] !== undefined) out[k] = body[k];
  if (out.assignment === '') out.assignment = null;
  return out;
};

/**
 * Checks a payment before it is saved and fills in what can be worked out.
 * Returns an error message, or null when the payment is fine.
 */
async function checkPayment(p, { exceptId } = {}) {
  p.amount = Number(p.amount);
  if (!Number.isFinite(p.amount) || p.amount <= 0) return 'Enter an amount above zero.';
  p.amount = Math.round(p.amount * 100) / 100;
  if (!TYPES.includes(p.paymentType)) return `Payment type must be one of: ${TYPES.join(', ')}.`;
  if (p.paymentMethod && !METHODS.includes(p.paymentMethod)) return `Payment method must be one of: ${METHODS.join(', ')}.`;

  if (!p.bankAccount || !mongoose.isValidObjectId(p.bankAccount)) return 'Pick the account the money was paid from.';
  const account = await BankAccount.findOne({ _id: p.bankAccount, isDeleted: false }).lean();
  if (!account) return 'That account no longer exists.';
  if (!account.isActive) return `"${account.name}" is closed. Pick another account.`;
  if (account.type === 'Cash') p.paymentMethod = 'Cash';

  if (p.paidDate) {
    const d = new Date(p.paidDate);
    if (Number.isNaN(d.getTime())) return 'The payment date is not a valid date.';
    if (d.getTime() > Date.now() + 86400000) return 'The payment date can\'t be in the future.';
    p.paidDate = d;
  } else {
    p.paidDate = new Date();
  }

  if (p.assignment) {
    if (!mongoose.isValidObjectId(p.assignment)) return 'That job was not found.';
    const left = await ledger.remainingOnJob(p.assignment, exceptId);
    if (!left) return 'That job was not found.';
    if (String(left.job.vendor) !== String(p.vendor)) return 'That job belongs to a different vendor.';
    if (left.job.status === 'Cancelled') return 'That job is cancelled. Record the payment without a job, or reopen the job first.';
    if (left.agreed > 0 && p.amount > left.left + 0.001) {
      return left.left <= 0
        ? `This job is already fully paid (${inr(left.agreed)}). Raise the job's agreed amount first if there is extra work.`
        : `Only ${inr(left.left)} is left to pay on this job. Raise the job's agreed amount first if there is extra work.`;
    }
    if (p.paymentType === 'Full' && left.agreed > 0 && Math.abs(p.amount - left.left) > 0.001) {
      return `A full payment must clear the ${inr(left.left)} left on this job. Use Partial for a smaller amount.`;
    }
  } else if (p.paymentType === 'Full') {
    return 'Pick the job this full payment settles.';
  }
  return null;
}

// POST /api/vendors/payments
exports.createPayment = catchAsync(async (req, res, next) => {
  const p = pick(req.body);
  p.vendor = req.body.vendor;
  if (!p.vendor || !mongoose.isValidObjectId(p.vendor)) return next(new AppError('Pick a vendor.', 400));
  if (!(await Vendor.exists({ _id: p.vendor, isDeleted: false, ...APPROVED_ONLY }))) return next(new AppError('That vendor was not found.', 404));
  if (!p.paymentType) p.paymentType = 'Partial';

  const problem = await checkPayment(p);
  if (problem) return next(new AppError(problem, 400));

  const payment = await VendorPayment.create({ ...p, status: 'Paid', recordedBy: req.user._id });
  const paidFor = p.assignment ? await VendorAssignment.findById(p.assignment).select('campaignName').lean() : null;
  messages.vendorPaid(payment, paidFor?.campaignName);
  res.status(201).json({ status: 'success', data: { payment } });
});

// GET /api/vendors/payments
exports.getAllPayments = catchAsync(async (req, res) => {
  const features = new APIFeatures(
    VendorPayment.find({ isDeleted: false })
      .populate('vendor', 'name contactNumber')
      .populate('assignment', 'campaignName budget')
      .populate('bankAccount', 'name type'),
    req.query
  ).filter().sort().limitFields().paginate();

  const payments = await features.query;
  const total = await VendorPayment.countDocuments({ isDeleted: false });
  res.status(200).json({ status: 'success', results: payments.length, total, data: { payments } });
});

// PATCH /api/vendors/payments/:id
exports.updatePayment = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new AppError('No payment found with that ID', 404));
  const payment = await VendorPayment.findOne({ _id: req.params.id, isDeleted: false });
  if (!payment) return next(new AppError('No payment found with that ID', 404));

  const merged = {
    vendor: payment.vendor,
    amount: payment.amount,
    paymentType: TYPES.includes(payment.paymentType) ? payment.paymentType : 'Other',
    assignment: payment.assignment,
    bankAccount: payment.bankAccount,
    paymentMethod: payment.paymentMethod,
    paidDate: payment.paidDate || payment.createdAt,
    ...pick(req.body),
  };
  const problem = await checkPayment(merged, { exceptId: payment._id });
  if (problem) return next(new AppError(problem, 400));

  for (const k of EDITABLE) if (merged[k] !== undefined) payment[k] = merged[k];
  await payment.save();
  res.status(200).json({ status: 'success', data: { payment } });
});

// DELETE /api/vendors/payments/:id
exports.deletePayment = catchAsync(async (req, res, next) => {
  const payment = await VendorPayment.findOne({ _id: req.params.id, isDeleted: false });
  if (!payment) return next(new AppError('No payment found with that ID', 404));
  payment.isDeleted = true;
  payment.deletedAt = new Date();
  payment.deletedBy = req.user._id;
  await payment.save();
  res.status(204).json({ status: 'success', data: null });
});

// GET /api/vendors/:id/ledger
exports.getLedger = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new AppError('No vendor found with that ID', 404));
  const data = await ledger.getLedger(req.params.id);
  if (!data) return next(new AppError('No vendor found with that ID', 404));
  res.status(200).json({ success: true, data });
});

// GET /api/vendors/balances
exports.getBalances = catchAsync(async (req, res) => {
  res.status(200).json({ success: true, data: await ledger.getBalances() });
});

// POST /api/vendors/:id/jobs : log work given to this vendor, from the ledger
exports.addJob = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new AppError('No vendor found with that ID', 404));
  if (!(await Vendor.exists({ _id: req.params.id, isDeleted: false, ...APPROVED_ONLY }))) return next(new AppError('No vendor found with that ID', 404));

  const title = String(req.body.title || '').trim();
  const agreed = Number(req.body.agreed);
  if (!title) return next(new AppError('Describe the work, for example "Flex printing for Spice Route".', 400));
  if (!Number.isFinite(agreed) || agreed < 0) return next(new AppError('Enter the agreed amount (0 if not fixed yet).', 400));
  const date = req.body.date ? new Date(req.body.date) : new Date();
  if (Number.isNaN(date.getTime())) return next(new AppError('The work date is not a valid date.', 400));
  if (req.body.order && !mongoose.isValidObjectId(req.body.order)) return next(new AppError('That order was not found.', 400));

  const job = await VendorAssignment.create({
    vendor: req.params.id,
    campaignName: title,
    workType: req.body.workType ? String(req.body.workType).slice(0, 60) : undefined,
    clientName: req.body.clientName ? String(req.body.clientName).slice(0, 120) : undefined,
    order: req.body.order || undefined,
    area: req.body.area ? String(req.body.area).slice(0, 120) : undefined,
    budget: Math.round(agreed * 100) / 100,
    startDate: date,
    endDate: date,
    status: 'Assigned',
    notes: req.body.notes ? String(req.body.notes).slice(0, 500) : undefined,
    assignedBy: req.user._id,
  });
  messages.vendorAssigned({ id: job._id, vendorId: job.vendor, work: title, date, place: job.area });
  res.status(201).json({ success: true, data: { job } });
});

// PATCH /api/vendors/jobs/:jobId : change a job's description, amount or status
exports.updateJob = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.jobId)) return next(new AppError('That job was not found.', 404));
  const job = await VendorAssignment.findOne({ _id: req.params.jobId, isDeleted: false });
  if (!job) return next(new AppError('That job was not found.', 404));

  if (req.body.title !== undefined) {
    const t = String(req.body.title).trim();
    if (!t) return next(new AppError('The work description can\'t be empty.', 400));
    job.campaignName = t;
  }
  if (req.body.workType !== undefined) job.workType = String(req.body.workType).slice(0, 60);
  if (req.body.notes !== undefined) job.notes = String(req.body.notes).slice(0, 500);
  if (req.body.status !== undefined) {
    if (!VendorAssignment.schema.path('status').enumValues.includes(req.body.status)) return next(new AppError('Unknown job status.', 400));
    job.status = req.body.status;
  }
  if (req.body.agreed !== undefined) {
    const agreed = Number(req.body.agreed);
    if (!Number.isFinite(agreed) || agreed < 0) return next(new AppError('Enter the agreed amount (0 if not fixed yet).', 400));
    const { paid } = await ledger.remainingOnJob(job._id);
    if (agreed > 0 && agreed < paid) return next(new AppError(`${inr(paid)} has already been paid on this job, so the agreed amount can't be lower than that.`, 400));
    job.budget = Math.round(agreed * 100) / 100;
  }
  await job.save();
  res.status(200).json({ success: true, data: { job } });
});
