/**
 * Whose calls and recordings a person may see: null = everyone, else a list of ids.
 * The owner's roles see everyone, managers their own team, and everybody else only themselves.
 * HR, Accounts and IT see all records elsewhere in the CRM, but not other people's calls.
 */
const Team = require('../domains/hr/team.model');
const { getManagedUserIds } = require('./team.helper');

const EVERYONE = ['ADMIN', 'MD_CEO', 'MD', 'CEO', 'COO'];
const MANAGERS = ['BRANCH_HEAD', 'BRANCH_MANAGER', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];

exports.seesAll = (user) => EVERYONE.includes(user.role);
exports.managesCalls = (user) => EVERYONE.includes(user.role) || MANAGERS.includes(user.role);
exports.callScope = async (user) => {
  if (EVERYONE.includes(user.role)) return null;
  const me = String(user._id);
  if (!MANAGERS.includes(user.role)) return [me];
  const ids = new Set((await getManagedUserIds(user) || []).map(String));
  // Leading a team under another manager does not open that manager's calls.
  const led = await Team.find({ teamLeader: user._id, isActive: true }).select('manager').lean();
  const above = led.map((t) => String(t.manager)).filter((id) => id !== me);
  if (user.reportingManager) above.push(String(user.reportingManager._id || user.reportingManager));
  above.forEach((id) => ids.delete(id));
  return [...ids.add(me)];
};
/** Adds the limit to a query. A missed client call belongs to the people it rang. */
exports.limitCalls = (query, ids) => (ids ? { $and: [query, { $or: [{ callerId: { $in: ids } }, { callerId: null, offeredTo: { $in: ids } }] }] } : query);
