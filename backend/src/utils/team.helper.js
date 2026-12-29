const Team = require('../domains/hr/team.model');
const mongoose = require('mongoose');

/**
 * Returns an array of accessible user IDs for the given user.
 * - If Admin/MD_CEO/BranchHead/HR: returns null (meaning full access, no filter needed)
 * - If Manager/Team Leader: returns array containing their own ID + all team members' IDs
 * - If standard Executive: returns array containing just their own ID
 * 
 * @param {Object} user - The req.user object
 * @returns {Array<String>|null} Array of string IDs or null for unrestricted
 */
exports.getAccessibleUserIds = async (user) => {
  if (!user || !user.role) return null;

  const fullAccessRoles = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'HR', 'ACCOUNTS', 'IT'];
  if (fullAccessRoles.includes(user.role)) {
    return null; // No filtering needed
  }

  const managerRoles = [
    'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 
    'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'
  ];
  
  if (managerRoles.includes(user.role) || user.role.includes('EXEC')) {
    // Check if they manage or lead any teams
    const teams = await Team.find({ 
      $or: [
        { manager: user._id },
        { teamLeader: user._id }
      ],
      isActive: true 
    }).lean();
    
    const userIds = [user._id.toString()];
    
    teams.forEach(t => {
      if (t.manager) userIds.push(t.manager.toString());
      if (t.teamLeader) userIds.push(t.teamLeader.toString());
      if (t.members && Array.isArray(t.members)) {
        t.members.forEach(m => userIds.push(m.toString()));
      }
    });
    
    // Deduplicate
    return [...new Set(userIds)];
  }

  // Fallback for anyone else not strictly defined
  return [user._id.toString()];
};


/**
 * People a user looks after: their team (getAccessibleUserIds), anyone who reports to them
 * directly, and for a branch head everyone based at their branch. Executives get only
 * themselves. null means everyone (full-access roles).
 */
exports.getManagedUserIds = async (user) => {
  const SELF_ONLY = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'AGENT'];
  if (SELF_ONLY.includes(user.role)) return [String(user._id)];
  const ids = await exports.getAccessibleUserIds(user);
  if (!ids) return null;
  const User = require('../domains/users/user.model');
  const or = [{ reportingManager: user._id }];
  if (user.role === 'BRANCH_HEAD' && user.homeBranch) or.push({ homeBranch: user.homeBranch });
  const more = await User.find({ $or: or }).select('_id').lean();
  return [...new Set([...ids.map(String), ...more.map((r) => String(r._id))])];
};

/**
 * Whose clients a user may open: their team, and for a branch head everyone based at their
 * branch, people who have left included, so their clients don't disappear. null means everyone.
 */
exports.getClientUserIds = async (user) => {
  const ids = await exports.getAccessibleUserIds(user);
  if (!ids || user.role !== 'BRANCH_HEAD' || !user.homeBranch) return ids;
  const User = require('../domains/users/user.model');
  const staff = await User.find({ homeBranch: user.homeBranch._id || user.homeBranch, isDeleted: { $in: [true, false, null] } })
    .setOptions({ includeDeleted: true }).select('_id').lean();
  return [...new Set([...ids.map(String), ...staff.map((s) => String(s._id))])];
};
