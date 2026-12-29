const safeBody = require('../../utils/safeBody');
const VendorAssignment = require('../../domains/vendors/vendorAssignment.model');
const Vendor = require('../../domains/vendors/vendor.model');
const catchAsync = require('../../utils/catchAsync');
const AppError = require('../../utils/appError');
const APIFeatures = require('../../utils/apiFeatures');

const { vendorAssigned } = require('../../services/clientMessages.service');
// Finished or cancelled work is record keeping, so the vendor is not messaged about it.
const tellVendor = (a, was) => {
  if (['Completed', 'Cancelled'].includes(a.status)) return;
  vendorAssigned({ id: a._id, vendorId: a.vendor, work: a.campaignName || a.workType, date: a.startDate, place: a.area }, was);
};

exports.createAssignment = catchAsync(async (req, res, next) => {
  if (req.body.vendor && await Vendor.exists({ _id: String(req.body.vendor), approvalStatus: { $in: ['Pending', 'Rejected'] } })) {
    return next(new AppError('This vendor is not approved yet.', 400));
  }
  // Add logic to check for double bookings/availability conflicts here in the future
  const assignment = await VendorAssignment.create({ ...safeBody(req.body, { deny: ['assignedBy', 'completedAt'] }), assignedBy: req.user._id });
  tellVendor(assignment);
  res.status(201).json({ status: 'success', data: { assignment } });
});

exports.getAllAssignments = catchAsync(async (req, res, next) => {
  const features = new APIFeatures(VendorAssignment.find({ isDeleted: false }).populate('vendor').populate('order'), req.query)
    .filter()
    .sort()
    .limitFields()
    .paginate();
    
  const assignments = await features.query;
  const total = await VendorAssignment.countDocuments({ isDeleted: false });
  
  res.status(200).json({ status: 'success', results: assignments.length, total, data: { assignments } });
});

exports.updateAssignment = catchAsync(async (req, res, next) => {
  const was = await VendorAssignment.findById(req.params.id).select('vendor startDate status').lean();
  const changes = safeBody(req.body, { deny: ['completedAt'] });
  if (changes.status && was && changes.status !== was.status) changes.completedAt = changes.status === 'Completed' ? new Date() : null;
  const assignment = await VendorAssignment.findByIdAndUpdate(req.params.id, changes, { new: true, runValidators: true });
  if (!assignment) return next(new AppError('No assignment found with that ID', 404));
  tellVendor(assignment, { vendorId: was?.vendor, date: was?.startDate });
  res.status(200).json({ status: 'success', data: { assignment } });
});

exports.deleteAssignment = catchAsync(async (req, res, next) => {
  const assignment = await VendorAssignment.findById(req.params.id);
  if (!assignment) return next(new AppError('No assignment found with that ID', 404));
  
  assignment.isDeleted = true;
  await assignment.save();
  res.status(204).json({ status: 'success', data: null });
});
