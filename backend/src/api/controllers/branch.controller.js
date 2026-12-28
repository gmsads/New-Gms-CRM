// Branches and their attendance geofence. Everyone can list them; HR and management manage them.
const mongoose = require('mongoose');
const Branch = require('../../domains/hr/branch.model');
const User = require('../../domains/users/user.model');
const { createAuditLog } = require('../../guards/audit.helper');

const FIELDS = ['name', 'code', 'address', 'city', 'radiusMeters', 'startTime', 'graceMinutes', 'isActive'];

function pickBody(body) {
  const out = {};
  FIELDS.forEach((f) => { if (body[f] !== undefined) out[f] = typeof body[f] === 'string' ? body[f].trim() : body[f]; });
  if (body.location !== undefined) {
    const number = (value) => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
    const lat = number(body.location?.lat);
    const lng = number(body.location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
      throw Object.assign(new Error('Set a valid branch location.'), { statusCode: 400 });
    }
    out.location = { lat, lng };
  }
  return out;
}

const badRequest = (res, err) => {
  if (err.statusCode === 400) return res.status(400).json({ message: err.message });
  if (err.code === 11000) return res.status(409).json({ message: 'A branch with this name already exists.' });
  if (err.name === 'ValidationError') return res.status(400).json({ message: Object.values(err.errors).map((e) => e.message).join(' ') });
  return res.status(500).json({ message: err.message });
};

exports.list = async (req, res) => {
  try {
    const filter = req.query.all === '1' ? {} : { isActive: true };
    const branches = await Branch.find(filter).sort({ name: 1 }).lean();
    const counts = await User.aggregate([
      { $match: { homeBranch: { $in: branches.map((b) => b._id) }, status: { $nin: ['INACTIVE', 'SUSPENDED', 'TERMINATED'] } } },
      { $group: { _id: '$homeBranch', n: { $sum: 1 } } },
    ]);
    const n = new Map(counts.map((c) => [String(c._id), c.n]));
    const unassigned = await User.countDocuments({ homeBranch: null, status: { $nin: ['INACTIVE', 'SUSPENDED', 'TERMINATED'] }, role: { $nin: ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'VENDOR', 'AGENT'] } });
    res.json({ success: true, data: branches.map((b) => ({ ...b, people: n.get(String(b._id)) || 0 })), unassigned });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

exports.create = async (req, res) => {
  try {
    const data = pickBody(req.body);
    if (!data.location || !Number.isFinite(data.location.lat) || !Number.isFinite(data.location.lng)) {
      return res.status(400).json({ message: 'Set the branch location first.' });
    }
    const branch = await Branch.create({ ...data, createdBy: req.user._id });
    await createAuditLog({ action: 'BRANCH_CREATED', performedBy: req.user, newValue: { name: branch.name }, req }).catch(() => {});
    res.status(201).json({ success: true, data: branch });
  } catch (err) { badRequest(res, err); }
};

exports.update = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid branch.' });
    const branch = await Branch.findById(req.params.id);
    if (!branch) return res.status(404).json({ message: 'Branch not found.' });
    Object.assign(branch, pickBody(req.body));
    await branch.save();
    await createAuditLog({ action: 'BRANCH_UPDATED', performedBy: req.user, newValue: { name: branch.name }, req }).catch(() => {});
    res.json({ success: true, data: branch });
  } catch (err) { badRequest(res, err); }
};

// People list for the assign screen: everyone who checks in, with their current branch.
exports.people = async (req, res) => {
  try {
    const people = await User.find({ status: { $nin: ['INACTIVE', 'SUSPENDED', 'TERMINATED'] }, role: { $nin: ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'VENDOR', 'AGENT'] } })
      .select('name role department profileImage homeBranch').sort({ name: 1 }).limit(2000).lean();
    res.json({ success: true, data: people });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// Set (or clear, with branchId null) the home branch of the given people.
exports.assign = async (req, res) => {
  try {
    const { userIds, branchId } = req.body || {};
    if (!Array.isArray(userIds) || !userIds.length || !userIds.every((i) => mongoose.isValidObjectId(i))) return res.status(400).json({ message: 'Pick at least one person.' });
    if (branchId !== null && !mongoose.isValidObjectId(branchId)) return res.status(400).json({ message: 'Invalid branch.' });
    if (branchId && !(await Branch.exists({ _id: branchId, isActive: true }))) return res.status(404).json({ message: 'Branch not found.' });
    const r = await User.updateMany({ _id: { $in: userIds } }, { $set: { homeBranch: branchId || null } });
    await createAuditLog({ action: 'BRANCH_ASSIGNED', performedBy: req.user, newValue: { branchId, count: r.modifiedCount }, req }).catch(() => {});
    res.json({ success: true, data: { updated: r.modifiedCount } });
  } catch (err) { res.status(500).json({ message: err.message }); }
};
