const safeBody = require('../../utils/safeBody');
const Vendor = require('../../domains/vendors/vendor.model');
const VendorAssignment = require('../../domains/vendors/vendorAssignment.model');
const catchAsync = require('../../utils/catchAsync');
const AppError = require('../../utils/appError');
const { APPROVED_ONLY, APPROVAL_KEYS } = require('../../domains/vendors/approval');
const APIFeatures = require('../../utils/apiFeatures');

exports.createVendor = catchAsync(async (req, res, next) => {
  const vendor = await Vendor.create({ ...safeBody(req.body, { deny: APPROVAL_KEYS }), createdBy: req.user._id });
  res.status(201).json({ status: 'success', data: { vendor } });
});

exports.getAllVendors = catchAsync(async (req, res, next) => {
  const features = new APIFeatures(Vendor.find({ isDeleted: false, ...APPROVED_ONLY }).populate('category'), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();
    
  const vendors = await features.query;
  const total = await Vendor.countDocuments({ isDeleted: false, ...APPROVED_ONLY });
  
  res.status(200).json({ status: 'success', results: vendors.length, total, data: { vendors } });
});

// GET /api/vendors/summary: the overview page. Counted here, because the lists come 100 at a time.
// What is owed to vendors is not included; only some roles may see it (GET /vendors/balances).
const OPEN = ['Pending', 'Assigned', 'In Progress', 'Delayed'];
exports.getSummary = catchAsync(async (req, res) => {
  const tz = 'Asia/Kolkata';
  const ist = new Date(Date.now() + 330 * 60000);
  // The last six months, this one included, each starting at midnight in India
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 5 + i, 1)));
  const since = new Date(months[0].getTime() - 330 * 60000);
  const key = (d) => d.toISOString().slice(0, 7);
  const perMonth = (field, extra = {}) => VendorAssignment.aggregate([
    { $match: { isDeleted: false, [field]: { $gte: since }, ...extra } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: `$${field}`, timezone: tz } }, n: { $sum: 1 } } },
  ]);
  const [vendors, waiting, byCategory, statuses, given, finished, undated] = await Promise.all([
    Vendor.countDocuments({ isDeleted: false, status: 'Active', ...APPROVED_ONLY }),
    Vendor.countDocuments({ isDeleted: false, approvalStatus: 'Pending' }),
    Vendor.aggregate([
      { $match: { isDeleted: false, status: 'Active', ...APPROVED_ONLY } },
      { $group: { _id: '$category', n: { $sum: 1 } } },
      { $lookup: { from: 'vendorcategories', localField: '_id', foreignField: '_id', as: 'c' } },
      { $project: { _id: 0, name: { $ifNull: [{ $first: '$c.name' }, 'No category'] }, count: '$n' } },
      { $sort: { count: -1, name: 1 } },
    ]),
    VendorAssignment.aggregate([{ $match: { isDeleted: false } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    perMonth('startDate', { status: { $ne: 'Cancelled' } }),
    perMonth('completedAt', { status: 'Completed' }),
    VendorAssignment.countDocuments({ isDeleted: false, status: 'Completed', completedAt: null }),
  ]);
  const count = Object.fromEntries(statuses.map((r) => [r._id, r.n]));
  const at = (rows, m) => rows.find((r) => r._id === key(m))?.n || 0;
  const monthly = months.map((m) => ({ month: key(m), given: at(given, m), finished: at(finished, m) }));
  res.status(200).json({
    success: true,
    data: {
      vendors, waiting, byCategory, monthly, undated,
      openJobs: OPEN.reduce((n, s) => n + (count[s] || 0), 0),
      delayedJobs: count.Delayed || 0,
      finishedThisMonth: monthly[5].finished,
    },
  });
});

exports.getVendor = catchAsync(async (req, res, next) => {
  const vendor = await Vendor.findById(req.params.id)
    .populate('category')
    .populate('activeAssignments');
    
  if (!vendor) return next(new AppError('No vendor found with that ID', 404));
  res.status(200).json({ status: 'success', data: { vendor } });
});

exports.updateVendor = catchAsync(async (req, res, next) => {
  const vendor = await Vendor.findByIdAndUpdate(req.params.id, safeBody(req.body, { deny: APPROVAL_KEYS }), { new: true, runValidators: true });
  if (!vendor) return next(new AppError('No vendor found with that ID', 404));
  res.status(200).json({ status: 'success', data: { vendor } });
});

exports.deleteVendor = catchAsync(async (req, res, next) => {
  const vendor = await Vendor.findById(req.params.id);
  if (!vendor) return next(new AppError('No vendor found with that ID', 404));
  
  // We don't hard delete. We just suspend or inactive it per requirements, or soft delete.
  vendor.status = 'Inactive';
  vendor.isDeleted = true;
  await vendor.save();
  
  res.status(204).json({ status: 'success', data: null });
});
