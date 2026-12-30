/**
 * Promotions and role changes: the only place that changes someone's role or level.
 * Admin, CEO and MD do it at once. HR asks; an Admin, CEO, MD or the person's branch head decides.
 * The employee ID, password, clients, orders and records stay as they are. Only the role, level,
 * department and who reports to whom change.
 */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Team = require('../domains/hr/team.model');
const Branch = require('../domains/hr/branch.model');
const Approval = require('../domains/hr/approval.model');
const Promotion = require('../domains/hr/promotion.model');
const Notification = require('../domains/hr/notification.model');
const { currentLists } = require('../api/controllers/settings.controller');
const { createAuditLog } = require('../guards/audit.helper');
const { getManagedUserIds } = require('../utils/team.helper');
const { POSITIONS, TOP, DEPARTMENT_OF, titleOf, usesPosition, leadsPeople, runsTeam, nextSteps } = require('../domains/hr/positions');

const TYPE = 'PROMOTION';
const NOT_FOR_BRANCH = [...TOP, 'COO', 'BRANCH_HEAD']; // a branch head neither gives nor changes these
const WORKING = ['ACTIVE', 'PROBATION'];
const PAGE = '/promotions';
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const isAdmin = (u) => ['ADMIN', 'MD_CEO'].includes(u.role); // CEO and MD sign in as ADMIN
const id = (v) => String(v?._id || v || '');
const same = (a, b) => id(a) === id(b);
const text = (v) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');
const needed = (v, message) => { const t = text(v); if (t.length < 3) throw fail(message); return t; };
const oid = (v, message = 'Not found.', code = 404) => { if (typeof v !== 'string' || !mongoose.isValidObjectId(v)) throw fail(message, code); return v; };
const title = (u) => titleOf(u.role, u.position);
const samePost = (a, b) => a.role === b.role && (a.position || '') === (b.position || '');
const brief = (u) => ({ id: id(u), name: u.name, title: title(u), role: u.role, code: u.username || '' });
const tell = (ids, heading, message, sender, link = PAGE) => (ids.length ? Notification.insertMany(ids.map((recipient) => ({ recipient, sender, type: 'System', title: heading, message, link, priority: 'HIGH' }))) : Promise.resolve())
  .catch((e) => console.error('[Promotion] alert:', e.message));

async function personFor(value, user) {
  const p = await User.findById(oid(value, 'That employee was not found.'));
  if (!p) throw fail('That employee was not found.', 404);
  if (same(p, user)) throw fail('You cannot change your own role.', 403);
  if (TOP.includes(p.role) && !isAdmin(user)) throw fail('Only an Admin or MD/CEO can change Admin, CEO or MD accounts.', 403);
  if (p.role === 'VENDOR') throw fail('A vendor login has no role to change.');
  if (p.removedAt || !WORKING.includes(p.status)) throw fail(`${p.name} is not working now, so the role cannot be changed.`, 409);
  return p;
}

const isStep = (p, to) => nextSteps(p).some((s) => samePost(s, to));

/** Checks the whole plan against how things are now. Used when asking and again when approving. */
async function check(person, raw, user) {
  const to = { role: raw?.role, position: raw?.position || null };
  const lists = await currentLists();
  if (typeof to.role !== 'string' || !(lists.roles.includes(to.role) || isStep(person, to) || (isAdmin(user) && to.role === 'ADMIN')) || to.role === 'VENDOR') throw fail('Choose the new role from the list.');
  if (TOP.includes(to.role) && !isAdmin(user)) throw fail('Only an Admin or MD/CEO can give the Admin, CEO or MD role.', 403);
  if (usesPosition(to.role) ? !POSITIONS.includes(to.position) : to.position) throw fail(usesPosition(to.role) ? 'Choose the level.' : 'This role has no levels.');
  if (samePost(person, to)) throw fail(`${person.name} is already ${title(person)}.`);

  const department = typeof raw.department === 'string' ? raw.department.trim() : '';
  if (department && department !== person.department && !lists.departments.includes(department)) throw fail('Choose the department from the list.');

  let boss = null;
  if (raw.reportsTo) {
    boss = await User.findById(oid(raw.reportsTo, 'Pick who they report to from the list.', 400)).select('name role position status removedAt reportingManager').lean();
    if (!boss || boss.removedAt || !WORKING.includes(boss.status)) throw fail('The person they would report to is not working now. Pick someone else.', 409);
    if (same(boss, person)) throw fail('A person cannot report to themselves.');
    if (!leadsPeople(boss)) throw fail(`${boss.name} is ${title(boss)} and has no team. Pick a manager.`);
  }

  // Everyone above the new manager. None of them, nor the person, may end up below.
  const above = new Set();
  for (let up = boss, hops = 0; up && hops < 25; hops += 1) {
    if (same(up, person)) throw fail(`${boss.name} already reports to ${person.name}, so this would make a loop.`);
    above.add(id(up));
    up = up.reportingManager ? await User.findById(up.reportingManager).select('reportingManager').lean() : null;
  }

  const asked = Array.isArray(raw.reports) ? [...new Set(raw.reports.map((r) => oid(id(r), 'Pick the team from the list.', 400)))] : [];
  let reports = [];
  if (asked.length) {
    if (!runsTeam(to)) throw fail(`${titleOf(to.role, to.position)} has no team, so nobody can report to them.`);
    reports = await User.find({ _id: { $in: asked } }).select('name role position status removedAt').lean();
    const bad = reports.length !== asked.length ? 'Someone in the team' : reports.find((r) => r.removedAt || !WORKING.includes(r.status))?.name;
    if (bad) throw fail(`${bad} is not working now. Take them out of the team.`, 409);
    const wrong = reports.find((r) => same(r, person) || above.has(id(r)) || TOP.includes(r.role) || r.role === 'VENDOR');
    if (wrong) throw fail(`${wrong.name} cannot report to ${person.name}.`);
    if (user.role === 'HR' && reports.some((r) => same(r, user))) throw fail('Ask an Admin to change who you report to.', 403);
  }

  let branch = null;
  if (raw.branch) {
    branch = await Branch.findById(oid(raw.branch, 'Pick the branch from the list.', 400)).select('name').lean();
    if (!branch) throw fail('That branch no longer exists. Pick another.', 409);
  }
  if (to.role === 'BRANCH_HEAD' && !branch && !person.homeBranch) throw fail('Choose the branch they will head.');

  const team = await teamOf(person._id);
  if (!runsTeam(to) && !leadsPeople(to) && team.length && !boss) throw fail(`${team.length} ${team.length === 1 ? 'person reports' : 'people report'} to ${person.name}. Choose who ${person.name} reports to, because the team moves to that manager.`);
  return { to, department, boss, reports, branch, team, kind: isStep(person, to) ? 'PROMOTION' : 'ROLE_CHANGE' };
}

/** Working people who report to someone, by reporting manager or as members of a team they run. */
async function teamOf(manager) {
  const teams = await Team.find({ manager, isActive: true }).select('members').lean();
  return User.find({ _id: { $ne: manager }, status: { $in: WORKING }, removedAt: null, $or: [{ reportingManager: manager }, { _id: { $in: teams.flatMap((t) => t.members || []) } }] }).select('name role position username').sort({ name: 1 }).lean();
}

/** Puts people in the manager's team. Dashboards and order lists read the team, not the reporting line. */
async function joinTeam(manager, department, people, actor) {
  if (!people.length || !runsTeam(manager)) return;
  const team = await Team.findOneAndUpdate({ manager: manager._id, isActive: true }, { $addToSet: { members: { $each: people } } }, { sort: { createdAt: 1 }, new: true });
  if (!team) await Team.create({ name: `${manager.name}'s team`, department: department || 'Sales', manager: manager._id, members: people, createdBy: actor._id });
}

/** The manager and everyone above them, nearest first. */
async function chainOf(boss) {
  const chain = []; let up = boss;
  for (let hops = 0; up && hops < 25; hops += 1) { chain.push(up._id); up = up.reportingManager ? await User.findById(up.reportingManager).select('reportingManager').lean() : null; }
  return chain;
}

/** After 'Reports to' changes on its own: out of the old manager's team and into the new one's. */
exports.followManager = async (person, bossId, actor) => {
  const boss = bossId ? await User.findById(bossId).select('name role position department reportingManager').lean() : null;
  const keep = [person._id, ...await chainOf(boss)];
  await Team.updateMany({ isActive: true, manager: { $nin: keep }, members: person._id }, { $pull: { members: person._id } });
  await Team.updateMany({ isActive: true, manager: { $nin: keep }, teamLeader: person._id }, { $unset: { teamLeader: 1 } });
  if (boss) await joinTeam(boss, boss.department, [person._id], actor);
};

async function apply(person, plan, reason, user, req, approval) {
  const { to, boss, reports, branch, kind, team } = plan;
  const was = { role: person.role, position: person.position || null, department: person.department, reportingManager: person.reportingManager || null };
  const before = title(person);
  const after = titleOf(to.role, to.position);
  person.set({ role: to.role, position: to.position || undefined, department: plan.department || person.department, reportingManager: boss?._id || null, lastModifiedBy: user._id });
  if (branch) person.homeBranch = branch._id;
  // An intern who moves up is staff now. Payroll and letters read the work type.
  if (person.employmentType === 'INTERN' && to.position !== 'INTERN') person.employmentType = 'FULL_TIME';
  if (to.position === 'INTERN') person.employmentType = 'INTERN';
  await person.save();

  // Their own place: out of teams run by anyone but the new manager, and into the new manager's team.
  await Team.updateMany({ isActive: true, manager: { $nin: [person._id, ...(boss ? [boss._id] : [])] }, members: person._id }, { $pull: { members: person._id } });
  await Team.updateMany({ isActive: true, manager: { $nin: [person._id, ...(boss ? [boss._id] : [])] }, teamLeader: person._id }, { $unset: { teamLeader: 1 } });
  if (boss) await joinTeam(boss, person.department, [person._id], user);

  if (runsTeam(person) && reports.length) {
    const ids = reports.map((r) => r._id);
    // The old manager stops seeing them, unless that manager is above the new one.
    const chain = [person._id, ...await chainOf(boss)];
    await Team.updateMany({ isActive: true, manager: { $nin: chain }, members: { $in: ids } }, { $pull: { members: { $in: ids } } });
    await User.updateMany({ _id: { $in: ids } }, { $set: { reportingManager: person._id } });
    await joinTeam(person, person.department, ids, user);
  } else if (!leadsPeople(person) && team.length) {
    // No longer a manager: the team goes to the manager above.
    await User.updateMany({ reportingManager: person._id }, { $set: { reportingManager: boss._id } });
    await Team.updateMany({ manager: person._id }, { $set: { manager: boss._id }, $addToSet: { members: person._id } });
  }

  await Promotion.create({
    employee: person._id, promotedBy: user._id, askedBy: approval?.initiatedBy, kind, reason,
    previousRole: was.role, newRole: to.role, previousPosition: was.position || undefined, newPosition: to.position || undefined,
    previousReportingManager: was.reportingManager || undefined, newReportingManager: boss?._id, previousDepartment: was.department, newDepartment: person.department,
    reports: reports.map((r) => r._id),
  });
  await createAuditLog({
    action: kind === 'PROMOTION' ? 'EMPLOYEE_PROMOTED' : 'ROLE_CHANGED', performedBy: user, targetEmployee: person, previousValue: was,
    newValue: { role: to.role, position: to.position, department: person.department, reportingManager: boss?._id || null, reports: reports.map((r) => r._id) },
    changedFields: ['role'], req, notes: reason, relatedApproval: approval?._id,
  });
  await tell([person._id], kind === 'PROMOTION' ? `Congratulations, you are now ${after}` : `Your role is now ${after}`, boss ? `You report to ${boss.name}.` : 'Your new screens are ready.', user._id, '/');
  await tell(reports.map((r) => r._id), `You now report to ${person.name}`, `${person.name} is ${after}.`, user._id, '/');
  return { done: true, name: person.name, kind, from: before, to: after };
}

const describe = async (person, plan) => ({
  role: plan.to.role, position: plan.to.position, department: plan.department || person.department || '', reportsTo: plan.boss ? id(plan.boss) : null,
  reports: plan.reports.map(id), branch: plan.branch ? id(plan.branch) : null, kind: plan.kind,
});

/** Admin changes it now; HR sends a request. */
exports.ask = async (body, user, req) => {
  const person = await personFor(body?.employee, user);
  const plan = await check(person, body, user);
  const reason = needed(body?.reason, 'Write the reason.');
  if (isAdmin(user)) {
    const r = await apply(person, plan, reason, user, req);
    const open = await Approval.findOneAndUpdate({ type: TYPE, targetEmployee: person._id, status: 'PENDING' }, { $set: { status: 'CANCELLED', reviewedBy: user._id, reviewedAt: new Date(), adminNotes: `${user.name} made ${person.name} ${r.to} directly.` } }).lean();
    if (open) await tell([open.initiatedBy], `${person.name} is now ${r.to}`, `${user.name} changed the role directly, so your request is closed.`, user._id);
    return r;
  }
  let doc;
  try {
    if (await Approval.exists({ type: TYPE, targetEmployee: person._id, status: 'PENDING' })) throw Object.assign(new Error(), { code: 11000 });
    doc = await Approval.create({ type: TYPE, targetEmployee: person._id, initiatedBy: user._id, previousValue: { role: person.role, position: person.position || null }, newValue: await describe(person, plan), hrNotes: reason, priority: 'HIGH' });
  } catch (e) {
    if (e.code === 11000) throw fail(`A request for ${person.name} is already waiting.`, 409);
    throw e;
  }
  const people = await User.find({ role: { $in: [...TOP, 'BRANCH_HEAD'] }, status: { $in: WORKING }, removedAt: null }).select('name role homeBranch').lean();
  const may = await Promise.all(people.map((p) => mayDecide(TOP.includes(p.role) ? { ...p, role: 'ADMIN' } : p, person, plan.to.role)));
  const after = titleOf(plan.to.role, plan.to.position);
  await tell(people.filter((p, i) => may[i]).map((p) => p._id), plan.kind === 'PROMOTION' ? `Promote ${person.name}?` : `Change ${person.name}'s role?`, `${user.name} asks to make them ${after}. Reason: ${reason}`, user._id);
  await createAuditLog({ action: 'PROMOTION_REQUESTED', performedBy: user, targetEmployee: person, newValue: doc.newValue, req, notes: reason, relatedApproval: doc._id });
  return { done: false, name: person.name, kind: plan.kind, to: after, request: doc._id };
};

async function mayDecide(user, person, newRole, managed) {
  if (!person || same(user, person)) return false;
  if (isAdmin(user)) return true;
  if (user.role !== 'BRANCH_HEAD' || NOT_FOR_BRANCH.includes(person.role) || NOT_FOR_BRANCH.includes(newRole)) return false;
  return (managed || await getManagedUserIds(user) || []).includes(id(person));
}

const PERSON = 'name role position department username status profileImage homeBranch dateOfJoining removedAt';
async function visible(user, filter, limit) {
  const rows = (await Approval.find({ type: TYPE, ...filter }).sort({ updatedAt: -1 }).limit(limit)
    .populate({ path: 'targetEmployee', select: PERSON, populate: { path: 'homeBranch', select: 'name' } }).populate('initiatedBy', 'name').populate('reviewedBy', 'name').lean()).filter((a) => a.targetEmployee);
  if (user.role !== 'BRANCH_HEAD') return rows; // Admin and HR see every request
  const managed = await getManagedUserIds(user);
  const ok = await Promise.all(rows.map((a) => mayDecide(user, a.targetEmployee, a.newValue?.role, managed)));
  return rows.filter((a, i) => ok[i]);
}

exports.list = async (user) => {
  const [waiting, decided] = await Promise.all([visible(user, { status: 'PENDING' }, 200), visible(user, { status: { $ne: 'PENDING' } }, 50)]);
  const all = [...waiting, ...decided];
  const names = new Map((await User.find({ _id: { $in: all.flatMap((a) => [a.newValue?.reportsTo, ...(a.newValue?.reports || [])]).filter(Boolean) } }).select('name').lean()).map((u) => [id(u), u.name]));
  const show = (a) => ({
    id: a._id, status: a.status, kind: a.newValue?.kind, reason: a.hrNotes || '', note: a.adminNotes || '', askedAt: a.createdAt, decidedAt: a.reviewedAt || null,
    askedBy: a.initiatedBy?.name || '', decidedBy: a.reviewedBy?.name || '',
    from: titleOf(a.previousValue?.role, a.previousValue?.position), to: titleOf(a.newValue?.role, a.newValue?.position), department: a.newValue?.department || '',
    reportsTo: names.get(a.newValue?.reportsTo) || '', reports: (a.newValue?.reports || []).map((r) => names.get(r)).filter(Boolean),
    person: { ...brief(a.targetEmployee), department: a.targetEmployee.department || '', photo: a.targetEmployee.profileImage || '', branch: a.targetEmployee.homeBranch?.name || '' },
    canDecide: a.status === 'PENDING' && user.role !== 'HR' && !same(a.targetEmployee, user) && !same(a.initiatedBy, user), canCancel: a.status === 'PENDING' && user.role === 'HR',
  });
  return { waiting: waiting.map(show), decided: decided.map(show) };
};
exports.count = async (user) => (await visible(user, { status: 'PENDING' }, 200)).length;
exports.pendingFor = async (employee) => {
  const a = await Approval.findOne({ type: TYPE, targetEmployee: employee, status: 'PENDING' }).populate('initiatedBy', 'name').lean();
  return a ? { id: a._id, by: a.initiatedBy?.name || '', at: a.createdAt, to: titleOf(a.newValue?.role, a.newValue?.position) } : null;
};

/** Everything the Promote form needs for one person. */
exports.options = async (employee, user) => {
  const p = await personFor(employee, user);
  const [lists, people, branches, team, open, inTeam] = await Promise.all([
    currentLists(), User.find({ status: { $in: WORKING }, removedAt: null, role: { $ne: 'VENDOR' }, _id: { $ne: p._id } }).select('name role position username reportingManager').sort({ name: 1 }).lean(),
    Branch.find({}).select('name isActive').sort({ name: 1 }).lean(), teamOf(p._id), exports.pendingFor(p._id),
    Team.findOne({ isActive: true, members: p._id, manager: { $ne: p._id } }).select('manager').lean(),
  ]);
  const allowed = (role) => role !== 'VENDOR' && (isAdmin(user) || !TOP.includes(role));
  const post = ({ role, position }) => ({ role, position: position || null, title: titleOf(role, position), team: runsTeam({ role, position }), leads: leadsPeople({ role, position }), department: DEPARTMENT_OF[role] || '' });
  const steps = nextSteps(p).filter((s) => allowed(s.role)).map(post);
  const others = lists.roles.filter(allowed).flatMap((role) => (usesPosition(role) ? POSITIONS.map((position) => post({ role, position })) : [post({ role })]))
    .filter((o) => !samePost(o, p) && !steps.some((s) => samePost(s, o)));
  return {
    person: { ...brief(p), position: p.position || null, department: p.department || '', reportsTo: id(p.reportingManager || inTeam?.manager), branch: p.homeBranch ? id(p.homeBranch) : '' },
    steps, others, departments: lists.departments, branches: branches.filter((b) => b.isActive !== false).map((b) => ({ id: id(b), name: b.name })),
    managers: people.filter(leadsPeople).map(brief), staff: people.filter((u) => !TOP.includes(u.role)).map((u) => ({ ...brief(u), reportsTo: u.reportingManager ? id(u.reportingManager) : '' })),
    team: team.map(brief), direct: isAdmin(user), waiting: open,
  };
};

const load = async (value) => {
  const a = await Approval.findOne({ _id: oid(value), type: TYPE });
  if (!a) throw fail('That request was not found.', 404);
  return a;
};
// Only the first decision counts, even when two people press at once.
const claim = async (a, set) => {
  if (!await Approval.findOneAndUpdate({ _id: a._id, status: 'PENDING' }, { $set: set })) throw fail('This request was already decided.', 409);
};

exports.decide = async (value, decision, body, user, req) => {
  const a = await load(value);
  const person = await User.findById(a.targetEmployee);
  if (!person) throw fail('That employee was not found.', 404);
  if (same(a.initiatedBy, user) || !await mayDecide(user, person, a.newValue?.role)) throw fail('You cannot decide this request.', 403);
  const yes = decision === 'approve';
  const note = yes ? text(body?.note) : needed(body?.note, 'Write why you are not approving it.');
  let plan;
  if (yes && a.status === 'PENDING') {
    if (person.removedAt || !WORKING.includes(person.status)) throw fail(`${person.name} is not working now. Turn this request down instead.`, 409);
    if (!samePost(person, a.previousValue || {})) throw fail(`${person.name} is now ${title(person)}, so this request is out of date. Turn it down and ask HR to send a new one.`, 409);
    plan = await check(person, a.newValue, user);
    if (!isAdmin(user) && plan.reports.length) {
      const managed = await getManagedUserIds(user);
      if (plan.reports.some((x) => !managed.includes(id(x)))) throw fail('Some of the new team are outside your branch, so an Admin has to approve this.', 403);
    }
  }
  await claim(a, { status: yes ? 'APPROVED' : 'REJECTED', reviewedBy: user._id, reviewedAt: new Date(), adminNotes: note });
  const to = titleOf(a.newValue.role, a.newValue.position);
  let r = { done: false, name: person.name, to };
  if (yes) {
    try { r = await apply(person, plan, a.hrNotes, user, req, a); } catch (e) {
      await Approval.updateOne({ _id: a._id }, { $set: { status: 'PENDING' }, $unset: { reviewedBy: 1, reviewedAt: 1, adminNotes: 1 } });
      throw e;
    }
  } else await createAuditLog({ action: 'PROMOTION_REJECTED', performedBy: user, targetEmployee: person, req, notes: note, relatedApproval: a._id });
  await tell([a.initiatedBy], yes ? `${person.name} is now ${to}` : `${person.name} was not made ${to}`, yes ? `${user.name} approved your request.` : `${user.name} did not approve it: ${note}`, user._id);
  return r;
};

exports.cancel = async (value, user, req) => {
  const a = await load(value);
  await claim(a, { status: 'CANCELLED', reviewedBy: user._id, reviewedAt: new Date() });
  await createAuditLog({ action: 'PROMOTION_CANCELLED', performedBy: user, targetEmployee: a.targetEmployee, req, relatedApproval: a._id });
  return { cancelled: true };
};

exports.history = (employee) => Promotion.find({ employee: oid(employee) }).populate('promotedBy', 'name role').populate('newReportingManager', 'name role').sort({ createdAt: -1 });
