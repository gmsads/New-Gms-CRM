const { contactOf } = require('../../domains/orders/orderOwner');
const orderPeople = require('../../services/orderPeople.service');
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const DesignAsset = require('../../domains/design/asset.model');
const { CLOSED } = require('../../services/jobFlow.service');
const { saveBase64ToFileIfDataUrl } = require('../../utils/fileStorage.helper');

// Helper to sanitize the order and return just the service
const mapToDesignerDTO = (order, itemIndex) => {
  const item = order.lineItems[itemIndex];
  return {
    orderId: order._id,
    orderNumber: order.orderNumber,
    salesExecName: order.salesExec?.name || 'Manager',
    clientName: order.clientSnapshot?.name || 'Unknown',
    companyName: order.clientSnapshot?.company || 'Unknown',
    clientPhone: order.clientSnapshot?.phone || 'Unknown',
    clientEmail: order.clientSnapshot?.email || '',
    
    // Service specifics
    itemIndex: itemIndex,
    description: item.description,
    designerWorkflow: item.designerWorkflow || {
      workflowType: 'DESIGN_CREATED',
      currentStatus: 'Assigned',
      statusHistory: [],
      assignedDesigners: [],
      revisionCount: 0
    },
    serviceFiles: item.serviceFiles || [],
    
    // The designer of the whole order, when the job has no designer of its own
    designAssignedTo: order.designAssignedTo || null,

    // Dates
    orderCreatedAt: order.createdAt,
    deadline: item.designerWorkflow?.deadline || order.deliveryTimeline,
    deliveryDate: item.deliveryDate || order.deliveryDate,
    priority: item.designerWorkflow?.priority || 'Normal',
  };
};

// ── GET /api/design/services ───────────────────────────────────────────────────
exports.getServices = async (req, res) => {
  try {
    const { status, workflowType } = req.query;
    
    // Find orders that have lineItems with designer workflow and have been verified
    const filter = { 
      'lineItems': { $exists: true, $not: { $size: 0 } },
      status: { $nin: ['Draft', 'Pending_Approval', 'Cancelled'] },
      orderType: { $ne: 'Historical' }
    };
    
    const orders = await Order.find(filter)
      .select('orderNumber clientSnapshot lineItems createdAt deliveryTimeline deliveryDate status designAssignedTo salesExec')
      .populate('salesExec', 'name')
      .lean();
    const da = require('../../services/designAssign.service');
    const settings = await da.getSettings();

    let services = [];

    orders.forEach(order => {
      order.lineItems.forEach((item, index) => {
        // This list is a designer's own work, also for a designer who leads the others.
        if (!isOwnOrOpen(req, order, item)) return;
        // The order is finished: a design nobody closed is no longer waiting work.
        if (['Completed', 'Delivered'].includes(order.status) && !da.DONE.includes(item.designerWorkflow?.currentStatus)) return;
        // The job's own designer wins over the designer of the whole order.
        const isAssigned = da.designerIdsOf(order, item).includes(String(req.user._id));

        // Apply query filters
        if (status && item.designerWorkflow?.currentStatus !== status) return;
        if (workflowType && item.designerWorkflow?.workflowType !== workflowType) return;

        const dto = mapToDesignerDTO(order, index);
        if (item.designerWorkflow) {
          dto.timing = { size: item.designerWorkflow.size || null, estimateMinutes: da.estimateOf(item.designerWorkflow, settings), workedMinutes: da.workedMinutes(item.designerWorkflow, settings) };
        }
        dto.mine = isAssigned;
        services.push(dto);
      });
    });

    await orderPeople.attach(services, (x) => x.orderId);
    res.json({ success: true, count: services.length, data: services });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── PATCH /api/design/services/:orderId/:itemIndex/status ──────────────────────
exports.updateServiceStatus = async (req, res) => {
  try {
    const { orderId, itemIndex } = req.params;
    const { status, note, rejectionReason } = req.body;

    if (!status) return res.status(400).json({ success: false, message: 'Status is required' });

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    if (order.orderType === 'Historical') {
      return res.status(400).json({ success: false, message: 'Historical orders are completed old data and disabled for workflow modification' });
    }
    
    const item = order.lineItems[itemIndex];
    if (!item) return res.status(404).json({ success: false, message: 'Service not found' });
    if (!canSeeJob(req, order, item)) return res.status(403).json({ success: false, message: 'This design job is assigned to another designer.' });

    if (!item.designerWorkflow) {
      item.designerWorkflow = {
        workflowType: 'DESIGN_CREATED',
        currentStatus: 'Assigned',
        statusHistory: [],
        assignedDesigners: [],
        revisionCount: 0
      };
    }

    const oldStatus = item.designerWorkflow.currentStatus;
    item.designerWorkflow.currentStatus = status;

    // A designer who picks up an unassigned job becomes its designer, so it counts in their reports.
    const wf = item.designerWorkflow;
    if (req.user.role === 'DESIGNER' && !(wf.assignedDesigners || []).length && !order.designAssignedTo) {
      wf.assignedDesigners = [{ userId: req.user._id, assignedAt: new Date(), role: 'PRIMARY' }];
      wf.assignedHow = 'Self';
    }
    if (status === 'In Progress' && !wf.startedAt) wf.startedAt = new Date();
    if (status === 'Demo Shared') wf.waitingClientSince = new Date();
    item.designerWorkflow.statusHistory.push({
      status,
      changedAt: new Date(),
      changedBy: req.user._id,
      note: note || (rejectionReason ? `Rejected: ${rejectionReason}` : '')
    });

    if (status === 'Revision Requested') {
      item.designerWorkflow.revisionCount = (item.designerWorkflow.revisionCount || 0) + 1;
    }
    
    if (status === 'Completed' || status === 'Client-Design Approved') {
      item.designerWorkflow.completedAt = new Date();
    }
    
    // Add timeline event to master order
    order.addTimelineEvent(
      'Service Status Updated',
      `${item.description} status changed to ${status}`,
      req.user
    );

    await order.save();

    // The design is finished: the job opens for production, so tell its managers.
    const FINISHED = ['Completed', 'Client-Design Approved'];
    if (FINISHED.includes(status) && !FINISHED.includes(oldStatus)) {
      const User = require('../../domains/users/user.model');
      const bosses = await User.find({ role: 'PRODUCTION_MANAGER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').lean();
      await require('../../services/designAssign.service').notify(bosses.map((u) => ({ recipient: u._id, sender: req.user._id, type: 'System', title: 'Design done, ready to print', message: `"${item.description}" for ${order.clientSnapshot?.company || order.clientSnapshot?.name || 'a client'} (${order.orderNumber}). Start it or transfer it.`.slice(0, 500), link: '/production/manager/queue' })));
    }

    // Check automation rule: if ALL services are completed, move order to In_Production
    const allCompleted = order.lineItems.every(li => 
      !li.designerWorkflow || ['Completed', 'Client-Design Approved'].includes(li.designerWorkflow.currentStatus)
    );

    if (allCompleted && order.status !== 'In_Production' && order.status !== 'Completed') {
      order.designStatus = 'Completed';
      await order.save();
      
      // Import workflow dynamically to avoid circular deps
      const orderWorkflow = require('../../workflows/order.workflow');
      const forceAdminUser = { _id: req.user._id, role: 'ADMIN', name: req.user.name };
      
      const getReqContext = (req) => ({
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        device: req.headers['user-agent']
      });

      try {
        await orderWorkflow.updateOrderStatus(order._id, 'In_Production', forceAdminUser, {}, getReqContext(req));
      } catch (wfErr) {
        console.error('Failed to auto-transition order:', wfErr.message);
      }
    }

    res.json({ success: true, data: mapToDesignerDTO(await Order.findById(orderId), itemIndex) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /api/design/services/:orderId/:itemIndex/files ────────────────────────
exports.uploadServiceFile = async (req, res) => {
  try {
    const { orderId, itemIndex } = req.params;
    const { type, notes } = req.body;
    let fileUrl = req.body.fileUrl;

    if (!type) {
      return res.status(400).json({ success: false, message: 'Type is required' });
    }

    const hostUrl = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    const uploaded = req.files?.designAsset?.[0];
    if (uploaded) {
      fileUrl = `${hostUrl}/uploads/design/${uploaded.filename}`;
    } else if (fileUrl) {
      fileUrl = await saveBase64ToFileIfDataUrl(fileUrl, 'design', req);
    }

    if (!fileUrl) {
      return res.status(400).json({ success: false, message: 'File is required' });
    }

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
    
    const item = order.lineItems[itemIndex];
    if (!item) return res.status(404).json({ success: false, message: 'Service not found' });
    if (!canSeeJob(req, order, item)) {
      if (uploaded?.path) require('fs').promises.unlink(uploaded.path).catch(() => {}); // don't keep a file nobody may attach
      return res.status(403).json({ success: false, message: 'This design job is assigned to another designer.' });
    }

    if (!item.serviceFiles) item.serviceFiles = [];

    item.serviceFiles.push({
      type,
      fileUrl,
      fileName: uploaded?.originalname,
      fileSize: uploaded?.size,
      uploadedBy: req.user._id,
      uploadedAt: new Date(),
      version: item.serviceFiles.filter(f => f.type === type).length + 1,
      notes
    });

    if (type === 'APPROVAL_PROOF') {
      if (!item.designerWorkflow) item.designerWorkflow = {};
      item.designerWorkflow.approvalUploadedAt = new Date();
    }

    order.addTimelineEvent(
      'Service File Uploaded',
      `File of type ${type} uploaded for ${item.description}`,
      req.user
    );

    await order.save();
    
    res.json({ success: true, data: mapToDesignerDTO(await Order.findById(orderId), itemIndex) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const { paginate, formatPaginatedResponse } = require('../../utils/pagination');

// ── GET /api/design/assets ─────────────────────────────────────────────────────
exports.getAssets = async (req, res) => {
  try {
    const { category, search } = req.query;
    const { page, limit, skip, sort } = paginate(req.query);
    let query = {};

    if (category && category !== 'All' && category !== 'Approved Design Archives') {
      query.category = category;
    }
    if (search) query.$text = { $search: search };

    // Example logic: if designer, only show global assets or assets created by them
    if (req.user.role === 'DESIGNER') {
      query.$or = [{ isGlobal: true }, { createdBy: req.user._id }];
    }

    const [assets, totalAssets] = await Promise.all([
      DesignAsset.find(query).populate('createdBy', 'name email').sort(sort).skip(skip).limit(limit).lean(),
      DesignAsset.countDocuments(query)
    ]);
    
    // Fetch completed order line items to display as assets (skipping pagination on this combined virtual list for now, but keeping limits)
    const Order = require('../../domains/orders/order.model');
    const orders = await Order.find({
      'lineItems.designerWorkflow.currentStatus': { $in: ['Completed', 'Client-Design Approved'] }
    }).populate('salesExec clientSnapshot');
    
    const completedServices = [];
    orders.forEach(order => {
      order.lineItems.forEach(item => {
        if (['Completed', 'Client-Design Approved'].includes(item.designerWorkflow?.currentStatus)) {
          // Check category filter
          if (category && category !== 'All' && category !== 'Approved Design Archives') return;
          
          // Check search filter
          if (search && !item.description.toLowerCase().includes(search.toLowerCase()) && 
              !(order.clientSnapshot?.company || '').toLowerCase().includes(search.toLowerCase())) return;

          // Find the relevant file (FINAL or APPROVAL_PROOF or CLIENT_UPLOAD)
          const file = item.serviceFiles?.find(f => f.type === 'FINAL') || 
                       item.serviceFiles?.find(f => f.type === 'APPROVAL_PROOF') || 
                       item.serviceFiles?.find(f => f.type === 'CLIENT_UPLOAD');
          
          completedServices.push({
            _id: `${order._id}-${item._id}`,
            title: item.description,
            description: `Order: ${order.orderNumber || order._id}`,
            category: 'Approved Design Archives',
            fileUrl: file?.fileUrl || '',
            fileType: file?.fileUrl?.startsWith('data:image') ? 'image/png' : 'application/pdf',
            tags: ['Completed', order.orderType || 'General'],
            brand: order.clientSnapshot?.company || 'N/A',
            createdAt: item.designerWorkflow?.completedAt || order.createdAt
          });
        }
      });
    });

    const combinedData = [...assets, ...completedServices].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(formatPaginatedResponse(combinedData, totalAssets + completedServices.length, page, limit));
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /api/design/assets ────────────────────────────────────────────────────
exports.createAsset = async (req, res) => {
  try {
    let fileUrl = req.body.fileUrl;
    const hostUrl = `${req.protocol}://${req.get('host')}`;
    if (req.files && req.files.designAsset && req.files.designAsset[0]) {
      fileUrl = `${hostUrl}/uploads/design/${req.files.designAsset[0].filename}`;
    }

    const asset = new DesignAsset({
      ...req.body,
      fileUrl,
      createdBy: req.user._id
    });
    await asset.save();
    res.status(201).json({ success: true, data: asset });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── Designer reports ───────────────────────────────────────────────────────────
// A designer sees only their own work. Leaders may pick a designer (?designer=id) or see everyone.
const DESIGN_LEADERS = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const designStatsSvc = require('../../services/designStats.service');
const reportScope = (req) => {
  if (!DESIGN_LEADERS.includes(req.user.role) && !req.canManageDesign) return { designerId: req.user._id };
  const picked = designStatsSvc.toId(req.query.designer);
  return { designerId: picked || null };
};
const reportTz = (req) => {
  const tz = String(req.headers['x-timezone'] || req.query.tz || 'Asia/Kolkata');
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { return 'Asia/Kolkata'; }
};

// GET /api/design/reports/stats?month=YYYY-MM | year=YYYY | from&to
exports.getReportStats = async (req, res) => {
  try {
    const { month, year, from, to } = req.query;
    const data = await designStatsSvc.designStats({ ...reportScope(req), period: { month, year, from, to }, tz: reportTz(req) });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/design/reports/clients
exports.getClientBoard = async (req, res) => {
  try {
    res.json({ success: true, data: await designStatsSvc.clientBoard(reportScope(req)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/design/reports/proofs
exports.getProofs = async (req, res) => {
  try {
    res.json({ success: true, data: await designStatsSvc.proofList(reportScope(req)) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/design/designers (leaders only): who can be picked on the report pages
exports.getDesigners = async (req, res) => {
  try {
    if (!DESIGN_LEADERS.includes(req.user.role) && !req.canManageDesign) return res.json({ success: true, data: [] });
    const User = require('../../domains/users/user.model');
    const list = await User.find({ role: 'DESIGNER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('name').sort({ name: 1 }).lean();
    res.json({ success: true, data: list });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── Job details, assigning, transfers, away days, timing and rules ─────────────
const da = require('../../services/designAssign.service');
const UserModel = () => require('../../domains/users/user.model');
const DesignerAway = () => require('../../domains/design/designerAway.model');
const DONE_STATES = da.DONE;
const designerIdsOf = da.designerIdsOf;
const fail = (res, err) => res.status(err.status || 500).json({ success: false, message: err.message });
const httpError = (status, message) => Object.assign(new Error(message), { status });

// Runs before every design route: knows the rules and whether this person manages design work.
exports.loadDesignRole = async (req, res, next) => {
  try {
    req.designSettings = await da.getSettings();
    req.canManageDesign = da.canManage(req.user, req.designSettings);
    next();
  } catch (err) { fail(res, err); }
};
const needManager = (req) => { if (!req.canManageDesign) throw httpError(403, 'Only design managers can do this.'); };

/**
 * A designer sees their own jobs, and open jobs nobody has yet so they can pick one up.
 * A finished job without a designer (from an old orders sheet) is nobody's work, so it is not shown.
 */
const isOwnOrOpen = (req, order, item) => {
  if (req.user.role !== 'DESIGNER') return true;
  const ids = designerIdsOf(order, item);
  return ids.length ? ids.includes(String(req.user._id)) : !da.DONE.includes(item.designerWorkflow?.currentStatus);
};
/** Opening one job: a design lead may open anyone's. */
const canSeeJob = (req, order, item) => !!req.canManageDesign || isOwnOrOpen(req, order, item);

const timingOf = (wf, settings) => {
  const estimate = da.estimateOf(wf, settings);
  const worked = da.workedMinutes(wf, settings);
  return { size: wf?.size || null, estimateMinutes: estimate, estimateSet: !!(wf?.size || wf?.estimateMinutes), workedMinutes: worked };
};

// GET /api/design/services/:orderId/:itemIndex
exports.getServiceDetail = async (req, res) => {
  try {
    const { orderId, itemIndex } = req.params;
    if (!mongoose.isValidObjectId(orderId)) return res.status(404).json({ success: false, message: 'Design job not found.' });
    const order = await Order.findById(orderId)
      .populate('salesExec', 'name phone')
      .populate('lineItems.designerWorkflow.assignedDesigners.userId', 'name')
      .populate('lineItems.designerWorkflow.statusHistory.changedBy', 'name role')
      .populate('lineItems.serviceFiles.uploadedBy', 'name')
      .populate('designAssignedTo', 'name')
      .lean();
    const item = order?.lineItems?.[Number(itemIndex)];
    if (!item) return res.status(404).json({ success: false, message: 'Design job not found.' });
    if (!canSeeJob(req, order, item)) return res.status(403).json({ success: false, message: 'This design job is assigned to another designer.' });

    const s = req.designSettings;
    const wf = item.designerWorkflow || {};
    const designers = (wf.assignedDesigners || []).length
      ? wf.assignedDesigners.map((d) => ({ _id: d.userId?._id || d.userId, name: d.userId?.name || 'Designer', assignedAt: d.assignedAt }))
      : order.designAssignedTo ? [{ _id: order.designAssignedTo._id, name: order.designAssignedTo.name, assignedAt: null, wholeOrder: true }] : [];

    // The client's other open designs, so one designer can handle them together.
    const key = da.clientKey(order);
    const or = [{ _id: order._id }];
    if (order.client) or.push({ client: order.client });
    const phone = String(order.clientSnapshot?.phone || '').replace(/\D/g, '').slice(-10);
    if (phone.length >= 6) or.push({ 'clientSnapshot.phone': { $regex: `${phone}$` } });
    const siblings = await Order.find({ $or: or, 'lineItems.designerWorkflow': { $exists: true }, status: { $nin: ['Draft', 'Pending_Approval', 'Cancelled'] } })
      .select('orderNumber client clientSnapshot lineItems.description lineItems.designerWorkflow designAssignedTo').populate('lineItems.designerWorkflow.assignedDesigners.userId', 'name').populate('designAssignedTo', 'name').lean();
    const clientJobs = [];
    for (const o of siblings) {
      if (da.clientKey(o) !== key) continue;
      o.lineItems.forEach((li, i) => {
        if (!li.designerWorkflow || DONE_STATES.includes(li.designerWorkflow.currentStatus)) return;
        if (String(o._id) === String(order._id) && i === Number(itemIndex)) return;
        const own = (li.designerWorkflow.assignedDesigners || []).map((d) => d.userId?.name).filter(Boolean);
        clientJobs.push({ orderId: o._id, itemIndex: i, orderNumber: o.orderNumber, description: li.description, status: li.designerWorkflow.currentStatus, designer: own.join(', ') || o.designAssignedTo?.name || '' });
      });
    }

    res.json({
      success: true,
      data: {
        orderId: order._id,
        orderNumber: order.orderNumber,
        itemIndex: Number(itemIndex),
        itemCount: order.lineItems.length,
        description: item.description,
        quantity: item.quantity,
        size: [item.width, item.height].filter(Boolean).join(' x ') || item.size || '',
        requirements: wf.requirements || item.notes || item.specifications || '',
        orderNotes: order.notes || order.specialInstructions || '',
        client: {
          name: order.clientSnapshot?.name || '',
          company: order.clientSnapshot?.company || '',
          phone: order.clientSnapshot?.phone || '',
          email: order.clientSnapshot?.email || '',
          address: order.clientSnapshot?.address || '',
        },
        salesExec: order.salesExec ? { name: order.salesExec.name, phone: order.salesExec.phone } : null,
        people: (await orderPeople.peopleOf([order._id], { phone: true })).get(String(order._id)) || null,
        status: wf.currentStatus || 'Assigned',
        remarks: wf.remarks || [],
        workflowType: wf.workflowType || 'DESIGN_CREATED',
        priority: wf.priority || 'Normal',
        revisionCount: wf.revisionCount || 0,
        startedAt: wf.startedAt || null,
        completedAt: wf.completedAt || null,
        due: item.deliveryDate || wf.deadline || order.deliveryDate || null,
        designers,
        assignedHow: wf.assignedHow || (designers.length ? 'Auto' : null),
        timing: timingOf(wf, s),
        sizeMinutes: s.sizeMinutes,
        clientJobs,
        history: (wf.statusHistory || []).map((h) => ({ status: h.status, at: h.changedAt, by: h.changedBy?.name || '', note: h.note || '' })),
        files: (item.serviceFiles || []).map((f) => ({ type: f.type, url: f.fileUrl, name: f.fileName || '', size: f.fileSize || 0, at: f.uploadedAt, by: f.uploadedBy?.name || '', version: f.version || 1 })),
        canAssign: req.canManageDesign,
        canTransfer: req.user.role === 'DESIGNER' && designers.some((d) => String(d._id) === String(req.user._id)),
      },
    });
  } catch (err) { fail(res, err); }
};

// Moves the listed jobs to one designer. Used by managers (assign/move) and designers (transfer).
async function moveJobs({ jobs, designerId, note, actor, how, onlyFrom, allowAway, settings }) {
  if (!mongoose.isValidObjectId(designerId)) throw httpError(400, 'Pick a designer.');
  const designer = await UserModel().findById(designerId).select('name role status').lean();
  if (!designer || designer.role !== 'DESIGNER') throw httpError(400, 'Pick a designer.');
  if (!['ACTIVE', 'PROBATION'].includes(designer.status)) throw httpError(400, `${designer.name} is not active, so they can't take new work.`);
  const day = await da.designerDay(da.dayKey(new Date(), settings.tzOffsetMinutes), settings);
  const awayToday = day[String(designer._id)]?.away;
  if (awayToday && !allowAway) throw httpError(400, `${designer.name} is away today (${day[String(designer._id)].reason}). Pick someone who is in.`);

  const byOrder = {};
  for (const j of jobs) {
    if (!mongoose.isValidObjectId(j.orderId)) continue;
    (byOrder[j.orderId] ||= new Set()).add(Number(j.itemIndex));
  }
  const moved = [];
  const skipped = [];
  const previous = new Map(); // old designer id -> jobs taken from them
  const names = Object.fromEntries(Object.values(day).map((d) => [String(d._id), d.name]));
  for (const [orderId, indexes] of Object.entries(byOrder)) {
    const order = await Order.findById(orderId);
    if (!order) { skipped.push({ orderId, reason: 'Order not found' }); continue; }
    const wholeOrderDesigner = order.designAssignedTo ? String(order.designAssignedTo) : null;
    // The order-level designer becomes each item's own designer, so one item can move alone.
    if (wholeOrderDesigner) {
      order.lineItems.forEach((li) => {
        if (li.designerWorkflow && !(li.designerWorkflow.assignedDesigners || []).length) {
          li.designerWorkflow.assignedDesigners = [{ userId: order.designAssignedTo, assignedAt: new Date(), role: 'PRIMARY' }];
        }
      });
    }
    for (const idx of indexes) {
      const item = order.lineItems[idx];
      if (!item?.designerWorkflow) { skipped.push({ orderId, itemIndex: idx, reason: 'Job not found' }); continue; }
      const wf = item.designerWorkflow;
      if (DONE_STATES.includes(wf.currentStatus)) { skipped.push({ orderId, itemIndex: idx, description: item.description, reason: 'Already finished' }); continue; }
      const from = (wf.assignedDesigners || []).map((d) => String(d.userId));
      if (onlyFrom && !from.includes(String(onlyFrom))) { skipped.push({ orderId, itemIndex: idx, description: item.description, reason: 'Not your job' }); continue; }
      if (from.length === 1 && from[0] === String(designer._id)) { skipped.push({ orderId, itemIndex: idx, description: item.description, reason: `Already with ${designer.name}` }); continue; }
      let fromNames = from.map((id) => names[id]).filter(Boolean);
      if (fromNames.length < from.length) fromNames = (await UserModel().find({ _id: { $in: from } }).select('name').lean()).map((u) => u.name);
      wf.assignedDesigners = [{ userId: designer._id, assignedAt: new Date(), role: 'PRIMARY' }];
      wf.assignedHow = how;
      const words = fromNames.length ? `${how === 'Transfer' ? 'Transferred' : 'Moved'} from ${fromNames.join(', ')} to ${designer.name}` : `Assigned to ${designer.name}`;
      wf.statusHistory.push({ status: wf.currentStatus || 'Assigned', changedAt: new Date(), changedBy: actor._id, note: note ? `${words}: ${note}` : words });
      order.addTimelineEvent(fromNames.length ? 'Design Transferred' : 'Designer Assigned', `${item.description}: ${words}`, actor);
      const entry = { orderId, itemIndex: idx, orderNumber: order.orderNumber, description: item.description, from: fromNames.join(', ') };
      moved.push(entry);
      for (const id of from) { if (id !== String(designer._id)) (previous.get(id) || previous.set(id, []).get(id)).push(entry); }
    }
    if (wholeOrderDesigner) order.designAssignedTo = undefined;
    order.markModified('lineItems');
    await order.save();
  }

  // Bell alerts: the new designer gets the work; the old one, and leads for transfers, are told.
  const notes = [];
  if (moved.length) {
    const list = moved.slice(0, 3).map((m) => m.description).join(', ') + (moved.length > 3 ? ` and ${moved.length - 3} more` : '');
    notes.push({ recipient: designer._id, sender: actor._id, type: 'System', title: moved.length === 1 ? 'New design job for you' : `${moved.length} design jobs for you`, message: `${actor.name} ${how === 'Transfer' ? 'handed over' : 'gave you'}: ${list}.${note ? ` Note: ${note}` : ''}`.slice(0, 500), link: '/design/work?tab=assigned' });
    for (const [id, mine] of previous) {
      if (id === String(actor._id)) continue;
      notes.push({ recipient: id, sender: actor._id, type: 'System', title: 'Design work moved', message: `${actor.name} moved ${mine.length === 1 ? `"${mine[0].description}"` : `${mine.length} jobs`} to ${designer.name}.`, link: '/design/work' });
    }
    if (how === 'Transfer') {
      for (const lead of settings.leads || []) {
        if ([String(actor._id), String(designer._id)].includes(String(lead))) continue;
        notes.push({ recipient: lead, sender: actor._id, type: 'System', title: 'Design work transferred', message: `${actor.name} handed ${moved.length === 1 ? `"${moved[0].description}"` : `${moved.length} jobs`} to ${designer.name}.${note ? ` Reason: ${note}` : ''}`.slice(0, 500), link: '/design/assign' });
      }
    }
  }
  await da.notify(notes);
  return { designer: { _id: designer._id, name: designer.name, awayToday: !!awayToday }, moved, skipped };
}

// PATCH /api/design/services/:orderId/:itemIndex/assign  { designerId, note }  (managers)
exports.assignService = async (req, res) => {
  try {
    if (!req.canManageDesign) return res.status(403).json({ success: false, message: 'Only design managers can assign or move design work.' });
    const out = await moveJobs({ jobs: [{ orderId: req.params.orderId, itemIndex: req.params.itemIndex }], designerId: req.body.designerId, note: String(req.body.note || '').slice(0, 300), actor: req.user, how: 'Manager', allowAway: true, settings: req.designSettings });
    if (!out.moved.length) return res.status(400).json({ success: false, message: out.skipped[0]?.reason || 'Nothing was moved.' });
    res.json({ success: true, message: `${out.moved[0].description} is now with ${out.designer.name}.${out.designer.awayToday ? ' Note: they are away today.' : ''}`, data: out });
  } catch (err) { fail(res, err); }
};

// POST /api/design/assign  { jobs: [{ orderId, itemIndex }], designerId, note }  (managers)
exports.assignMany = async (req, res) => {
  try {
    if (!req.canManageDesign) return res.status(403).json({ success: false, message: 'Only design managers can assign or move design work.' });
    const jobs = Array.isArray(req.body.jobs) ? req.body.jobs.slice(0, 300) : [];
    if (!jobs.length) return res.status(400).json({ success: false, message: 'Pick at least one design job.' });
    const out = await moveJobs({ jobs, designerId: req.body.designerId, note: String(req.body.note || '').slice(0, 300), actor: req.user, how: 'Manager', allowAway: true, settings: req.designSettings });
    res.json({ success: true, message: `${out.moved.length} ${out.moved.length === 1 ? 'job' : 'jobs'} now with ${out.designer.name}.${out.skipped.length ? ` ${out.skipped.length} skipped.` : ''}${out.designer.awayToday ? ' Note: they are away today.' : ''}`, data: out });
  } catch (err) { fail(res, err); }
};

// POST /api/design/transfer  { jobs, designerId, reason }  (a designer hands their own jobs to a colleague)
exports.transferWork = async (req, res) => {
  try {
    if (req.user.role !== 'DESIGNER') return res.status(403).json({ success: false, message: 'Transfers are for designers. Managers can move work from the Design team page.' });
    const reason = String(req.body.reason || '').trim().slice(0, 300);
    if (reason.length < 3) return res.status(400).json({ success: false, message: 'Say why you are handing this over, so your colleague knows.' });
    if (String(req.body.designerId) === String(req.user._id)) return res.status(400).json({ success: false, message: 'Pick a colleague, not yourself.' });
    const jobs = Array.isArray(req.body.jobs) ? req.body.jobs.slice(0, 200) : [];
    if (!jobs.length) return res.status(400).json({ success: false, message: 'Pick at least one job to hand over.' });
    const out = await moveJobs({ jobs, designerId: req.body.designerId, note: reason, actor: req.user, how: 'Transfer', onlyFrom: req.user._id, allowAway: false, settings: req.designSettings });
    if (!out.moved.length) return res.status(400).json({ success: false, message: out.skipped[0]?.reason || 'Nothing was handed over.' });
    res.json({ success: true, message: `${out.moved.length} ${out.moved.length === 1 ? 'job' : 'jobs'} handed to ${out.designer.name}. They've been told.`, data: out });
  } catch (err) { fail(res, err); }
};

// Every open design job with its client, timing and designer. Shared by the board and the transfer page.
async function openJobs(settings, filter = {}) {
  const orders = await Order.find({ 'lineItems.designerWorkflow': { $exists: true }, status: { $nin: CLOSED }, orderType: { $ne: 'Historical' }, ...filter })
    .select('orderNumber client clientSnapshot lineItems.description lineItems.deliveryDate lineItems.designerWorkflow deliveryDate designAssignedTo createdAt').lean();
  const now = new Date();
  const jobs = [];
  for (const o of orders) {
    o.lineItems.forEach((item, i) => {
      const wf = item.designerWorkflow;
      if (!wf || DONE_STATES.includes(wf.currentStatus)) return;
      const due = item.deliveryDate || wf.deadline || o.deliveryDate || null;
      jobs.push({
        orderId: o._id, orderNumber: o.orderNumber, itemIndex: i, description: item.description,
        clientKey: da.clientKey(o), client: o.clientSnapshot?.company || o.clientSnapshot?.name || 'Client', clientPerson: o.clientSnapshot?.company ? o.clientSnapshot?.name || '' : '',
        status: wf.currentStatus || 'Assigned', priority: wf.priority || 'Normal', due,
        late: !!due && new Date(new Date(due).setHours(23, 59, 59, 999)) < now,
        designerIds: designerIdsOf(o, item), how: wf.assignedHow || null, waitingSince: o.createdAt,
        ...timingOf(wf, settings),
      });
    });
  }
  return jobs;
}

// GET /api/design/assignment-board: open jobs (grouped by client on screen) and each designer's load today.
exports.getAssignmentBoard = async (req, res) => {
  try {
    needManager(req);
    const s = req.designSettings;
    const [jobs, day] = await Promise.all([openJobs(s), da.designerDay(da.dayKey(new Date(), s.tzOffsetMinutes), s)]);
    const load = Object.fromEntries(Object.values(day).map((d) => [String(d._id), { ...d, open: 0, minutes: 0, assigned: 0, inProgress: 0, waitingClient: 0, revisions: 0, late: 0, urgent: 0, clients: new Set() }]));
    for (const j of jobs) {
      j.designerNames = j.designerIds.map((id) => load[id]?.name || 'Inactive designer');
      for (const id of j.designerIds) {
        const l = load[id]; if (!l) continue;
        l.open++; l.minutes += Math.max(0, j.estimateMinutes - j.workedMinutes); l.clients.add(j.clientKey);
        if (j.late) l.late++; if (j.priority === 'Urgent') l.urgent++;
        if (j.status === 'Assigned') l.assigned++; else if (j.status === 'In Progress') l.inProgress++;
        else if (j.status === 'Demo Shared') l.waitingClient++; else if (j.status === 'Revision Requested' || j.status === 'Client-Design Rejected') l.revisions++;
      }
    }
    const rank = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
    jobs.sort((a, b) => (a.designerIds.length - b.designerIds.length) || (Number(b.late) - Number(a.late)) || ((rank[a.priority] ?? 2) - (rank[b.priority] ?? 2)) || (new Date(a.due || 8.64e15) - new Date(b.due || 8.64e15)));
    const designers = Object.values(load).map((l) => ({ ...l, clients: l.clients.size })).sort((a, b) => Number(a.away) - Number(b.away) || b.open - a.open);
    res.json({ success: true, data: { designers, jobs, unassigned: jobs.filter((j) => !j.designerIds.length).length, autoAssign: s.autoAssign, mode: s.mode } });
  } catch (err) { fail(res, err); }
};

// GET /api/design/me: what this person may do, and (for designers) colleagues to hand work to.
exports.getMyDesignRole = async (req, res) => {
  try {
    const s = req.designSettings;
    const today = da.dayKey(new Date(), s.tzOffsetMinutes);
    const day = await da.designerDay(today, s);
    const out = { canManage: req.canManageDesign, canChangeRules: da.canChangeRules(req.user), isLead: da.isLead(req.user, s), today, autoAssign: s.autoAssign, workDays: s.workDays };
    if (req.user.role === 'DESIGNER') {
      const weekEnd = new Date(new Date(`${today}T00:00:00Z`).getTime() + 6 * 864e5);
      const [load, mine, myAway, myLeave] = await Promise.all([
        da.openLoad(s),
        openJobs(s),
        DesignerAway().find({ user: req.user._id, date: { $gte: today } }).sort({ date: 1 }).limit(14).lean(),
        require('../../domains/hr/leave.model').find({ employee: req.user._id, status: { $in: ['HR_APPROVED', 'ADMIN_APPROVED'] }, fromDate: { $lte: weekEnd }, toDate: { $gte: new Date(`${today}T00:00:00Z`) } }).select('fromDate toDate leaveType').lean(),
      ]);
      out.me = day[String(req.user._id)] || null;
      out.myAwayDays = myAway.map((a) => ({ date: a.date, reason: a.reason }));
      // Approved leave in the next 7 days, one entry per day: shown locked on the day strip.
      out.myLeaveDays = [];
      for (const l of myLeave) {
        for (let t = new Date(l.fromDate).getTime(); t <= new Date(l.toDate).getTime(); t += 864e5) {
          const key = new Date(t).toISOString().slice(0, 10);
          if (key >= today && key <= weekEnd.toISOString().slice(0, 10)) out.myLeaveDays.push({ date: key, type: l.leaveType });
        }
      }
      out.colleagues = Object.values(day).filter((d) => String(d._id) !== String(req.user._id))
        .map((d) => ({ _id: d._id, name: d.name, away: d.away, reason: d.reason, open: load[String(d._id)]?.jobs || 0, minutes: load[String(d._id)]?.minutes || 0 }))
        .sort((a, b) => Number(a.away) - Number(b.away) || a.minutes - b.minutes);
      out.myJobs = mine.filter((j) => j.designerIds.includes(String(req.user._id)));
    }
    res.json({ success: true, data: out });
  } catch (err) { fail(res, err); }
};

// GET /api/design/team?from=YYYY-MM-DD: rules, each designer's next 7 days, load and time accuracy.
exports.getTeam = async (req, res) => {
  try {
    needManager(req);
    const s = req.designSettings;
    const today = da.dayKey(new Date(), s.tzOffsetMinutes);
    const days = Array.from({ length: 7 }, (_, i) => new Date(new Date(`${today}T00:00:00Z`).getTime() + i * 864e5).toISOString().slice(0, 10));
    const [week, load, done] = await Promise.all([
      Promise.all(days.map((d) => da.designerDay(d, s))),
      da.openLoad(s),
      Order.find({ 'lineItems.designerWorkflow.completedAt': { $gte: new Date(Date.now() - 30 * 864e5) } }).select('lineItems.designerWorkflow designAssignedTo').lean(),
    ]);
    // Time accuracy over the last 30 days: finished designs, worked time vs expected.
    const acc = {};
    for (const o of done) {
      o.lineItems.forEach((li) => {
        const wf = li.designerWorkflow;
        if (!wf?.completedAt || !DONE_STATES.includes(wf.currentStatus) || new Date(wf.completedAt) < new Date(Date.now() - 30 * 864e5)) return;
        const worked = da.workedMinutes(wf, s);
        if (!worked) return;
        for (const id of designerIdsOf(o, li)) {
          const a = (acc[id] ||= { finished: 0, worked: 0, expected: 0 });
          a.finished++; a.worked += worked; a.expected += da.estimateOf(wf, s);
        }
      });
    }
    const designers = Object.values(week[0]).map((d) => {
      const id = String(d._id);
      return {
        _id: d._id, name: d.name, phone: d.phone, lead: d.lead,
        today: { away: d.away, reason: d.reason, source: d.source },
        week: days.map((date, i) => ({ date, away: week[i][id]?.away || false, reason: week[i][id]?.reason || '', source: week[i][id]?.source || null })),
        open: load[id]?.jobs || 0, minutes: load[id]?.minutes || 0,
        last30: acc[id] ? { finished: acc[id].finished, avgWorked: Math.round(acc[id].worked / acc[id].finished), avgExpected: Math.round(acc[id].expected / acc[id].finished) } : null,
      };
    });
    res.json({
      success: true,
      data: {
        today, days, designers,
        settings: { autoAssign: s.autoAssign, mode: s.mode, keepClientTogether: s.keepClientTogether, sizeMinutes: s.sizeMinutes, workStart: s.workStart, workEnd: s.workEnd, workDays: s.workDays, updatedAt: s.updatedAt },
        canChangeRules: da.canChangeRules(req.user),
      },
    });
  } catch (err) { fail(res, err); }
};

// PUT /api/design/settings  (owners: admin, CEO, COO, branch head)
exports.updateSettings = async (req, res) => {
  try {
    if (!da.canChangeRules(req.user)) return res.status(403).json({ success: false, message: 'Only Admin, CEO, COO or a branch head can change the assignment rules.' });
    const s = req.designSettings;
    const b = req.body || {};
    if (typeof b.autoAssign === 'boolean') s.autoAssign = b.autoAssign;
    if (['TURNS', 'LEAST_BUSY'].includes(b.mode)) s.mode = b.mode;
    if (typeof b.keepClientTogether === 'boolean') s.keepClientTogether = b.keepClientTogether;
    if (b.sizeMinutes) {
      for (const k of da.SIZES) {
        const v = Number(b.sizeMinutes[k]);
        if (b.sizeMinutes[k] !== undefined && !(v >= 5 && v <= 60 * 80)) return res.status(400).json({ success: false, message: `${k} must be between 5 minutes and 80 hours.` });
        if (b.sizeMinutes[k] !== undefined) s.sizeMinutes[k] = Math.round(v);
      }
      if (!(s.sizeMinutes.Simple <= s.sizeMinutes.Medium && s.sizeMinutes.Medium <= s.sizeMinutes.Complex)) return res.status(400).json({ success: false, message: 'Simple should take less time than Medium, and Medium less than Complex.' });
    }
    for (const k of ['workStart', 'workEnd']) {
      if (b[k] !== undefined) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b[k])) return res.status(400).json({ success: false, message: 'Use 24-hour time like 09:30.' }); s[k] = b[k]; }
    }
    if (s.workStart >= s.workEnd) return res.status(400).json({ success: false, message: 'The work day must end after it starts.' });
    if (Array.isArray(b.workDays)) s.workDays = [...new Set(b.workDays.map(Number).filter((d) => d >= 0 && d <= 6))];
    if (Array.isArray(b.leads)) {
      const ok = await UserModel().find({ _id: { $in: b.leads.filter((x) => mongoose.isValidObjectId(x)) }, role: 'DESIGNER' }).select('_id').lean();
      s.leads = ok.map((u) => u._id);
    }
    s.updatedBy = req.user._id;
    await s.save();
    res.json({ success: true, message: 'Saved.', data: s });
  } catch (err) { fail(res, err); }
};

// POST /api/design/away  { userId?, dates: [YYYY-MM-DD], reason }  — managers for anyone, designers for themselves
exports.setAway = async (req, res) => {
  try {
    const s = req.designSettings;
    const userId = req.body.userId && req.canManageDesign ? req.body.userId : req.user._id;
    if (req.user.role !== 'DESIGNER' && !req.canManageDesign) return res.status(403).json({ success: false, message: 'Not allowed.' });
    if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ success: false, message: 'Pick a designer.' });
    const who = await UserModel().findById(userId).select('name role').lean();
    if (who?.role !== 'DESIGNER') return res.status(400).json({ success: false, message: 'Pick a designer.' });
    const today = da.dayKey(new Date(), s.tzOffsetMinutes);
    const dates = [...new Set((req.body.dates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))];
    if (!dates.length) return res.status(400).json({ success: false, message: 'Pick at least one day.' });
    if (dates.some((d) => d < today)) return res.status(400).json({ success: false, message: "Past days can't be changed." });
    if (dates.length > 31) return res.status(400).json({ success: false, message: 'Pick 31 days or fewer. For longer, apply for leave.' });
    const reason = String(req.body.reason || 'Away').trim().slice(0, 120) || 'Away';
    for (const date of dates) await DesignerAway().updateOne({ user: userId, date }, { $set: { reason, setBy: req.user._id } }, { upsert: true });
    // Tell the leads when a designer marks themselves away.
    if (String(userId) === String(req.user._id)) {
      await da.notify((s.leads || []).filter((l) => String(l) !== String(req.user._id)).map((l) => ({ recipient: l, sender: req.user._id, type: 'System', title: `${who.name} is away`, message: `${who.name} won't get new designs on ${dates.join(', ')}. Reason: ${reason}.`, link: '/design/assign' })));
    }
    res.json({ success: true, message: `${who.name} won't get new designs on ${dates.length === 1 ? 'that day' : `those ${dates.length} days`}.` });
  } catch (err) { fail(res, err); }
};

// DELETE /api/design/away/:userId/:date
exports.clearAway = async (req, res) => {
  try {
    const { userId, date } = req.params;
    if (String(userId) !== String(req.user._id) && !req.canManageDesign) return res.status(403).json({ success: false, message: 'Not allowed.' });
    const r = await DesignerAway().deleteOne({ user: userId, date });
    res.json({ success: true, message: r.deletedCount ? 'Back to work that day.' : 'That day was not marked away.' });
  } catch (err) { fail(res, err); }
};

// PATCH /api/design/services/:orderId/:itemIndex/estimate  { size, estimateMinutes }  (managers)
exports.setEstimate = async (req, res) => {
  try {
    needManager(req);
    const { size } = req.body;
    const minutes = req.body.estimateMinutes === null || req.body.estimateMinutes === '' || req.body.estimateMinutes === undefined ? null : Math.round(Number(req.body.estimateMinutes));
    if (size && !da.SIZES.includes(size)) return res.status(400).json({ success: false, message: 'Size must be Simple, Medium or Complex.' });
    if (minutes !== null && !(minutes >= 5 && minutes <= 60 * 80)) return res.status(400).json({ success: false, message: 'Expected time must be between 5 minutes and 80 hours.' });
    const order = await Order.findById(req.params.orderId);
    const item = order?.lineItems?.[Number(req.params.itemIndex)];
    if (!item?.designerWorkflow) return res.status(404).json({ success: false, message: 'Design job not found.' });
    const wf = item.designerWorkflow;
    if (size) wf.size = size;
    wf.estimateMinutes = minutes || undefined;
    order.markModified('lineItems');
    await order.save();
    res.json({ success: true, message: 'Expected time saved.', data: timingOf(wf, req.designSettings) });
  } catch (err) { fail(res, err); }
};

// POST /api/design/services/:orderId/:itemIndex/remarks  { tag, text }
// Anyone who can see the job can add one. Delays and client issues also tell the salesperson and the design leads.
const REMARK_TAGS = ['Delay', 'Client issue', 'Waiting for info', 'Note'];
exports.addRemark = async (req, res) => {
  try {
    const tag = REMARK_TAGS.includes(req.body.tag) ? req.body.tag : 'Note';
    const text = String(req.body.text || '').trim();
    if (text.length < 3) return res.status(400).json({ success: false, message: 'Write a few words about it.' });
    if (text.length > 300) return res.status(400).json({ success: false, message: 'Keep it under 300 characters.' });
    if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ success: false, message: 'Design job not found.' });
    const order = await Order.findById(req.params.orderId);
    const item = order?.lineItems?.[Number(req.params.itemIndex)];
    if (!item?.designerWorkflow) return res.status(404).json({ success: false, message: 'Design job not found.' });
    if (!canSeeJob(req, order, item)) return res.status(403).json({ success: false, message: 'This design job is assigned to another designer.' });
    const wf = item.designerWorkflow;
    wf.remarks = wf.remarks || [];
    wf.remarks.push({ tag, text, by: req.user._id, byName: req.user.name, at: new Date() });
    order.markModified('lineItems');
    await order.save();

    if (tag === 'Delay' || tag === 'Client issue') {
      const to = new Set((req.designSettings?.leads || []).map(String));
      if (contactOf(order)) to.add(String(contactOf(order)));
      to.delete(String(req.user._id));
      const client = order.clientSnapshot?.company || order.clientSnapshot?.name || 'client';
      await da.notify([...to].map((r) => ({ recipient: r, sender: req.user._id, type: 'System', title: `${tag}: ${item.description}`.slice(0, 120), message: `${req.user.name} on ${order.orderNumber} (${client}): ${text}`.slice(0, 500), link: `/design/services/${order._id}/${req.params.itemIndex}` })));
    }
    res.status(201).json({ success: true, message: 'Remark saved.', data: wf.remarks[wf.remarks.length - 1] });
  } catch (err) { fail(res, err); }
};

// POST /api/design/assign-waiting: run the rules now for every job still without a designer (managers)
exports.assignWaiting = async (req, res) => {
  try {
    needManager(req);
    const orders = await Order.find({ 'lineItems.designerWorkflow': { $exists: true }, status: { $nin: CLOSED }, orderType: { $ne: 'Historical' }, designAssignedTo: null });
    let jobs = 0; const people = {};
    for (const o of orders) {
      const r = await da.autoAssignOrder(o, req.user, { force: true });
      if (r.assigned) { jobs += r.count; people[r.designer.name] = (people[r.designer.name] || 0) + r.count; await o.save(); }
    }
    const who = Object.entries(people).map(([n, c]) => `${n} ${c}`).join(', ');
    res.json({ success: true, message: jobs ? `${jobs} ${jobs === 1 ? 'job' : 'jobs'} assigned: ${who}.` : 'No waiting jobs could be assigned. Check that someone is in today.', data: { jobs, people } });
  } catch (err) { fail(res, err); }
};

// The handover service gives a leaver's design jobs out the same way.
exports.moveJobs = moveJobs;
