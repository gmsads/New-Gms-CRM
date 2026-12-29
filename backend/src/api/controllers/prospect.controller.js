const escapeRegex = require('../../utils/escapeRegex');
const safeBody = require('../../utils/safeBody');
const mongoose = require('mongoose');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const Order = require('../../domains/orders/order.model');
const prospectWorkflow = require('../../services/workflows/prospectWorkflow.service');
const { getAccessibleUserIds } = require('../../utils/team.helper');
const { readProspects, IMPORT_TAG } = require('../../services/prospectImport.service');
const { employeeFinder } = require('../../services/orderImport.service');
const User = require('../../domains/users/user.model');

// Someone's prospects: assigned to them, or created by them and never assigned to anyone.
const ownedBy = (ids) => ({ $or: [{ assignedTo: { $in: ids } }, { assignedTo: null, createdBy: { $in: ids } }] });

// Set only by the server: who created it, deletion, and the link to a confirmed order.
const SERVER_FIELDS = ['linkedOrderId', 'convertedToOrder', 'convertedDate', 'updatedBy', 'firstOwner', 'wonBy'];
const prospectBody = (body) => safeBody(body, { deny: SERVER_FIELDS });

const getReqContext = (req) => ({
  ipAddress: req.ip,
  userAgent: req.headers['user-agent'],
  device: req.headers['user-agent']
});

// GET /api/prospects — list with filters
exports.list = async (req, res) => {
  try {
    const { stage, priority, search, salesExec } = req.query;
    let assignedTo = req.query.assignedTo || salesExec; // Aliased to support both frontend components
    const filter = { isDeleted: { $ne: true } }; // Hide soft deleted
    if (stage) filter.stage = stage;
    if (priority) filter.priority = priority;

    const accessibleIds = await getAccessibleUserIds(req.user);
    if (accessibleIds) {
      // If the user requested a specific assignedTo, make sure they are allowed to see it
      if (assignedTo) {
        const reqIds = typeof assignedTo === 'string' ? assignedTo.split(',').map(id => id.trim()) : (Array.isArray(assignedTo) ? assignedTo : [assignedTo]);
        // Intersect requested IDs with accessible IDs
        const allowedIds = reqIds.filter(id => accessibleIds.includes(id.toString()));
        if (allowedIds.length === 0) {
          return res.json({ success: true, data: [] }); // They requested someone they can't see
        }
        filter.$and = [ownedBy(allowedIds)];
      } else {
        // By default, show all they have access to
        filter.$and = [ownedBy(accessibleIds)];
      }
    } else if (assignedTo) {
      const ids = Array.isArray(assignedTo) ? assignedTo : String(assignedTo).split(',').map(id => id.trim());
      filter.$and = [ownedBy(ids)];
    }
    if (search) filter.$or = [
      { name: { $regex: escapeRegex(search), $options: 'i' } },
      { phone: { $regex: escapeRegex(search), $options: 'i' } },
      { company: { $regex: escapeRegex(search), $options: 'i' } },
    ];

    let query = Prospect.find(filter).sort({ updatedAt: -1 });

    if (req.query.minimal === 'true') {
      query = query.select('_id createdAt date updatedAt priority stage clientType');
    } else {
      query = query.populate('assignedTo', 'name email');
    }

    const prospects = await query.lean();
    res.json({ success: true, data: prospects });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Anyone may check whether a number is taken, but contact and tax details stay with the owner's team.
const PRIVATE = ['email', 'alternateMobile', 'address', 'billingAddress', 'shippingAddress', 'gstNumber', 'panNumber'];
const canSee = async (user, owners) => {
  const ids = await getAccessibleUserIds(user);
  return !ids || owners.some((id) => id && ids.includes(String(id)));
};

// GET /api/prospects/search — global search by phone or company
exports.searchByPhone = async (req, res) => {
  try {
    const { phone, company } = req.query;
    if (!phone && !company) return res.status(400).json({ success: false, message: 'Phone or Business Name is required' });

    const conditions = [];
    if (phone) conditions.push({ phone });
    if (company) conditions.push({ company: { $regex: new RegExp(`^${escapeRegex(company)}$`, 'i') } });

    const prospect = await Prospect.findOne({ $or: conditions, 'softDelete.isDeleted': { $ne: true } })
      .populate('assignedTo', 'name email')
      .lean();

    if (prospect) {
      if (!(await canSee(req.user, [prospect.assignedTo?._id, prospect.createdBy]))) for (const k of PRIVATE) delete prospect[k];
      return res.json({ success: true, found: true, type: 'prospect', data: prospect });
    }

    // Fallback: search in Orders collection
    const orderConditions = [];
    if (phone) orderConditions.push({ 'clientSnapshot.phone': phone });
    if (company) orderConditions.push({ 'clientSnapshot.company': { $regex: new RegExp(`^${escapeRegex(company)}$`, 'i') } });

    const order = await Order.findOne({ $or: orderConditions, 'softDelete.isDeleted': { $ne: true } })
      .sort({ createdAt: -1 })
      .populate('salesExec', 'name email role')
      .lean();

    if (order) {
      const snap = order.clientSnapshot || {};
      // Map order clientSnapshot + metadata into a prospect-like structure
      const mappedData = {
        _id: order._id,
        id: order._id,
        name: order.clientSnapshot?.name || 'N/A',
        phone: order.clientSnapshot?.phone || 'N/A',
        company: order.clientSnapshot?.company || 'N/A',
        email: order.clientSnapshot?.email || 'N/A',
        location: [snap.billingAddress?.city, snap.billingAddress?.state].filter(Boolean).join(', ') || order.deliveryAddress || 'N/A',
        billingAddress: snap.billingAddress,
        priority: 'N/A',
        clientType: order.orderType || 'Retail',
        source: 'Order Database',
        assignedTo: order.salesExec || null,
        executiveName: order.salesExec?.name || 'Not Assigned',
        requirement: {
          service: order.lineItems?.map(item => item.description).join(', ') || 'N/A',
          notes: `Migrated from order ${order.orderNumber || 'N/A'}`
        }
      };
      if (!(await canSee(req.user, [order.salesExec?._id, order.handledBy]))) for (const k of PRIVATE) delete mappedData[k];
      return res.json({ success: true, found: true, type: 'order', data: mappedData });
    }

    res.json({ success: true, found: false });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/prospects
exports.create = async (req, res) => {
  try {
    const data = prospectBody(req.body);
    // With no owner a manager's prospect showed in nobody's list.
    if (!data.assignedTo) {
      data.assignedTo = req.user._id;
    }
    const prospect = await prospectWorkflow.createProspect(data, req.user._id, getReqContext(req));
    res.status(201).json({ success: true, data: prospect });
  } catch (err) {
    let message = err.message;
    if (err.code === 11000) message = 'Phone number already exists in our system.';
    console.error('Prospect Create Error:', err);
    res.status(400).json({ success: false, message });
  }
};

// POST /api/prospects/bulk
// Prospects from Excel. Reading the sheet lives in services/prospectImport.service.js.
exports.bulkImport = async (req, res) => {
  try {
    if (!Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: 'Expected an array of prospects' });
    }
    const { hasPhoneColumn, prospects, merged, errors } = readProspects(req.body);
    if (!hasPhoneColumn) return res.status(400).json({ success: false, message: 'No phone number column was found. The first row must have headings such as Business Name, Contact Person and Phone Number.' });
    if (!prospects.length && !errors.length) return res.status(400).json({ success: false, message: 'No prospects were found in this sheet.' });

    const me = String(req.user._id);
    const accessibleIds = await getAccessibleUserIds(req.user);
    const mine = (id) => !!id && (!accessibleIds || accessibleIds.includes(String(id)));
    const findEmployee = employeeFinder(await User.find({}).select('_id name email phone').lean());

    // Numbers already in the CRM, however they were typed; deleted ones too, as their number is still taken.
    const numbers = prospects.flatMap(({ data: { phone } }) => [phone, `91${phone}`, `+91${phone}`, `0${phone}`]);
    const found = await Prospect.find({ phone: { $in: numbers }, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('phone assignedTo createdBy isDeleted tags').lean();
    found.sort((a, b) => Number(b.isDeleted === true) - Number(a.isDeleted === true)); // a live one wins over a deleted one
    const existing = new Map(found.map((p) => [p.phone.slice(-10), p]));

    let successCount = 0; let alreadyThere = 0; let reassigned = 0;
    const unknownExecutives = new Set();
    const ctx = getReqContext(req);

    const save = async ({ row, executive, data }) => {
      const fail = (error) => errors.push({ row, name: data.company, phone: data.phone, error });
      try {
        const employee = findEmployee(executive);
        if (executive && !employee) unknownExecutives.add(executive);
        if (employee && !mine(employee)) return fail(`belongs to ${executive}, who is not in your team`);
        const owner = employee || req.user._id;

        const old = existing.get(data.phone);
        if (old && !old.isDeleted) {
          // Same sheet again after adding a missing employee: only the owner is put right.
          if (employee && String(employee) !== me && String(old.assignedTo) === me && old.tags?.includes(IMPORT_TAG)) {
            await prospectWorkflow.updateProspect(old._id, { assignedTo: employee, createdBy: employee }, req.user._id, ctx);
            reassigned++;
          } else alreadyThere++;
          return undefined;
        }
        if (old && !mine(old.assignedTo || old.createdBy)) return fail('this number belongs to a deleted prospect of another team');
        await prospectWorkflow.importProspect({ ...data, assignedTo: owner, createdBy: owner }, old?._id, req.user._id, ctx);
        successCount++;
      } catch (err) {
        fail(err.code === 11000 ? 'this phone number is already in the CRM' : err.message);
      }
      return undefined;
    };
    const BATCH_SIZE = 25;
    for (let i = 0; i < prospects.length; i += BATCH_SIZE) await Promise.all(prospects.slice(i, i + BATCH_SIZE).map(save));

    errors.sort((a, b) => a.row - b.row);
    res.status(201).json({ success: true, successCount, failedCount: errors.length, errors, merged, alreadyThere, reassigned, unknownExecutives: [...unknownExecutives] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PATCH /api/prospects/:id
exports.update = async (req, res) => {
  try {
    const prospect = await prospectWorkflow.updateProspect(req.params.id, prospectBody(req.body), req.user._id, getReqContext(req));
    res.json({ success: true, data: prospect });
  } catch (err) {
    res.status(400).json({ success: false, message: err.code === 11000 ? 'Phone number already exists in our system.' : err.message });
  }
};

// PATCH /api/prospects/:id/stage — move pipeline stage
exports.updateStage = async (req, res) => {
  try {
    const prospect = await prospectWorkflow.updateStage(req.params.id, req.body, req.user._id, getReqContext(req));
    res.json({ success: true, data: prospect });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// POST /api/prospects/:id/interactions
exports.addInteraction = async (req, res) => {
  try {
    const prospect = await prospectWorkflow.addInteraction(req.params.id, req.body, req.user._id, getReqContext(req));
    res.json({ success: true, data: prospect });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// DELETE /api/prospects/:id
exports.remove = async (req, res) => {
  try {
    await prospectWorkflow.softDeleteProspect(req.params.id, req.user._id, getReqContext(req));
    res.json({ success: true, message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/prospects/stats
exports.stats = async (req, res) => {
  try {
    const filter = { isDeleted: { $ne: true } };

    const accessibleIds = await getAccessibleUserIds(req.user);
    if (accessibleIds) {
      filter.$and = [ownedBy(accessibleIds)];
    }

    const [total, inProgress, won, lost, hot, followUps, appointmentStage] = await Promise.all([
      Prospect.countDocuments(filter),
      Prospect.countDocuments({ ...filter, stage: { $nin: ['Won', 'Lost'] }, status: { $nin: ['Canceled', 'Order Confirmed', 'Sale Confirmed'] } }),
      Prospect.countDocuments({ ...filter, stage: 'Won' }),
      Prospect.countDocuments({ ...filter, stage: 'Lost' }),
      Prospect.countDocuments({ ...filter, priority: 'Hot' }),
      Prospect.countDocuments({ ...filter, nextFollowUpDate: { $ne: null }, stage: { $nin: ['Won', 'Lost'] }, status: { $nin: ['Canceled', 'Order Confirmed', 'Sale Confirmed'] } }),
      Prospect.countDocuments({ ...filter, stage: 'Appointment' }),
    ]);

    res.json({
      success: true,
      data: {
        total,
        inProgress,
        won,
        lost,
        hot,
        pendingFollowups: followUps,
        appointmentStage
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
