// Who may see whose performance numbers.
//   Management (ADMIN, MD_CEO, CEO, COO, HR): everyone.
//   Managers: themselves and the members of teams they manage or lead.
//   Everyone else (executives included, even team leaders): only themselves.
const { getAccessibleUserIds, getLeadUserIds } = require('./team.helper');
const { isTeamLead } = require('../domains/hr/positions');

const PERFORMANCE_FULL_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR'];
const PERFORMANCE_MANAGER_ROLES = [
  'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER',
  'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER',
];

/** null = everyone; otherwise the list of user ids (strings) the viewer may see. */
async function performanceUserIds(viewer) {
  if (!viewer?.role) return [];
  if (PERFORMANCE_FULL_ROLES.includes(viewer.role)) return null;
  if (PERFORMANCE_MANAGER_ROLES.includes(viewer.role)) {
    const ids = await getAccessibleUserIds(viewer);
    return ids === null ? null : ids.map(String);
  }
  if (isTeamLead(viewer)) return getLeadUserIds(viewer);
  return [String(viewer._id)];
}

async function canViewPerformance(viewer, targetId) {
  if (!viewer || !targetId) return false;
  if (String(viewer._id) === String(targetId)) return true;
  const ids = await performanceUserIds(viewer);
  return ids === null || ids.includes(String(targetId));
}

module.exports = { performanceUserIds, canViewPerformance, PERFORMANCE_FULL_ROLES, PERFORMANCE_MANAGER_ROLES };
