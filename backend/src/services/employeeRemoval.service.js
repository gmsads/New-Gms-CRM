/**
 * Deleting an employee.
 * Admin, CEO and MD delete directly. HR asks; an Admin, CEO, MD or the person's branch head decides.
 * A deleted person is marked, not erased: the login is off and they leave the staff lists, while their
 * name stays on old orders, payments and payslips. (isDeleted would blank the name everywhere.)
 */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Approval = require('../domains/hr/approval.model');
const Notification = require('../domains/hr/notification.model');
const staffExit = require('./staffExit.service');
const handover = require('./handover.service');
const { createAuditLog } = require('../guards/audit.helper');
const { getManagedUserIds } = require('../utils/team.helper');
const { istKey } = require('./payrollCalc');

const TYPE = 'EMPLOYEE_DELETE';
const TOP = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const NOT_FOR_BRANCH = [...TOP, 'COO', 'BRANCH_HEAD']; // a branch head does not decide about these
const WORKING = ['ACTIVE', 'PROBATION'];
const PAGE = '/employee-deletes';
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const isAdmin = (u) => ['ADMIN', 'MD_CEO'].includes(u.role); // CEO and MD sign in as ADMIN
const same = (a, b) => String(a?._id || a || '') === String(b?._id || b || '');
const text = (v) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');
const needed = (v, message) => { const t = text(v); if (t.length < 3) throw fail(message); return t; };
const oid = (id) => { if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) throw fail('Not found.', 404); return id; };
const tell = (ids, title, message, sender) => (ids.length ? Notification.insertMany(ids.map((recipient) => ({ recipient, sender, type: 'System', title, message, link: PAGE, priority: 'HIGH' }))) : Promise.resolve())
  .catch((e) => console.error('[Delete employee] alert:', e.message));

async function personFor(id, user) {
  const p = await User.findById(oid(id));
  if (!p) throw fail('That employee was not found.', 404);
  if (TOP.includes(p.role) && !isAdmin(user)) throw fail('Only an Admin or MD/CEO can delete Admin, CEO or MD accounts.', 403);
  if (same(p, user)) throw fail('You cannot delete yourself.');
  if (p.removedAt) throw fail(`${p.name} is already deleted.`, 409);
  return p;
}

async function remove(person, reason, user, req, approval) {
  // Someone who already left keeps their leaving date and finished exit: only the mark is added.
  const left = person.status === 'INACTIVE' && person.inactiveReason !== 'SUSPENDED';
  const r = left ? { before: person.status, moved: 0, problem: '' }
    : await staffExit.changeStatus(person, { status: 'INACTIVE', inactiveReason: 'OTHER', reason, lastDay: istKey(new Date()) }, user);
  person.set({ removedAt: new Date(), removedBy: user._id, removeReason: reason, lastModifiedBy: user._id });
  await person.save();
  await createAuditLog({ action: 'EMPLOYEE_DELETED', performedBy: user, targetEmployee: person, previousValue: { status: r.before }, newValue: { status: 'INACTIVE', workMoved: r.moved }, req, notes: reason, relatedApproval: approval });
  return { moved: r.moved, manager: r.manager || null, problem: r.problem };
}

/** Admin deletes now; HR sends a request. */
exports.ask = async (body, user, req) => {
  const person = await personFor(body?.employee, user);
  const reason = needed(body?.reason, 'Write why this employee should be deleted.');
  if (isAdmin(user)) {
    const r = await remove(person, reason, user, req);
    const open = await Approval.findOneAndUpdate({ type: TYPE, targetEmployee: person._id, status: 'PENDING' }, { $set: { status: 'APPROVED', reviewedBy: user._id, reviewedAt: new Date() } }).lean();
    if (open) await tell([open.initiatedBy], `${person.name} was deleted`, `${user.name} approved your request.`, user._id);
    return { deleted: true, name: person.name, ...r };
  }
  let doc;
  try {
    if (await Approval.exists({ type: TYPE, targetEmployee: person._id, status: 'PENDING' })) throw Object.assign(new Error(), { code: 11000 });
    doc = await Approval.create({ type: TYPE, targetEmployee: person._id, initiatedBy: user._id, previousValue: { status: person.status }, newValue: { deleted: true }, hrNotes: reason, priority: 'HIGH' });
  } catch (e) {
    if (e.code === 11000) throw fail(`A request to delete ${person.name} is already waiting.`, 409);
    throw e;
  }
  const people = await User.find({ role: { $in: [...TOP, 'BRANCH_HEAD'] }, status: { $in: WORKING } }).select('name role homeBranch').lean();
  const may = await Promise.all(people.map((p) => mayDecide(TOP.includes(p.role) ? { ...p, role: 'ADMIN' } : p, person)));
  await tell(people.filter((p, i) => may[i]).map((p) => p._id), `Delete ${person.name}?`, `${user.name} asks to delete this employee. Reason: ${reason}`, user._id);
  await createAuditLog({ action: 'EMPLOYEE_DELETE_REQUESTED', performedBy: user, targetEmployee: person, req, notes: reason, relatedApproval: doc._id });
  return { deleted: false, name: person.name, request: doc._id };
};

async function mayDecide(user, person, managed) {
  if (!person || same(user, person)) return false;
  if (isAdmin(user)) return true;
  if (user.role !== 'BRANCH_HEAD' || NOT_FOR_BRANCH.includes(person.role)) return false;
  return (managed || await getManagedUserIds(user) || []).includes(String(person._id));
}

const PERSON = 'name role department username status profileImage homeBranch dateOfJoining removedAt';
const show = (a, extra = {}) => ({
  id: a._id, status: a.status, reason: a.hrNotes || '', note: a.adminNotes || '', askedAt: a.createdAt, decidedAt: a.reviewedAt || null,
  askedBy: a.initiatedBy ? { id: a.initiatedBy._id, name: a.initiatedBy.name } : null, decidedBy: a.reviewedBy?.name || '',
  person: { id: a.targetEmployee._id, name: a.targetEmployee.name, role: a.targetEmployee.role, department: a.targetEmployee.department || '', code: a.targetEmployee.username || '', photo: a.targetEmployee.profileImage || '', branch: a.targetEmployee.homeBranch?.name || '', joined: a.targetEmployee.dateOfJoining || null, working: WORKING.includes(a.targetEmployee.status) }, ...extra,
});

async function visible(user, filter, limit) {
  const rows = (await Approval.find({ type: TYPE, ...filter }).sort({ updatedAt: -1 }).limit(limit)
    .populate({ path: 'targetEmployee', select: PERSON, populate: { path: 'homeBranch', select: 'name' } }).populate('initiatedBy', 'name').populate('reviewedBy', 'name').lean()).filter((a) => a.targetEmployee);
  if (user.role !== 'BRANCH_HEAD') return rows; // Admin and HR see every request
  const managed = await getManagedUserIds(user);
  const ok = await Promise.all(rows.map((a) => mayDecide(user, a.targetEmployee, managed)));
  return rows.filter((a, i) => ok[i]);
}

exports.list = async (user) => {
  const [waiting, decided] = await Promise.all([visible(user, { status: 'PENDING' }, 200), visible(user, { status: { $ne: 'PENDING' } }, 50)]);
  const work = await Promise.all(waiting.map((a) => handover.openCount(a.targetEmployee._id).catch(() => null)));
  const decides = user.role !== 'HR';
  return {
    waiting: waiting.map((a, i) => show(a, { openWork: work[i], canDecide: decides && !same(a.targetEmployee, user) && !same(a.initiatedBy, user), canCancel: user.role === 'HR' })),
    decided: decided.map((a) => show(a)),
  };
};
exports.count = async (user) => (await visible(user, { status: 'PENDING' }, 200)).length;
exports.pendingFor = async (employee) => {
  const a = await Approval.findOne({ type: TYPE, targetEmployee: employee, status: 'PENDING' }).populate('initiatedBy', 'name').lean();
  return a ? { id: a._id, by: a.initiatedBy?.name || '', at: a.createdAt } : null;
};

const load = async (id) => {
  const a = await Approval.findOne({ _id: oid(id), type: TYPE });
  if (!a) throw fail('That request was not found.', 404);
  return a;
};
// Only the first decision counts, even when two people press at once.
const claim = async (a, set) => {
  const won = await Approval.findOneAndUpdate({ _id: a._id, status: 'PENDING' }, { $set: set }, { new: true });
  if (!won) throw fail('This request was already decided.', 409);
};

exports.decide = async (id, decision, body, user, req) => {
  const a = await load(id);
  const person = await User.findById(a.targetEmployee);
  if (!person) throw fail('That employee was not found.', 404);
  if (same(a.initiatedBy, user) || !await mayDecide(user, person)) throw fail('You cannot decide this request.', 403);
  const yes = decision === 'approve';
  const note = yes ? text(body?.note) : needed(body?.note, 'Write why you are not approving it.');
  await claim(a, { status: yes ? 'APPROVED' : 'REJECTED', reviewedBy: user._id, reviewedAt: new Date(), adminNotes: note });
  let r = {};
  if (yes && !person.removedAt) {
    try { r = await remove(person, a.hrNotes, user, req, a._id); } catch (e) {
      await Approval.updateOne({ _id: a._id }, { $set: { status: 'PENDING' }, $unset: { reviewedBy: 1, reviewedAt: 1, adminNotes: 1 } });
      throw e;
    }
  }
  if (!yes) await createAuditLog({ action: 'EMPLOYEE_DELETE_REJECTED', performedBy: user, targetEmployee: person, req, notes: note, relatedApproval: a._id });
  await tell([a.initiatedBy], yes ? `${person.name} was deleted` : `${person.name} was not deleted`, yes ? `${user.name} approved your request.` : `${user.name} did not approve it: ${note}`, user._id);
  return { deleted: yes, name: person.name, ...r };
};

exports.cancel = async (id, user, req) => {
  const a = await load(id);
  await claim(a, { status: 'CANCELLED', reviewedBy: user._id, reviewedAt: new Date() });
  await createAuditLog({ action: 'EMPLOYEE_DELETE_CANCELLED', performedBy: user, targetEmployee: a.targetEmployee, req, relatedApproval: a._id });
  return { cancelled: true };
};

/** Back in the staff lists as someone who left. The login stays off until they are made active. */
exports.restore = async (employee, user, req) => {
  const p = await User.findById(oid(employee));
  if (!p) throw fail('That employee was not found.', 404);
  if (!p.removedAt) throw fail(`${p.name} is not deleted.`, 409);
  p.set({ removedAt: undefined, removedBy: undefined, removeReason: undefined, lastModifiedBy: user._id });
  await p.save();
  await createAuditLog({ action: 'EMPLOYEE_RESTORED', performedBy: user, targetEmployee: p, req });
  return { name: p.name };
};
