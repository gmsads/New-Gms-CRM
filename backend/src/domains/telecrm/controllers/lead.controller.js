const LeadService = require('../services/lead.service');
const DistributionService = require('../services/distribution.service');
const auditService = require('../services/audit.service');
const configurationService = require('../services/configuration.service');
const queueManagementService = require('../services/queueManagement.service');
const retryEngineService = require('../services/retryEngine.service');
const slaManagementService = require('../services/slaManagement.service');
const escalationService = require('../services/escalation.service');
const liveStatusService = require('../services/liveStatus.service');
const analyticsService = require('../services/analytics.service');
const reportingService = require('../services/reporting.service');
const qaService = require('../services/qa.service');
const fraudDetectionService = require('../services/fraudDetection.service');
const LeadActivity = require('../models/leadActivity.model');
const callsService = require('../services/calls.service');
const { MADE, CONNECTED_IF, IS_TIMED, TALK, ABOUT, MEASURED, tenDigits } = require('../services/callRules');
const { callScope, managesCalls, seesAll } = require('../../../utils/callScope');
const Lead = require('../models/lead.model');
const LeadCall = require('../models/leadCall.model');
const LeadFollowup = require('../models/leadFollowup.model');
const TeleCampaign = require('../models/teleCampaign.model');
const CampaignRule = require('../models/campaignRule.model');
const mongoose = require('mongoose');
const { getAccessibleUserIds, getManagedUserIds } = require('../../../utils/team.helper');
const { canTakeWork } = require('../../../utils/available');

// What each call outcome on the pop-up means for the lead.
const OUTCOMES = {
  'Interested':     { connected: true,  needsFollowup: true,  status: 'Interested' },
  'Quotation':      { connected: true,  needsFollowup: true,  status: 'Qualified' },
  'Meeting':        { connected: true,  needsFollowup: true,  status: 'Qualified' },
  'Call Back':      { connected: true,  needsFollowup: true,  status: 'Connected' },
  'Not Interested': { connected: true,  needsFollowup: false, status: 'Not Interested' },
  'No Answer':      { connected: false, needsFollowup: false, status: 'Not Reachable' },
  'Busy':           { connected: false, needsFollowup: false, status: 'Busy' },
  'Switched Off':   { connected: false, needsFollowup: false, status: 'Not Reachable' },
  'Not Reachable':  { connected: false, needsFollowup: false, status: 'Not Reachable' },
  'Wrong Number':   { connected: false, needsFollowup: false, status: 'Lost' },
};

// People whose calls this person may see, as a query on `field`.
const whoseCalls = async (user, field = 'callerId') => { const ids = await callScope(user); return ids ? { [field]: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } } : {}; };
const inScope = async (user, id) => { const ids = await callScope(user); return mongoose.isValidObjectId(id) && (!ids || ids.includes(String(id))); };

const EXEC_ROLES = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'];
// Executives: leads assigned to or created by them. Others: their team's leads and pool leads.
async function canAccessLead(user, lead) {
  const me = String(user._id);
  const owner = lead.assignedEmployee ? String(lead.assignedEmployee._id || lead.assignedEmployee) : null;
  const creator = lead.createdBy ? String(lead.createdBy._id || lead.createdBy) : null;
  if (EXEC_ROLES.includes(user.role)) return owner === me || creator === me;
  const ids = await getAccessibleUserIds(user);
  return !ids || !owner || creator === me || ids.map(String).includes(owner);
}
// Moving leads in bulk is for managers, and only for leads they can already open.
const LEAD_MOVERS = ['ADMIN', 'MD_CEO', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
async function mayMoveAll(user, leadIds) {
  if (leadIds.length > 5000 || leadIds.some((id) => typeof id !== 'string' || !mongoose.isValidObjectId(id))) return false;
  const leads = await Lead.find({ _id: { $in: leadIds }, isDeleted: { $ne: true } }).select('assignedEmployee createdBy').lean();
  if (leads.length !== new Set(leadIds).size) return false;
  const ids = await getAccessibleUserIds(user);
  const mine = ids && new Set(ids.map(String));
  return !mine || leads.every((l) => !l.assignedEmployee || String(l.createdBy) === String(user._id) || mine.has(String(l.assignedEmployee)));
}
// Loads the lead in req.params.id if this user may work on it; otherwise answers 404 and returns null.
async function findOwnLead(req, res, populate = false) {
  if (!mongoose.isValidObjectId(req.params.id)) { res.status(404).json({ success: false, message: 'Lead not found.' }); return null; }
  let q = Lead.findById(req.params.id);
  if (populate) q = q.populate('assignedEmployee', 'name').populate('createdBy', 'name').populate('campaign', 'name').lean();
  const lead = await q;
  if (!lead || lead.isDeleted || !(await canAccessLead(req.user, lead))) { res.status(404).json({ success: false, message: 'Lead not found.' }); return null; }
  return lead;
}

/**
 * LeadController
 * Handles Express requests for Enterprise Lead Management.
 */
class LeadController {
  // GET /api/telecrm/leads
  async getLeads(req, res, next) {
    try {
      const { status, priority, campaign, source, tab, page = 1, limit = 20, sort, search } = req.query;
      const filter = {};

      if (status) filter.currentStatus = status;
      if (priority) filter.priority = priority;
      if (campaign) filter.campaign = campaign;
      if (source) filter.source = source;

      // Strict Scoping for Executive Roles ("My Leads Desk")
      const isExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(req.user.role);
      const ownerMode = req.query.ownerFilter || tab;
      if (isExec) {
        if (ownerMode === 'assigned') {
          filter.assignedEmployee = req.user._id;
          filter.createdBy = { $ne: req.user._id };
        } else if (ownerMode === 'created') {
          filter.createdBy = req.user._id;
        } else {
          filter.$or = [
            { assignedEmployee: req.user._id },
            { createdBy: req.user._id }
          ];
        }
      } else {
        // Management & Admin Scoping (Includes unassigned pool leads)
        const accessibleIds = await getAccessibleUserIds(req.user);
        if (accessibleIds && accessibleIds.length > 0) {
          if (ownerMode === 'assigned') {
            filter.assignedEmployee = req.user._id;
          } else if (ownerMode === 'created') {
            filter.createdBy = req.user._id;
          } else {
            filter.$or = [
              { assignedEmployee: { $in: accessibleIds } },
              { assignedEmployee: null },
              { assignedEmployee: { $exists: false } },
              { createdBy: req.user._id }
            ];
          }
        } else {
          if (ownerMode === 'assigned') filter.assignedEmployee = req.user._id;
          if (ownerMode === 'created') filter.createdBy = req.user._id;
        }
      }

      // Status / Workflow Tab filtering
      if (tab === 'new') filter.currentStatus = 'New';
      if (tab === 'interested') filter.currentStatus = 'Interested';
      if (tab === 'hot') filter.priority = { $in: ['High', 'Urgent'] };
      if (tab === 'completed') filter.currentStatus = { $in: ['Converted', 'Lost', 'Not Interested'] };
      if (tab === 'today') {
        const start = new Date(); start.setHours(0,0,0,0);
        const end = new Date(); end.setHours(23,59,59,999);
        filter.assignedDate = { $gte: start, $lte: end };
      }
      if (tab === 'followup') {
        filter.lastFollowUpDate = { $ne: null };
        filter.currentStatus = { $nin: ['Converted', 'Lost'] };
      }

      const result = await LeadService.listLeads({ filter, page, limit, search });
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  // GET /api/telecrm/dashboard (Admin KPI dashboard)
  async getDashboardStats(req, res, next) {
    try {
      const todayStart = new Date(`${new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)}T00:00:00+05:30`);
      const todayEnd = new Date(todayStart.getTime() + 864e5 - 1);
      const madeToday = { ...(await whoseCalls(req.user)), ...MADE, startTime: { $gte: todayStart, $lte: todayEnd } };

      const [
        totalLeads, todayLeads, todayCalls, connectedCalls, busyCalls, 
        notConnectedCalls, noResultCalls, interestedLeads, qualifiedLeads, convertedLeads, hotLeads
      ] = await Promise.all([
        Lead.countDocuments({ isDeleted: { $ne: true } }),
        Lead.countDocuments({ createdAt: { $gte: todayStart, $lte: todayEnd }, isDeleted: { $ne: true } }),
        LeadCall.countDocuments(madeToday),
        LeadCall.countDocuments({ ...madeToday, $expr: CONNECTED_IF }),
        LeadCall.countDocuments({ ...madeToday, callStatus: 'Busy' }),
        // Busy calls and calls without a saved result have their own numbers, so each call is counted once.
        LeadCall.countDocuments({ ...madeToday, callStatus: { $nin: ['Not Placed', 'Busy', 'Dialled'] }, $expr: { $not: [CONNECTED_IF] } }),
        LeadCall.countDocuments({ ...madeToday, callStatus: 'Dialled' }),
        Lead.countDocuments({ currentStatus: 'Interested', isDeleted: { $ne: true } }),
        Lead.countDocuments({ currentStatus: 'Qualified', isDeleted: { $ne: true } }),
        Lead.countDocuments({ currentStatus: 'Converted', isDeleted: { $ne: true } }),
        Lead.countDocuments({ priority: { $in: ['High', 'Urgent'] }, currentStatus: { $nin: ['Converted', 'Lost'] }, isDeleted: { $ne: true } })
      ]);

      const pipeline = (await Lead.aggregate([
        { $match: { isDeleted: { $ne: true } } }, { $group: { _id: '$currentStatus', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } },
      ])).map((s) => ({ status: s._id || 'New', count: s.count }));

      // Top executive leaderboard
      const topExecs = await LeadCall.aggregate([
        { $match: madeToday },
        { $group: { _id: '$callerId', callerName: { $first: '$callerName' }, callsCount: { $sum: 1 }, connectedCount: { $sum: { $cond: [CONNECTED_IF, 1, 0] } },
          talkTimeSeconds: { $sum: TALK }, timedCalls: { $sum: { $cond: [{ $and: [CONNECTED_IF, IS_TIMED] }, 1, 0] } }, aboutSeconds: { $sum: ABOUT } } },
        { $sort: { connectedCount: -1, callsCount: -1, _id: 1 } },
        { $limit: 5 }
      ]);

      res.json({
        success: true,
        stats: {
          totalLeads, todayLeads, todayCalls, connectedCalls, busyCalls, 
          notConnectedCalls, noResultCalls, interestedLeads, qualifiedLeads, convertedLeads, hotLeads
        },
        topExecs,
        pipeline
      });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/leads
  async createManualLead(req, res, next) {
    try {
      const lead = await LeadService.createLead(req.body, req.user);
      res.status(201).json({ success: true, data: lead });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/leads/import-my-leads
  async importMyLeads(req, res, next) {
    try {
      const { rows } = req.body;
      if (!rows || !Array.isArray(rows)) {
        return res.status(400).json({ success: false, message: 'Invalid payload: rows array required.' });
      }

      // Max import limit
      if (rows.length > 500) {
        return res.status(400).json({ success: false, message: 'Maximum 500 rows allowed per import.' });
      }

      const result = await LeadService.importMyLeads(rows, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/import/preview
  async previewImport(req, res, next) {
    try {
      const { rows } = req.body;
      if (!rows || !Array.isArray(rows)) {
        return res.status(400).json({ success: false, message: 'Invalid payload: rows array required.' });
      }
      const preview = await LeadService.previewBulkImport(rows);
      res.json({ success: true, data: preview });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/import/commit
  async commitImport(req, res, next) {
    try {
      const { validRows, duplicateRows, resolution, distributionMethod, singleUserId, employeeNameMap, campaignId } = req.body;
      
      const commitRes = await LeadService.commitBulkImport({
        validRows,
        duplicateRows,
        resolution,
        campaignId,
        actor: req.user
      });

      const mapToUse = { ...(employeeNameMap || {}) };
      if (validRows && Array.isArray(validRows) && commitRes.leadIds) {
        commitRes.leadIds.forEach((id, idx) => {
          if (validRows[idx]?.mappedEmployee) {
            mapToUse[id.toString()] = validRows[idx].mappedEmployee;
          }
        });
      }

      // Distribute committed records
      const distRes = await DistributionService.distributeImportedLeads({
        leadIds: commitRes.leadIds,
        method: distributionMethod || 'Round Robin',
        singleUserId,
        employeeNameMap: mapToUse,
        actor: req.user
      }).catch((e) => { if (!e.statusCode) throw e; return { assignedCount: 0, message: `The leads are in the pool, not given to anyone. ${e.message}` }; });

      res.json({
        success: true,
        importSummary: commitRes,
        distributionSummary: distRes
      });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/leads/distribute
  async distributePoolLeads(req, res, next) {
    try {
      const { leadIds, method = 'Round Robin', singleUserId, selectedUserIds } = req.body;
      if (!leadIds || !Array.isArray(leadIds) || leadIds.length === 0) {
        return res.status(400).json({ success: false, message: 'leadIds array required.' });
      }
      if (!LEAD_MOVERS.includes(req.user.role)) return res.status(403).json({ success: false, message: 'Only managers can give out leads.' });
      if (!await mayMoveAll(req.user, leadIds)) return res.status(404).json({ success: false, message: 'Some of these leads are not in your team.' });
      const distRes = await DistributionService.distributeImportedLeads({
        leadIds,
        method,
        singleUserId,
        selectedUserIds,
        actor: req.user
      });
      res.json({ success: true, data: distRes, message: `Successfully distributed ${distRes.assignedCount || 0} leads.` });
    } catch (err) {
      if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
      next(err);
    }
  }

  // POST /api/telecrm/on-demand
  async assignOnDemand(req, res, next) {
    try {
      const { batchSize = 10, campaignId } = req.body;
      const result = await DistributionService.assignOnDemandBatch({
        userId: req.user._id,
        batchSize,
        campaignId
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/calls/initiate: a call made from the person's own phone. This only writes it
  // down; it never rings anybody. Company-number calls start at /calls/start.
  async initiateCall(req, res, next) {
    try {
      const { calleePhone, leadId, ref, ago } = req.body || {};
      let lead = null;
      if (leadId) {
        lead = mongoose.isValidObjectId(leadId) ? await Lead.findById(leadId) : null;
        if (!lead || lead.isDeleted || !(await canAccessLead(req.user, lead))) return res.status(404).json({ success: false, message: 'Lead not found.' });
        try { await queueManagementService.lockLead(leadId, req.user._id); } catch { /* someone else may be on it; the call is still logged */ }
        await Lead.updateOne({ _id: lead._id }, { $set: { currentStatus: 'Calling', firstCalledAt: lead.firstCalledAt || new Date() } });
      }
      const call = await callsService.logOwnPhone(req.user, { phone: typeof calleePhone === 'string' ? calleePhone : lead?.phone, lead, ref, ago });
      try { await liveStatusService.updateStatus(req.user._id, req.user.name, 'Calling'); } catch { /* only the live board */ }
      res.json({ success: true, data: { callId: call._id } });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/calls/popup (After Call Disposition Popup)
  async saveCallDisposition(req, res, next) {
    try {
      const { leadId, callStatus, remarks, followupDate, followupTime, interested, needMeeting, needQuotation, convertToProspect, businessDisposition, acwSeconds } = req.body;
      if (!mongoose.isValidObjectId(leadId)) return res.status(404).json({ success: false, message: 'Lead not found' });

      const lead = await Lead.findById(leadId);
      if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });

      // Ownership check for Executives
      const isExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(req.user.role);
      if (isExec && lead.assignedEmployee?.toString() !== req.user._id.toString() && lead.createdBy?.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Access denied: You do not own this lead record.' });
      }

      // Call outcome pop-up sends `outcome`; check what each outcome needs before saving anything.
      const { outcome } = req.body;
      const startedAt = new Date();
      if (outcome) {
        const rule = OUTCOMES[outcome];
        if (!rule) return res.status(400).json({ success: false, message: 'Pick what happened on the call.' });
        if (rule.connected && !String(remarks || '').trim()) return res.status(400).json({ success: false, message: 'Add a short note about the call.' });
        if (rule.needsFollowup && !followupDate) return res.status(400).json({ success: false, message: 'Set when to follow up.' });
        if (outcome === 'Not Interested' && !String(req.body.lostReason || '').trim()) return res.status(400).json({ success: false, message: 'Pick why they are not interested.' });
        if (followupDate) {
          const when = new Date(`${followupDate}T${followupTime || '10:00'}:00+05:30`);
          if (Number.isNaN(when.getTime())) return res.status(400).json({ success: false, message: 'The follow-up date is not valid.' });
          if (when < new Date(Date.now() - 5 * 60000)) return res.status(400).json({ success: false, message: 'The follow-up time has already passed.' });
        }
      }

      const bDisp = businessDisposition || callStatus || 'Connected';
      const known = LeadCall.schema.path('callStatus').enumValues;
      const said = outcome ? (OUTCOMES[outcome].connected ? 'Connected' : outcome) : known.includes(callStatus) ? callStatus : 'Connected';

      // 1. Create or update the call. Only the caller's own call to this lead, whatever id was sent.
      const own = { leadId, callerId: req.user._id };
      let callRecord = mongoose.isValidObjectId(req.body.callId) ? await LeadCall.findOne({ ...own, _id: req.body.callId }) : null;
      if (!callRecord) {
        callRecord = await LeadCall.findOne({ ...own, startTime: { $gte: new Date(Date.now() - 864e5) }, businessDisposition: null, callStatus: { $ne: 'Not Placed' }, callLifecycleStage: { $in: ['Initiated', 'Ringing', 'Connected', 'Completed', 'Disposition Pending'] } }).sort({ createdAt: -1 });
      }
      if (!callRecord) callRecord = new LeadCall({ ...own, callerName: req.user.name, calleePhone: lead.phone || 'No phone number', phone10: tenDigits(lead.phone) || undefined, contactName: lead.contactPerson, companyName: lead.companyName, startTime: startedAt });
      // The calling company measured this one, so the person cannot change its result or length.
      if (!MEASURED.includes(callRecord.timeSource)) {
        callRecord.set({ callStatus: said, timeSource: 'none', durationSeconds: 0, talkDuration: 0, endTime: startedAt });
      }
      else if (callRecord.timeSource === 'phone' && !callRecord.durationSeconds && said !== 'Connected') callRecord.set({ callStatus: said });
      callRecord.set({
        acwSeconds: Number(acwSeconds) || 0, remarks, interested, needMeeting, needQuotation, convertedToProspect: convertToProspect || false,
        businessDisposition: bDisp, callLifecycleStage: 'Disposed', 'stageTimestamps.disposedAt': startedAt,
      });
      await callRecord.save();
      await LeadActivity.create({ leadId, performedBy: req.user._id, performedByName: req.user.name, activityType: 'CALL_DISPOSED', description: `Call result saved: ${bDisp}`, metadata: { callId: callRecord._id } });

      // 2. Schedule Followup if date provided
      if (followupDate) {
        const schedDate = new Date(`${followupDate}T${followupTime || '10:00'}:00+05:30`);
        await LeadFollowup.create({
          leadId,
          userId: req.user._id,
          userName: req.user.name,
          followupDate,
          followupTime: followupTime || '10:00',
          scheduledAt: schedDate,
          remarks: remarks || 'Scheduled followup after call'
        });
        lead.lastFollowUpDate = schedDate;

        try {
          const NotificationWorkflowService = require('../../../services/workflows/notificationWorkflow.service');
          const nw = new NotificationWorkflowService();
          await nw.sendNotification({
            recipient: req.user._id,
            sender: req.user._id,
            type: 'LEAD',
            title: 'Follow-up Scheduled',
            message: `Follow-up for ${lead.companyName || lead.contactPerson} scheduled on ${followupDate} at ${followupTime || '10:00'}`,
            link: '/telecrm/my-leads'
          });
        } catch (e) {
          console.error('[Notification] Error emitting followup alert:', e.message);
        }
      }

      // 3. Update Lead Status & Timeline
      if (String(remarks || '').trim()) lead.lastRemark = String(remarks).trim();
      if (req.body.priority) lead.priority = req.body.priority;
      if (interested || bDisp.toLowerCase().includes('interested') || req.body.interestedLevel?.includes('Hot') || req.body.interestedLevel?.includes('Warm')) lead.currentStatus = 'Interested';
      if (callStatus === 'Busy') lead.currentStatus = 'Busy';
      if (callStatus === 'Not Reachable') lead.currentStatus = 'Not Reachable';
      if (callStatus === 'Rejected' || bDisp.toLowerCase().includes('lost') || req.body.interestedLevel?.includes('Not Interested')) lead.currentStatus = 'Not Interested';

      if (outcome) {
        const rule = OUTCOMES[outcome];
        lead.currentStatus = rule.status;
        lead.lastOutcome = outcome;
        if (['Hot', 'Warm', 'Cold'].includes(req.body.interestLevel)) lead.interestLevel = req.body.interestLevel;
        if (outcome === 'Not Interested') lead.lostReason = String(req.body.lostReason).slice(0, 120);
        const r = req.body.requirement;
        if (r && typeof r === 'object' && rule.connected) {
          const clean = (v, n) => (v == null ? undefined : String(v).trim().slice(0, n) || undefined);
          // A box sent empty was cleared; one not sent at all is left as it was.
          const next = (k, n) => (r[k] === undefined ? lead.requirement?.[k] : clean(r[k], n));
          lead.requirement = {
            type: next('type', 40),
            quantity: next('quantity', 60),
            location: next('location', 120),
            budget: next('budget', 60),
            timeline: next('timeline', 60),
            hasDesign: typeof r.hasDesign === 'boolean' ? r.hasDesign : Boolean(lead.requirement?.hasDesign),
          };
        }
        // The retry engine below counts the attempt; here we only keep the chosen retry time.
        if (!rule.connected) {
          if (followupDate) lead.nextRetryDate = new Date(`${followupDate}T${followupTime || '10:00'}:00+05:30`);
        }
      }

      // This call settles any follow-up that was waiting on it.
      await LeadFollowup.updateMany(
        { leadId: lead._id, status: 'Pending', createdAt: { $lt: startedAt }, scheduledAt: { $lte: new Date(Date.now() + 60 * 60000) } },
        { $set: { status: 'Completed', completedAt: new Date() } }
      );
      // A newly booked follow-up replaces any later one still pending.
      if (followupDate) {
        await LeadFollowup.updateMany(
          { leadId: lead._id, status: 'Pending', createdAt: { $lt: startedAt } },
          { $set: { status: 'Cancelled' } }
        );
      }

      lead.timeline.push({
        type: 'CALL',
        title: `Call Ended: ${bDisp} (${callRecord.callStatus === 'Dialled' ? said : callRecord.callStatus})`,
        description: `${remarks || 'No note'}${req.body.lostReason ? ` | Reason: ${req.body.lostReason}` : ''}${req.body.nextAction ? ` | Next Action: ${req.body.nextAction}` : ''}${req.body.interestedLevel ? ` | Interest: ${req.body.interestedLevel}` : ''}`,
        performedBy: req.user._id,
        performedByName: req.user.name
      });
      await lead.save();

      // Enterprise workflows asynchronously
      try {
        await retryEngineService.evaluateOutcome(leadId, callStatus, bDisp);
        await queueManagementService.categorizeLead(leadId, bDisp, callStatus, followupDate);
        await queueManagementService.unlockLead(leadId, req.user._id);
        await fraudDetectionService.inspectCompletedCall(callRecord, req.user);
        await liveStatusService.updateStatus(req.user._id, req.user.name, acwSeconds > 0 ? 'After Call Work' : 'Available');
      } catch (opErr) {
        console.error('[EnterpriseOps] Error in post-disposition operations:', opErr.message);
      }

      // 4. Trigger conversion bridge if requested
      if (convertToProspect) {
        await LeadService.convertToProspect(leadId, req.user);
      }

      res.json({ success: true, message: 'Call disposition saved successfully.' });
    } catch (err) {
      next(err);
    }
  }

  // GET /api/telecrm/leads/:id/activity
  // One lead with its calls and follow-ups, for the lead pop-up card.
  // Same visibility as the lead list: executives see leads assigned to or created by them;
  // others see their team's leads and unassigned pool leads.
  async getLeadActivity(req, res, next) {
    try {
      const lead = await findOwnLead(req, res, true);
      if (!lead) return;

      const [calls, followups] = await Promise.all([
        LeadCall.find({ leadId: lead._id })
          .select('callerName callStatus businessDisposition durationSeconds timeSource aboutSeconds direction callerId recordingKey recordingUrl recordingState remarks interested needMeeting needQuotation startTime callStartTime createdAt')
          .sort({ createdAt: -1 }).limit(20).lean(),
        LeadFollowup.find({ leadId: lead._id })
          .select('userName followupDate followupTime scheduledAt remarks status type completedAt createdAt')
          .sort({ scheduledAt: -1, createdAt: -1 }).limit(20).lean(),
      ]);

      const canHear = await callScope(req.user);
      const shown = calls.map(({ recordingKey, recordingUrl, ...c }) => ({ ...c, hasRecording: Boolean((recordingKey || recordingUrl) && (!canHear || canHear.includes(String(c.callerId)))) }));
      res.json({ success: true, data: { lead, calls: shown, followups } });
    } catch (err) {
      next(err);
    }
  }

  // GET /api/telecrm/connected: what the admin connected that the lead screens need to know
  async connected(req, res, next) {
    try {
      const outpero = require('../../integration/outpero.service');
      const Custom = require('../../integration/models/customIntegration.model');
      const [doc, mine] = await Promise.all([outpero.find(), Custom.find({ 'receive.on': true }).select('name').sort({ name: 1 }).lean()]);
      res.json({ success: true, data: { aiCalls: outpero.isReady(doc), sources: mine.map((c) => c.name) } });
    } catch (err) { next(err); }
  }

  // POST /api/telecrm/leads/:id/ai-call: an AI rings this person now
  async aiCall(req, res, next) {
    try {
      const lead = await findOwnLead(req, res);
      if (!lead) return;
      res.json({ success: true, message: await require('../../integration/outpero.service').callNow(lead.toObject(), req.user) });
    } catch (err) {
      if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
      next(err);
    }
  }

  // POST /api/telecrm/leads/:id/remark  { text }
  // A note on the lead without logging a call.
  async addRemark(req, res, next) {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ success: false, message: 'Write the remark first.' });
      if (text.length > 1000) return res.status(400).json({ success: false, message: 'Keep the remark under 1000 characters.' });
      const lead = await findOwnLead(req, res);
      if (!lead) return;
      lead.lastRemark = text;
      lead.timeline.push({ type: 'REMARK', title: 'Remark added', description: text, performedBy: req.user._id, performedByName: req.user.name });
      await lead.save();
      res.json({ success: true, message: 'Remark saved.', data: { lastRemark: lead.lastRemark } });
    } catch (err) { next(err); }
  }

  // POST /api/telecrm/leads/:id/followup  { date: 'YYYY-MM-DD', time: 'HH:mm', type, note }
  // Books the next touch. Replaces any follow-up still pending on this lead.
  async addFollowup(req, res, next) {
    try {
      const TYPES = ['Call', 'WhatsApp', 'Meeting', 'Site visit'];
      const { date, time = '10:00', type = 'Call' } = req.body || {};
      const note = String(req.body?.note || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return res.status(400).json({ success: false, message: 'Pick a follow-up date.' });
      if (!/^\d{2}:\d{2}$/.test(String(time))) return res.status(400).json({ success: false, message: 'Pick a follow-up time.' });
      if (!TYPES.includes(type)) return res.status(400).json({ success: false, message: 'Pick how you will follow up.' });
      if (note.length > 500) return res.status(400).json({ success: false, message: 'Keep the note under 500 characters.' });
      const when = new Date(`${date}T${time}:00+05:30`);
      if (Number.isNaN(when.getTime())) return res.status(400).json({ success: false, message: 'The follow-up date is not valid.' });
      if (when < new Date(Date.now() - 5 * 60000)) return res.status(400).json({ success: false, message: 'That time has already passed.' });

      const lead = await findOwnLead(req, res);
      if (!lead) return;

      const replaced = await LeadFollowup.updateMany({ leadId: lead._id, status: 'Pending' }, { $set: { status: 'Cancelled' } });
      const fu = await LeadFollowup.create({
        leadId: lead._id, userId: req.user._id, userName: req.user.name,
        followupDate: date, followupTime: time, scheduledAt: when, type,
        remarks: note || `${type} follow-up`,
      });
      lead.lastFollowUpDate = when;
      lead.nextRetryDate = when;
      lead.queueCategory = (type === 'Meeting' || type === 'Site visit') ? 'Meeting' : 'Follow-up';
      const label = when.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' });
      lead.timeline.push({
        type: 'FOLLOWUP', title: `${type} follow-up set for ${label}`,
        description: [note, replaced.modifiedCount ? 'Earlier pending follow-up replaced.' : ''].filter(Boolean).join(' '),
        performedBy: req.user._id, performedByName: req.user.name,
      });
      await lead.save();
      res.json({ success: true, message: `Follow-up set for ${label}.`, data: fu });
    } catch (err) { next(err); }
  }

  // POST /api/telecrm/leads/:id/convert
  async convertLead(req, res, next) {
    try {
      const result = await LeadService.convertToProspect(req.params.id, req.user);
      // The number may match someone else's prospect: then send only its id, not their details.
      const ids = await getAccessibleUserIds(req.user);
      const p = result.prospect;
      if (p && ids && ![p.assignedTo, p.createdBy].some((id) => id && ids.includes(String(id._id || id)))) result.prospect = { _id: p._id };
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  // GET /api/telecrm/reports/:type
  async getReports(req, res, next) {
    try {
      const { type } = req.params;
      const matchScope = { ...(await whoseCalls(req.user)), ...MADE };

      if (type === 'source') {
        const data = await Lead.aggregate([
          { $match: { isDeleted: { $ne: true } } },
          { $group: { _id: '$source', count: { $sum: 1 }, converted: { $sum: { $cond: [{ $eq: ['$currentStatus', 'Converted'] }, 1, 0] } } } }
        ]);
        return res.json({ success: true, data });
      }

      if (type === 'performance') {
        const data = await LeadCall.aggregate([
          { $match: matchScope },
          { $group: { _id: '$callerId', callerName: { $first: '$callerName' }, totalCalls: { $sum: 1 }, connected: { $sum: { $cond: [CONNECTED_IF, 1, 0] } }, avgTalkTime: { $avg: { $cond: [{ $and: [CONNECTED_IF, { $in: [{ $ifNull: ['$timeSource', ''] }, MEASURED] }] }, '$durationSeconds', null] } } } }
        ]);
        return res.json({ success: true, data });
      }

      res.json({ success: true, data: [] });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/campaigns
  async createCampaign(req, res, next) {
    try {
      const mongoose = require('mongoose');
      const cleanArr = arr => (Array.isArray(arr) ? arr.filter(id => id && mongoose.isValidObjectId(id)) : []);
      const primaryMgr = req.body.campaignManager || (Array.isArray(req.body.managers) && req.body.managers[0]) || req.user._id;
      const campaign = await TeleCampaign.create({
        ...req.body,
        campaignManager: mongoose.isValidObjectId(primaryMgr) ? primaryMgr : req.user._id,
        managers: cleanArr(req.body.managers).length > 0 ? cleanArr(req.body.managers) : [req.user._id],
        agents: cleanArr(req.body.agents),
        createdBy: req.user._id
      });
      res.status(201).json({ success: true, data: campaign });
    } catch (err) {
      next(err);
    }
  }

  // GET /api/telecrm/campaigns
  async listCampaigns(req, res, next) {
    try {
      const campaigns = await TeleCampaign.find({ isDeleted: { $ne: true } })
        .populate('campaignManager', 'name')
        .populate('agents', 'name')
        .sort({ createdAt: -1 })
        .lean();
      res.json({ success: true, data: campaigns });
    } catch (err) {
      next(err);
    }
  }

  // POST /api/telecrm/campaigns/:id/rules
  async saveCampaignRules(req, res, next) {
    try {
      const { id } = req.params;
      const { rules } = req.body;
      if (!rules || !Array.isArray(rules)) {
        return res.status(400).json({ success: false, message: 'Invalid payload: rules array required.' });
      }

      await CampaignRule.deleteMany({ campaignId: id });
      const docs = rules.map((r, idx) => ({
        ...r,
        campaignId: id,
        ruleOrder: idx
      }));
      await CampaignRule.insertMany(docs);

      res.json({ success: true, message: 'AST routing rules saved successfully.' });
    } catch (err) {
      next(err);
    }
  }

  // Additive Enterprise Methods
  // Live board: admin/HR-level roles see everyone, managers their team, everyone else only themselves.
  async getLiveWallboard(req, res, next) {
    try {
      const ids = await getAccessibleUserIds(req.user);
      const data = await liveStatusService.getWallboard(ids);
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  // The signed-in person's own status today, so the Lead Desk bar shows what is saved.
  async getMyWorkingStatus(req, res, next) {
    try {
      const data = await liveStatusService.getMine(req.user._id);
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  async updateWorkingStatus(req, res, next) {
    try {
      const { status } = req.body || {};
      const data = await liveStatusService.updateStatus(req.user._id, req.user.name, status);
      res.json({ success: true, data });
    } catch (err) {
      if (err.statusCode === 400) return res.status(400).json({ success: false, message: err.message });
      next(err);
    }
  }

  async getEnterpriseConfig(req, res, next) {
    try {
      const data = await configurationService.getConfig();
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  async saveEnterpriseConfig(req, res, next) {
    try {
      const data = await configurationService.updateConfig(req.body, req.user._id);
      res.json({ success: true, data, message: 'Enterprise settings updated successfully.' });
    } catch (err) { next(err); }
  }

  async submitQaScore(req, res, next) {
    try {
      const { callId } = req.params;
      const reviewed = mongoose.isValidObjectId(callId) && await LeadCall.findById(callId).select('callerId').lean();
      if (!managesCalls(req.user) || !reviewed || String(reviewed.callerId) === String(req.user._id) || !await inScope(req.user, reviewed.callerId)) return res.status(404).json({ success: false, message: 'This call was not found.' });
      const data = await qaService.submitReview({
        scores: req.body?.scores || {}, coachingNotes: req.body?.coachingNotes, actionItems: req.body?.actionItems,
        callId,
        reviewerId: req.user._id,
        reviewerName: req.user.name,
      });
      res.json({ success: true, data, message: 'QA review submitted.' });
    } catch (err) { next(err); }
  }

  async listQaReviews(req, res, next) {
    try {
      const { executiveId } = req.query;
      if (executiveId && !await inScope(req.user, executiveId)) return res.status(403).json({ success: false, message: 'You can see your own team only.' });
      const data = await qaService.getReviewsForExecutive(executiveId || req.user._id);
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  async getEodAnalytics(req, res, next) {
    try {
      const { date, format } = req.query;
      const report = await reportingService.generateEodReport(date, await callScope(req.user));
      if (format === 'csv') {
        const csv = reportingService.generateCsv(report.data);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="EOD_Report_${report.date}.csv"`);
        return res.send(csv);
      }
      res.json({ success: true, data: report });
    } catch (err) { next(err); }
  }

  async getAuditTrail(req, res, next) {
    try {
      if (!seesAll(req.user)) return res.status(403).json({ success: false, message: 'Only the owner and admin can open this.' });
      const data = await auditService.getLogs(req.query);
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  async listFraudAlerts(req, res, next) {
    try {
      const data = await fraudDetectionService.getOpenAlerts(managesCalls(req.user) ? await callScope(req.user) : []);
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  // GET /api/telecrm/my-reports
  async getMyReports(req, res, next) {
    try {
      const isExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'AGENT'].includes(req.user.role);
      const isMgmt = !isExec;
      if (!isExec && !isMgmt) {
        return res.status(403).json({ success: false, message: 'Access denied: Insufficient permissions for reports.' });
      }
      const data = await analyticsService.getSimplifiedExecutiveReport({
        ...req.query,
        allowed: await callScope(req.user),
        requestorRole: req.user.role,
        requestorId: req.user._id
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  async getCeoFunnel(req, res, next) {
    try {
      if (await callScope(req.user)) return res.status(403).json({ success: false, message: 'Only the owner and admin can open this.' });
      const data = await analyticsService.getCeoAndManagerAnalytics();
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  async getExecutiveScorecard(req, res, next) {
    try {
      const targetId = req.query.executiveId || req.user._id;
      if (!await inScope(req.user, targetId)) return res.status(403).json({ success: false, message: 'You can see your own team only.' });
      const data = await analyticsService.getExecutiveMetrics(targetId);
      res.json({ success: true, data });
    } catch (err) { next(err); }
  }

  async runBulkActions(req, res, next) {
    try {
      const { action, leadIds, targetUserId, reason } = req.body;
      if (!Array.isArray(leadIds) || leadIds.length === 0) {
        return res.status(400).json({ success: false, message: 'leadIds array required' });
      }
      if (!['transfer', 'assign', 'retry'].includes(action)) return res.status(400).json({ success: false, message: 'Pick what to do with these leads.' });
      if (!LEAD_MOVERS.includes(req.user.role)) return res.status(403).json({ success: false, message: 'Only managers can move leads.' });
      if (!await mayMoveAll(req.user, leadIds)) return res.status(404).json({ success: false, message: 'Some of these leads are not in your team.' });
      if (action === 'transfer' || action === 'assign') {
        const User = require('../../users/user.model');
        const ids = ['ADMIN', 'MD_CEO', 'COO'].includes(req.user.role) ? null : await getManagedUserIds(req.user);
        const to = typeof targetUserId === 'string' && mongoose.isValidObjectId(targetUserId) && (!ids || ids.includes(targetUserId)) ? await User.findById(targetUserId).lean() : null;
        if (!canTakeWork(to)) return res.status(400).json({ success: false, message: 'Pick someone in your team who is working and not leaving.' });
        await queueManagementService.transferOwnership({
          leadIds,
          toUserId: targetUserId,
          fromUserId: req.user._id,
          reason: reason || `Bulk ${action} by ${req.user.name}`,
          user: req.user
        });
      } else if (action === 'retry') {
        await Lead.updateMany({ _id: { $in: leadIds } }, { $set: { queueCategory: 'Retry', nextRetryDate: new Date() } });
      }
      res.json({ success: true, message: `Bulk action ${action} completed for ${leadIds.length} leads.` });
    } catch (err) { next(err); }
  }
}

module.exports = new LeadController();
