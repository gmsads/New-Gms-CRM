const Lead = require('../models/lead.model');
const LeadAssignment = require('../models/leadAssignment.model');
const User = require('../../users/user.model');
const { AVAILABLE, canTakeWork } = require('../../../utils/available');
const { getManagedUserIds } = require('../../../utils/team.helper');

const { onLeave } = require('../../../utils/onLeave');

/** Shared-out leads skip people who are on leave today. */
const atWork = async (people) => { const away = await onLeave(people.map((p) => p._id)); return people.filter((p) => !away.has(String(p._id))); };

const fail = (message) => Object.assign(new Error(message), { statusCode: 400 });
/** Who this person may give leads to: Admin, MD and COO anyone, a manager their own team, everyone else only themselves. */
const FULL = ['ADMIN', 'MD_CEO', 'COO'];
async function within(actor) {
  if (FULL.includes(actor?.role)) return {};
  const ids = await getManagedUserIds(actor);
  return { _id: { $in: ids || [actor._id] } };
}

/**
 * DistributionService
 * Handles import distribution algorithms, On-Demand batching, and AST rule evaluation.
 */
class DistributionService {
  /**
   * distributeImportedLeads
   * Handles 4 Import Distribution Modes
   */
  async distributeImportedLeads({ leadIds, method, singleUserId, selectedUserIds, employeeNameMap, actor }) {
    if (!leadIds || leadIds.length === 0) return { assignedCount: 0, skippedCount: 0 };
    const actorId = actor._id;
    const mine = await within(actor);

    const batchId = `IMPORT-BATCH-${Date.now()}`;
    let assignedCount = 0;

    if (method === 'Keep Unassigned') {
      return { assignedCount: 0, batchId, message: 'Leads kept inside Lead Pool unassigned.' };
    }

    if (method === 'Assign To Single Employee' && singleUserId) {
      if (!await User.exists({ $and: [{ _id: String(singleUserId) }, mine, AVAILABLE] })) throw fail('Pick someone in your team who is working and not leaving.');
      await Lead.updateMany(
        { _id: { $in: leadIds } },
        { $set: { assignedEmployee: singleUserId, assignedDate: new Date() } }
      );
      
      const assignmentLogs = leadIds.map(id => ({
        leadId: id,
        assignedTo: singleUserId,
        assignedBy: actorId,
        method: 'Single Employee',
        batchId
      }));
      await LeadAssignment.insertMany(assignmentLogs);
      return { assignedCount: leadIds.length, batchId };
    }

    if (method === 'Round Robin') {
      // Fetch active sales executives
      const agents = await atWork(await User.find({ 
        role: { $in: ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'AGENT', 'SALES_MANAGER', 'SR_SALES_MANAGER'] },
        ...AVAILABLE, ...mine,
      }).select('_id').lean());

      if (agents.length === 0) {
        return { assignedCount: 0, message: 'No sales executive is at work today to take these leads.' };
      }

      const bulkOps = [];
      const assignmentLogs = [];

      leadIds.forEach((leadId, index) => {
        const agent = agents[index % agents.length];
        bulkOps.push({
          updateOne: {
            filter: { _id: leadId },
            update: { $set: { assignedEmployee: agent._id, assignedDate: new Date() } }
          }
        });
        assignmentLogs.push({
          leadId,
          assignedTo: agent._id,
          assignedBy: actorId,
          method: 'Round Robin',
          batchId
        });
      });

      if (bulkOps.length > 0) {
        await Lead.bulkWrite(bulkOps);
        await LeadAssignment.insertMany(assignmentLogs);
      }
      return { assignedCount: leadIds.length, batchId };
    }

    if (method === 'Selected Executives' && selectedUserIds && selectedUserIds.length > 0) {
      const agents = await atWork(await User.find({ 
        $and: [{ _id: { $in: selectedUserIds.map(String) } }, mine],
        ...AVAILABLE,
      }).select('_id').lean());

      if (agents.length === 0) {
        return { assignedCount: 0, message: 'The people you picked are on leave or not active. Pick someone who is at work.' };
      }

      const bulkOps = [];
      const assignmentLogs = [];

      leadIds.forEach((leadId, index) => {
        const agent = agents[index % agents.length];
        bulkOps.push({
          updateOne: {
            filter: { _id: leadId },
            update: { $set: { assignedEmployee: agent._id, assignedDate: new Date() } }
          }
        });
        assignmentLogs.push({
          leadId,
          assignedTo: agent._id,
          assignedBy: actorId,
          method: 'Selected Executives',
          batchId
        });
      });

      if (bulkOps.length > 0) {
        await Lead.bulkWrite(bulkOps);
        await LeadAssignment.insertMany(assignmentLogs);
      }
      return { assignedCount: leadIds.length, batchId };
    }

    if (method === 'Employee Mapping' && employeeNameMap) {
      // Fetch all users to match names
      const allUsers = await User.find({ ...AVAILABLE, ...mine }).select('_id name email').lean();
      const userLookup = {};
      allUsers.forEach(u => {
        userLookup[u.name.toLowerCase().trim()] = u._id;
        userLookup[u.email.toLowerCase().trim()] = u._id;
      });

      const leads = await Lead.find({ _id: { $in: leadIds } }).select('_id contactPerson companyName email').lean();
      const bulkOps = [];
      const assignmentLogs = [];

      leads.forEach(ld => {
        const mappedName = employeeNameMap[ld._id.toString()];
        if (mappedName) {
          const matchedUserId = userLookup[mappedName.toLowerCase().trim()];
          if (matchedUserId) {
            bulkOps.push({
              updateOne: {
                filter: { _id: ld._id },
                update: { $set: { assignedEmployee: matchedUserId, assignedDate: new Date() } }
              }
            });
            assignmentLogs.push({
              leadId: ld._id,
              assignedTo: matchedUserId,
              assignedBy: actorId,
              method: 'Employee Mapping',
              batchId
            });
            assignedCount++;
          }
        }
      });

      if (bulkOps.length > 0) {
        await Lead.bulkWrite(bulkOps);
        await LeadAssignment.insertMany(assignmentLogs);
      }
      return { assignedCount, skippedCount: leadIds.length - assignedCount, batchId };
    }

    return { assignedCount: 0 };
  }

  /**
   * assignOnDemandBatch
   * Automatically dispenses N unassigned leads to calling agent.
   */
  async assignOnDemandBatch({ userId, batchSize = 10, campaignId = null }) {
    if (!await User.exists({ _id: userId, ...AVAILABLE })) return { assignedCount: 0, leads: [], message: 'You are serving notice, so no new leads are given.' };
    const filter = {
      assignedEmployee: null,
      currentStatus: 'New',
      isDeleted: { $ne: true }
    };
    if (campaignId) filter.campaign = campaignId;

    // Grab next N unassigned leads
    const unassignedLeads = await Lead.find(filter)
      .sort({ createdAt: 1 })
      .limit(batchSize)
      .select('_id leadNumber')
      .lean();

    if (unassignedLeads.length === 0) {
      return { assignedCount: 0, leads: [], message: 'No more unassigned leads available in pool.' };
    }

    const leadIds = unassignedLeads.map(l => l._id);
    const batchId = `ONDEMAND-${userId}-${Date.now()}`;

    await Lead.updateMany(
      { _id: { $in: leadIds } },
      { $set: { assignedEmployee: userId, assignedDate: new Date() } }
    );

    const logs = leadIds.map(id => ({
      leadId: id,
      assignedTo: userId,
      assignedBy: userId,
      method: 'On Demand',
      campaignId,
      batchId
    }));
    await LeadAssignment.insertMany(logs);

    return { assignedCount: leadIds.length, batchId, leads: unassignedLeads };
  }

  /**
   * evaluateRuleAndAssign
   * Evaluates dynamic Rule AST against lead attributes.
   */
  async evaluateRuleAndAssign({ lead, rules, fallbackUserId }) {
    if (!rules || rules.length === 0) return fallbackUserId || null;

    for (const rule of rules) {
      if (!rule.isActive) continue;
      const { conditions, logic, assignToUser } = rule;
      
      let matches = logic === 'AND' ? true : false;

      for (const cond of conditions) {
        const leadVal = (lead[cond.field] || '').toString().toLowerCase().trim();
        const condVal = (cond.value || '').toString().toLowerCase().trim();
        let condMatch = false;

        switch (cond.operator) {
          case 'EQUALS':
            condMatch = leadVal === condVal;
            break;
          case 'NOT_EQUALS':
            condMatch = leadVal !== condVal;
            break;
          case 'CONTAINS':
            condMatch = leadVal.includes(condVal);
            break;
          case 'GREATER_THAN':
            condMatch = parseFloat(leadVal) > parseFloat(condVal);
            break;
          case 'LESS_THAN':
            condMatch = parseFloat(leadVal) < parseFloat(condVal);
            break;
          case 'IN':
            const arr = condVal.split(',').map(s => s.trim());
            condMatch = arr.includes(leadVal);
            break;
        }

        if (logic === 'AND') {
          if (!condMatch) { matches = false; break; }
        } else {
          if (condMatch) { matches = true; break; }
        }
      }

      // Someone who left, is away or is serving notice gets no new leads: try the next rule.
      if (matches && assignToUser && canTakeWork(await User.findById(assignToUser).select('status noticeUntil').lean())) {
        return assignToUser;
      }
    }

    return fallbackUserId || null;
  }
}

module.exports = new DistributionService();
