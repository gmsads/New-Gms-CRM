/**
 * Vendors and vehicles added by the service team, and their approval.
 * Rules live in domains/vendors/approval.js, form checks in domains/vendors/vendorTypes.js.
 */
const mongoose = require('mongoose');
const Vendor = require('../../domains/vendors/vendor.model');
const VendorCategory = require('../../domains/vendors/vendorCategory.model');
const Vehicle = require('../../domains/service/models/vehicle.model');
const { APPROVER_ROLES, APPROVED_ONLY } = require('../../domains/vendors/approval');
const { createAuditLog } = require('../../guards/audit.helper');
const { VENDOR_TYPES, VEHICLE_STATUS, readVendor, readVehicle, readDriver } = require('../../domains/vendors/vendorTypes');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (err.code === 11000) return res.status(400).json({ success: false, message: 'This one is already in the list.' });
    if (!err.status) console.error('[vendor approvals]', err);
    return res.status(err.status || 500).json({ success: false, message: err.status ? err.message : 'Something went wrong. Please try again.' });
  }
};
const isApprover = (u) => APPROVER_ROLES.includes(u.role);
const isManager = (u) => u.role === 'SERVICE_MANAGER';
const approvalOf = (d) => d.approvalStatus || 'Approved';
const same = (a, b) => String(a?._id || a || '') === String(b?._id || b || '');
const PEOPLE = [
  { path: 'createdBy', select: 'name role homeBranch', populate: { path: 'homeBranch', select: 'name' } },
  { path: 'decidedBy', select: 'name' },
];
const VEHICLE_PEOPLE = [...PEOPLE, { path: 'vendor', select: 'name contactNumber approvalStatus' }];

// The service team works on its own requests; a service manager on the whole team's.
const mayChangeRequest = (u, doc) => isApprover(u) || isManager(u) || same(doc.createdBy, u._id);

// What each person sees: approved ones, plus their own requests (managers and approvers: all requests).
const visibleTo = (u) => (isApprover(u) || isManager(u) ? {} : { $or: [APPROVED_ONLY, { createdBy: u._id }] });

const KINDS = {
  vendors: { Model: Vendor, people: PEOPLE, noun: 'vendor', title: (d) => d.name },
  vehicles: { Model: Vehicle, people: VEHICLE_PEOPLE, noun: 'vehicle', title: (d) => d.vehicleNumber },
};

async function notify(list) {
  const Notification = require('../../domains/hr/notification.model');
  for (const n of list) { try { await Notification.create({ type: 'System', ...n }); } catch { /* a missed alert must not stop the work */ } }
}
async function tellApprovers(kind, doc, user) {
  const User = require('../../domains/users/user.model');
  const people = await User.find({ role: { $in: [...APPROVER_ROLES, 'CEO', 'MD'] }, status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').lean();
  const { noun, title } = KINDS[kind];
  await notify(people.map((p) => ({ recipient: p._id, sender: user._id, title: `Approve ${noun}: ${title(doc)}`.slice(0, 120), message: `${user.name} added the ${noun} "${title(doc)}". Please check and approve.`, link: '/vendor-approvals' })));
}

const begin = (user) => (isApprover(user)
  ? { approvalStatus: 'Approved', submittedAt: new Date(), decidedBy: user._id, decidedAt: new Date() }
  : { approvalStatus: 'Pending', submittedAt: new Date() });

async function load(kind, id) {
  const doc = mongoose.isValidObjectId(id) ? await KINDS[kind].Model.findById(id) : null;
  if (!doc) throw httpError(404, `That ${KINDS[kind].noun} was not found.`);
  return doc;
}
const shown = (kind, id) => KINDS[kind].Model.findById(id).populate(KINDS[kind].people).lean();
const waitingWord = (d) => (approvalOf(d) === 'Pending' ? 'waiting for approval' : approvalOf(d) === 'Rejected' ? 'rejected earlier' : 'already in the list');

// ── Vendors ───────────────────────────────────────────────────────────────────
async function categoryFor(vendorType, user) {
  const { category: name } = VENDOR_TYPES[vendorType];
  // Look at deleted ones too: the name is unique, so a deleted one is brought back
  const found = await VendorCategory.findOne({ name: new RegExp(`^${name}$`, 'i'), isDeleted: { $in: [true, false, null] } });
  if (!found) {
    try { return (await VendorCategory.create({ name, isSystemDefault: true, createdBy: user._id }))._id; } catch (err) {
      if (err.code !== 11000) throw err; // someone else created it at the same moment
      return (await VendorCategory.findOne({ name }))._id;
    }
  }
  if (found.isDeleted) { found.isDeleted = false; found.status = 'Active'; await found.save(); }
  return found._id;
}
async function noSameVendor(v, exceptId) {
  const twin = await Vendor.findOne({ contactNumber: new RegExp(`${v.contactNumber}$`), ...(exceptId && { _id: { $ne: exceptId } }) }).select('name approvalStatus').lean();
  if (twin) throw httpError(400, `This mobile number belongs to "${twin.name}", which is ${waitingWord(twin)}.`);
}

exports.listVendors = wrap(async (req, res) => {
  const data = await Vendor.find(visibleTo(req.user)).populate([...PEOPLE, { path: 'category', select: 'name' }]).sort({ createdAt: -1 }).limit(1000).lean();
  res.json({ success: true, data });
});
exports.createVendor = wrap(async (req, res) => {
  const v = readVendor(req.body);
  await noSameVendor(v);
  const doc = await Vendor.create({ ...v, category: await categoryFor(v.vendorType, req.user), createdBy: req.user._id, ...begin(req.user) });
  if (approvalOf(doc) === 'Pending') await tellApprovers('vendors', doc, req.user);
  res.status(201).json({ success: true, data: await shown('vendors', doc._id) });
});
exports.updateVendor = wrap(async (req, res) => {
  const doc = await load('vendors', req.params.id);
  if (!mayChangeRequest(req.user, doc)) throw httpError(403, 'You can only change vendors you added.');
  if (approvalOf(doc) === 'Approved' && !isApprover(req.user)) throw httpError(403, 'This vendor is approved. Ask your branch head or Admin to change it.');
  const v = readVendor(req.body);
  await noSameVendor(v, doc._id);
  await saveEdit('vendors', doc, { ...v, category: await categoryFor(v.vendorType, req.user) }, req.user);
  res.json({ success: true, data: await shown('vendors', doc._id) });
});

// Saves an edit. A rejected request changed by the service team goes back for approval.
async function saveEdit(kind, doc, fields, user) {
  const before = approvalOf(doc);
  const again = before === 'Rejected' && !isApprover(user);
  const set = again ? { ...fields, approvalStatus: 'Pending', submittedAt: new Date() } : fields;
  // Only if nobody approved or rejected it meanwhile
  const saved = await KINDS[kind].Model.findOneAndUpdate(
    { _id: doc._id, ...(before === 'Approved' ? APPROVED_ONLY : { approvalStatus: before }) },
    { $set: set, ...(again && { $unset: { decidedBy: 1, decidedAt: 1, decisionNote: 1 } }) },
    { new: true, runValidators: true },
  );
  if (!saved) throw httpError(409, 'This was approved or rejected a moment ago. Refresh and look again.');
  if (again) await tellApprovers(kind, saved, user);
}

// ── Vehicles ──────────────────────────────────────────────────────────────────
async function checkVehicle(v, user, exceptId) {
  const twin = await Vehicle.findOne({ vehicleNumber: v.vehicleNumber, ...(exceptId && { _id: { $ne: exceptId } }) }).select('approvalStatus').lean();
  if (twin) throw httpError(400, `${v.vehicleNumber} is ${waitingWord(twin)}.`);
  if (v.vendor && !(await Vendor.exists({ $and: [{ _id: v.vendor, approvalStatus: { $ne: 'Rejected' } }, visibleTo(user)] }))) throw httpError(400, 'Pick the vendor from the list.');
}

exports.listVehicles = wrap(async (req, res) => {
  const data = await Vehicle.find(visibleTo(req.user)).populate(VEHICLE_PEOPLE).sort({ createdAt: -1 }).limit(1000).lean();
  res.json({ success: true, data });
});
exports.createVehicle = wrap(async (req, res) => {
  const v = readVehicle(req.body);
  await checkVehicle(v, req.user);
  const doc = await Vehicle.create({ ...v, createdBy: req.user._id, ...begin(req.user) });
  if (approvalOf(doc) === 'Pending') await tellApprovers('vehicles', doc, req.user);
  res.status(201).json({ success: true, data: await shown('vehicles', doc._id) });
});
exports.updateVehicle = wrap(async (req, res) => {
  const doc = await load('vehicles', req.params.id);
  if (!mayChangeRequest(req.user, doc)) throw httpError(403, 'You can only change vehicles you added.');
  let fields;
  if (approvalOf(doc) === 'Approved' && !isApprover(req.user)) {
    // Day-to-day changes need no new approval; the vehicle itself stays as approved
    if (!isManager(req.user)) throw httpError(403, 'This vehicle is approved. Ask your service manager to change it.');
    if (!VEHICLE_STATUS.includes(req.body.status)) throw httpError(400, 'Pick a status from the list.');
    fields = { ...readDriver(req.body), status: req.body.status };
  } else {
    fields = readVehicle(req.body);
    await checkVehicle(fields, req.user, doc._id);
  }
  await saveEdit('vehicles', doc, fields, req.user);
  res.json({ success: true, data: await shown('vehicles', doc._id) });
});

// ── Remove ────────────────────────────────────────────────────────────────────
exports.removeVendor = wrap(async (req, res) => {
  const doc = await load('vendors', req.params.id);
  if (!mayChangeRequest(req.user, doc)) throw httpError(403, 'You can only remove vendors you added.');
  if (approvalOf(doc) === 'Approved') throw httpError(400, 'An approved vendor can\'t be removed here.');
  if (await Vehicle.exists({ vendor: doc._id })) throw httpError(400, 'A vehicle is linked to this vendor. Remove or change the vehicle first.');
  await doc.softDelete(req.user._id);
  res.json({ success: true });
});
exports.removeVehicle = wrap(async (req, res) => {
  const doc = await load('vehicles', req.params.id);
  if (!mayChangeRequest(req.user, doc)) throw httpError(403, 'You can only remove vehicles you added.');
  if (approvalOf(doc) === 'Approved') {
    if (!isManager(req.user) && !isApprover(req.user)) throw httpError(403, 'This vehicle is approved. Ask your service manager to remove it.');
    const Order = require('../../domains/orders/order.model');
    const busy = await Order.exists({ lineItems: { $elemMatch: { 'serviceWorkflow.vehicleId': doc._id, 'serviceWorkflow.status': { $nin: ['Pending Service', 'Service Completed'] } } } });
    if (busy) throw httpError(400, 'This vehicle is booked on an open job. Change that job first.');
  }
  await doc.deleteOne();
  res.json({ success: true });
});

// ── Approval ──────────────────────────────────────────────────────────────────
exports.count = wrap(async (req, res) => {
  const [vendors, vehicles] = await Promise.all([Vendor.countDocuments({ approvalStatus: 'Pending', isDeleted: { $ne: true } }), Vehicle.countDocuments({ approvalStatus: 'Pending' })]);
  res.json({ success: true, data: { vendors, vehicles, total: vendors + vehicles } });
});
exports.queue = wrap(async (req, res) => {
  const get = (kind) => Promise.all([
    KINDS[kind].Model.find({ approvalStatus: 'Pending' }).populate(KINDS[kind].people).sort({ submittedAt: 1 }).lean(),
    KINDS[kind].Model.find({ approvalStatus: { $in: ['Approved', 'Rejected'] }, decidedAt: { $ne: null } }).populate(KINDS[kind].people).sort({ decidedAt: -1 }).limit(30).lean(),
  ]);
  const [vendors, vehicles] = await Promise.all([get('vendors'), get('vehicles')]);
  res.json({ success: true, data: {
    vendors: vendors[0], vehicles: vehicles[0],
    decided: [...vendors[1].map((d) => ({ ...d, kind: 'vendors' })), ...vehicles[1].map((d) => ({ ...d, kind: 'vehicles' }))]
      .sort((a, b) => new Date(b.decidedAt) - new Date(a.decidedAt)).slice(0, 30),
  } });
});
exports.decide = wrap(async (req, res) => {
  const { kind, id, decision } = req.params;
  if (!Object.hasOwn(KINDS, kind) || !['approve', 'reject'].includes(decision)) throw httpError(404, 'Not found.');
  const doc = await load(kind, id);
  const note = String(req.body.note ?? '').trim().slice(0, 300);
  if (decision === 'reject' && note.length < 3) throw httpError(400, 'Write why, so the team can fix it.');
  if (decision === 'approve' && doc.vendor && await Vendor.exists({ _id: doc.vendor, approvalStatus: { $in: ['Pending', 'Rejected'] } })) {
    throw httpError(400, 'Approve the vendor who owns this vehicle first.');
  }
  const approvalStatus = decision === 'approve' ? 'Approved' : 'Rejected';
  const done = await KINDS[kind].Model.findOneAndUpdate(
    { _id: doc._id, approvalStatus: 'Pending' },
    { $set: { approvalStatus, decidedBy: req.user._id, decidedAt: new Date(), decisionNote: note } },
    { new: true },
  );
  if (!done) throw httpError(409, 'Someone else has already decided this one.');

  await createAuditLog({ action: `${kind === 'vendors' ? 'VENDOR' : 'VEHICLE'}_${approvalStatus.toUpperCase()}`, performedBy: req.user, newValue: { title: KINDS[kind].title(done) }, req });

  const User = require('../../domains/users/user.model');
  const asker = done.createdBy && await User.findById(done.createdBy).select('role').lean();
  if (asker) {
    const { noun, title } = KINDS[kind];
    const base = asker.role === 'SERVICE_EXEC' ? '/service/executive' : '/service/manager';
    await notify([{ recipient: asker._id, sender: req.user._id, title: `${approvalStatus}: ${title(done)}`.slice(0, 120), message: approvalStatus === 'Approved' ? `${req.user.name} approved the ${noun} "${title(done)}". You can use it now.` : `${req.user.name} rejected the ${noun} "${title(done)}": ${note}`, link: `${base}/${kind}` }]);
  }
  res.json({ success: true, message: `${KINDS[kind].title(done)} ${approvalStatus.toLowerCase()}.` });
});
