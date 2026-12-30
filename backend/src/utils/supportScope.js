// Who may send notices, to whom; and where a raised issue goes.
const User = require('../domains/users/user.model');
const Team = require('../domains/hr/team.model');
const { getAccessibleUserIds, getLeadUserIds } = require('./team.helper');
const { isTeamLead, isIntern } = require('../domains/hr/positions');

// Send to anyone in the company.
const NOTICE_FULL_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR', 'IT', 'BRANCH_HEAD'];
// Send to their own team only.
const NOTICE_TEAM_ROLES = ['SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
// See every issue in the company.
const ISSUE_ALL_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO'];

const canSendNotices = (u) => !isIntern(u) && (isTeamLead(u) || NOTICE_FULL_ROLES.includes(u?.role) || NOTICE_TEAM_ROLES.includes(u?.role));

/** null = whole company; otherwise the user ids (strings) this sender may reach, themself excluded. */
async function noticeReach(sender) {
  if (isIntern(sender)) return [];
  if (NOTICE_FULL_ROLES.includes(sender.role)) return null;
  if (isTeamLead(sender)) return (await getLeadUserIds(sender)).filter((id) => id !== String(sender._id));
  if (NOTICE_TEAM_ROLES.includes(sender.role)) {
    const ids = await getAccessibleUserIds(sender);
    return (ids || []).map(String).filter((id) => id !== String(sender._id));
  }
  return [];
}

// What the person raising an issue picks; each maps to who handles it.
const ISSUE_CATEGORIES = [
  { key: 'work', label: 'Work or my manager', hint: 'Targets, leads, orders, clients, team', handler: 'manager' },
  { key: 'hr', label: 'Leave, salary or HR', hint: 'Leave, attendance, pay, documents', handler: 'HR' },
  { key: 'it', label: 'Login, system or IT', hint: 'App not working, access, phone or laptop', handler: 'IT' },
  { key: 'accounts', label: 'Payments or accounts', hint: 'Payment entries, invoices, expenses', handler: 'ACCOUNTS' },
  { key: 'other', label: 'Something else', hint: 'Anything that does not fit above', handler: 'ADMIN' },
];

const ACTIVE = { status: { $nin: ['INACTIVE', 'SUSPENDED'] }, isDeleted: { $ne: true } };

async function firstWithRole(roles) {
  for (const role of roles) {
    // eslint-disable-next-line no-await-in-loop
    const u = await User.findOne({ role, position: { $ne: 'INTERN' }, ...ACTIVE }).select('_id name role').sort({ createdAt: 1 }).lean();
    if (u) return u;
  }
  return null;
}

/** The person's own manager: reporting manager, else the manager of a team they are in. */
async function managerOf(user) {
  const me = await User.findById(user._id).select('reportingManager').lean();
  if (me?.reportingManager) {
    const m = await User.findOne({ _id: me.reportingManager, ...ACTIVE }).select('_id name role').lean();
    if (m) return m;
  }
  const team = await Team.findOne({ isActive: true, manager: { $ne: user._id }, $or: [{ members: user._id }, { teamLeader: user._id }] }).select('manager').lean();
  if (team?.manager) {
    const m = await User.findOne({ _id: team.manager, ...ACTIVE }).select('_id name role').lean();
    if (m) return m;
  }
  return null;
}

/** { assignedTo, assignedRole, handlerLabel } for a category, raised by user. */
async function routeIssue(user, categoryKey) {
  const cat = ISSUE_CATEGORIES.find((c) => c.key === categoryKey) || ISSUE_CATEGORIES[ISSUE_CATEGORIES.length - 1];
  if (cat.handler === 'manager') {
    const m = await managerOf(user);
    if (m) return { assignedTo: m._id, assignedRole: null, person: m, team: 'Your manager' };
    const up = await firstWithRole(['BRANCH_HEAD', 'ADMIN']);
    return { assignedTo: up?._id, assignedRole: up ? null : 'ADMIN', person: up, team: 'Management' };
  }
  const person = await firstWithRole(cat.handler === 'ADMIN' ? ['ADMIN'] : [cat.handler, 'ADMIN']);
  const role = person?.role === 'ADMIN' && cat.handler !== 'ADMIN' ? 'ADMIN' : cat.handler;
  return { assignedTo: person?._id, assignedRole: role, person, team: { HR: 'HR team', IT: 'IT team', ACCOUNTS: 'Accounts team', ADMIN: 'Admin' }[role] };
}

/** Mongo filter for the issues this person handles (their inbox). */
function inboxFilter(user) {
  if (ISSUE_ALL_ROLES.includes(user.role)) return {};
  return { $or: [{ assignedTo: user._id }, { assignedRole: user.role }], raisedBy: { $ne: user._id } };
}

const canHandle = (user, issue) => ISSUE_ALL_ROLES.includes(user.role)
  || String(issue.assignedTo?._id || issue.assignedTo) === String(user._id)
  || (issue.assignedRole && issue.assignedRole === user.role);

module.exports = {
  NOTICE_FULL_ROLES, NOTICE_TEAM_ROLES, ISSUE_ALL_ROLES, ISSUE_CATEGORIES,
  canSendNotices, noticeReach, routeIssue, inboxFilter, canHandle, managerOf,
};
