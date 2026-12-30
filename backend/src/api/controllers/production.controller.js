// Production: printing and fabrication of finished designs, quality check, and handover to the service team.
// A job is one order line item. Managers see it from the day the order is confirmed, but it is
// locked until its design is done (services/jobFlow.service.js holds that rule).
// Stages: queue -> printing -> qc -> ready -> handed (to service). "Delayed" is a flag on any stage.
const { contactOf } = require('../../domains/orders/orderOwner');
const orderPeople = require('../../services/orderPeople.service');
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const jobTiming = require('../../services/jobTiming');
const { saveBase64ToFileIfDataUrl } = require('../../utils/fileStorage.helper');

const MANAGER_ROLES = ['ADMIN', 'MD_CEO', 'PRODUCTION_MANAGER', 'OPERATION_MANAGER'];
const { CLOSED, settled, serviceOpen, productionOpen, lockOf, LOCKED_TEXT, LOCK_POPULATE } = require('../../services/jobFlow.service');
const DELAY_REASONS = ['Material Shortage', 'Machine Failure', 'Labour Issue', 'Vendor Delay', 'Busy Schedule', 'Client Delay', 'Design Change', 'Other'];

const STAGE_OF = {
  'Pending Production': 'queue', Scheduled: 'queue',
  Printing: 'printing', 'Printing Started': 'printing', 'Fabrication In Progress': 'printing', 'Production In Progress': 'printing', 'Rework In Progress': 'printing', 'Issues/Delayed': 'printing',
  'QC Check': 'qc', 'QC Pending': 'qc', 'Pending QC': 'qc',
  Completed: 'ready', 'Production Completed': 'ready',
  'Ready For Service': 'handed',
};
const stageOf = (status) => STAGE_OF[status || 'Pending Production'] || 'queue';

const isManager = (user) => MANAGER_ROLES.includes(user.role);
const fail = (res, err) => res.status(err.status || 500).json({ success: false, message: err.message });
const httpError = (status, message) => Object.assign(new Error(message), { status });
const idOf = (v) => (v?._id || v ? String(v._id || v) : null);
const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };

// Bell alerts. A missed alert must never stop the work.
async function notify(list) {
  const Notification = require('../../domains/hr/notification.model');
  for (const n of list) { try { if (n.recipient) await Notification.create({ type: 'System', ...n }); } catch { /* ignore */ } }
}
async function managerIds(exceptId) {
  const User = require('../../domains/users/user.model');
  const list = await User.find({ role: 'PRODUCTION_MANAGER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').lean();
  return list.map((u) => String(u._id)).filter((id) => id !== String(exceptId));
}

const toJob = (order, index, { withHistory = false } = {}) => {
  const item = order.lineItems[index];
  const pw = item.productionWorkflow || {};
  const status = pw.status || 'Pending Production';
  const stage = stageOf(status);
  const due = item.deliveryDate || order.deliveryDate || null;
  const done = stage === 'ready' || stage === 'handed';
  const today = new Date();
  const lastRework = (pw.reworkHistory || []).slice(-1)[0];
  const photos = (pw.proofs || []).map((p) => ({ url: p.url, at: p.uploadedAt, by: p.uploadedBy?.name || null }));
  const job = {
    orderId: order._id,
    orderNumber: order.orderNumber,
    itemIndex: index,
    description: item.description,
    quantity: item.quantity,
    unit: item.unit || '',
    size: [item.width, item.height].filter(Boolean).join(' x ') || item.size || '',
    brief: item.designerWorkflow?.requirements || item.notes || item.specifications || '',
    client: { name: order.clientSnapshot?.name || '', company: order.clientSnapshot?.company || '', phone: order.clientSnapshot?.phone || '' },
    salesExec: order.salesExec ? { _id: idOf(order.salesExec), name: order.salesExec.name || '' } : null,
    due,
    late: !!due && !done && !settled(order) && endOfDay(due) < today,
    dueToday: !!due && !done && new Date(due).toDateString() === today.toDateString(),
    status,
    stage,
    lock: lockOf(order, item, 'production'),
    rework: status === 'Rework In Progress',
    reworkCount: pw.reworkCount || 0,
    reworkReason: status === 'Rework In Progress' ? lastRework?.reason || pw.qcRemarks || '' : '',
    delayed: pw.isDelayed ? { reason: pw.delayReason || 'Other', note: pw.delayNote || '', at: pw.delayedAt || null } : null,
    exec: pw.productionExecutiveId ? { _id: idOf(pw.productionExecutiveId), name: pw.productionExecutiveId.name || '' } : null,
    machine: pw.assignedMachine || '',
    startedAt: pw.startedAt || null,
    finishedAt: pw.actualCompletion || null,
    qc: { status: pw.qcStatus || 'Pending', remarks: pw.qcRemarks || '', at: pw.qcCompletedAt || null },
    photos,
    photoAfterRework: !lastRework || (pw.proofs || []).some((p) => new Date(p.uploadedAt) > new Date(lastRework.requestedAt)),
    printFiles: (item.serviceFiles || []).filter((f) => ['FINAL', 'CLIENT_UPLOAD'].includes(f.type)).map((f) => ({ url: f.fileUrl, name: f.fileName || '', size: f.fileSize || 0, type: f.type, at: f.uploadedAt })),
  };
  if (withHistory) {
    job.history = (pw.auditLogs || []).slice().reverse().map((l) => ({ action: l.action, from: l.previousStatus, to: l.newStatus, note: l.remarks || '', by: l.updatedBy?.name || '', at: l.timestamp }));
  }
  return job;
};

const POPULATE = [
  ['salesExec', 'name'],
  ['lineItems.productionWorkflow.productionExecutiveId', 'name'],
  ['lineItems.productionWorkflow.proofs.uploadedBy', 'name'],
  ...LOCK_POPULATE,
];

async function loadJob(req, { history = false } = {}) {
  const { orderId, itemIndex } = req.params;
  if (!mongoose.isValidObjectId(orderId)) throw httpError(404, 'Job not found.');
  let q = Order.findById(orderId);
  for (const [p, s] of POPULATE) q = q.populate(p, s);
  if (history) q = q.populate('lineItems.productionWorkflow.auditLogs.updatedBy', 'name');
  const order = await q;
  const index = Number(itemIndex);
  const item = order?.lineItems?.[index];
  if (!item) throw httpError(404, 'Job not found.');
  if (order.orderType === 'Historical') throw httpError(400, 'This is an old completed order and cannot be changed.');
  // Locked jobs can be looked at by managers, never worked on.
  if (!productionOpen(order, item) && (req.method !== 'GET' || !isManager(req.user))) throw httpError(400, LOCKED_TEXT.design);
  if (!item.productionWorkflow) item.productionWorkflow = {};
  const pw = item.productionWorkflow;
  // Executives work only on their own jobs (or pick up one nobody has).
  if (!isManager(req.user)) {
    const mine = idOf(pw.productionExecutiveId);
    if (mine && mine !== String(req.user._id)) throw httpError(403, 'This job is with another printer.');
  }
  return { order, item, pw, index };
}

function log(pw, req, action, from, to, remarks = '') {
  pw.auditLogs = pw.auditLogs || [];
  pw.auditLogs.push({ action, previousStatus: from, newStatus: to, updatedBy: req.user._id, role: req.user.role, remarks, timestamp: new Date() });
}

async function saveAndReturn(res, order, index, message) {
  order.markModified('lineItems');
  await order.save();
  return returnFresh(res, order, index, message);
}
async function returnFresh(res, order, index, message) {
  let q = Order.findById(order._id);
  for (const [p, s] of POPULATE) q = q.populate(p, s);
  const fresh = await q.populate('lineItems.productionWorkflow.auditLogs.updatedBy', 'name').lean();
  const [data] = await orderPeople.attach([toJob(fresh, index, { withHistory: true })], (j) => j.orderId);
  res.json({ success: true, message, data });
}

// ── GET /api/production/jobs  (?assignedToMe=true for executives) ──────────────
exports.getProductionJobs = async (req, res) => {
  try {
    const since = new Date(Date.now() - 45 * 864e5); // handed-over jobs stay visible for 45 days
    let q = Order.find({
      'lineItems.0': { $exists: true },
      status: { $nin: ['Draft', 'Pending_Approval', 'Cancelled'] },
      orderType: { $ne: 'Historical' },
    }).select('orderNumber clientSnapshot orderType lineItems deliveryDate status grandTotal totalPaid settledAmount salesExec handledBy designStatus designRequired designAssignedTo');
    for (const [p, s] of POPULATE) q = q.populate(p, s);
    const orders = await q.lean();
    const mineOnly = req.query.assignedToMe === 'true' || req.user.role === 'PRODUCTION_EXEC';
    const jobs = [];
    const upcoming = []; // confirmed, but still with the designer: shown locked to managers
    for (const order of orders) {
      order.lineItems.forEach((item, index) => {
        const pw = item.productionWorkflow || {};
        if (pw.handoverStatus === 'Handed Over') return; // service team has it
        if (!productionOpen(order, item)) {
          if (!mineOnly && !serviceOpen(item) && !CLOSED.includes(order.status)) upcoming.push(toJob(order, index));
          return;
        }
        if (stageOf(pw.status) === 'handed' && pw.actualCompletion && new Date(pw.actualCompletion) < since) return;
        if (mineOnly) {
          const exec = idOf(pw.productionExecutiveId);
          if (exec && exec !== String(req.user._id)) return;
          if (!exec && stageOf(pw.status) !== 'queue') return;
        }
        jobs.push(toJob(order, index));
      });
    }
    const byDue = (a, b) => (a.due ? new Date(a.due) : Infinity) - (b.due ? new Date(b.due) : Infinity);
    jobs.sort(byDue);
    upcoming.sort(byDue);
    await orderPeople.attach([...jobs, ...upcoming], (j) => j.orderId);
    res.json({ success: true, count: jobs.length, data: jobs, upcoming, meta: { comingFromDesign: upcoming.length } });
  } catch (err) { fail(res, err); }
};

// ── GET /api/production/jobs/:orderId/:itemIndex ───────────────────────────────
exports.getJob = async (req, res) => {
  try {
    const { order, index } = await loadJob(req, { history: true });
    const [data] = await orderPeople.attach([toJob(order.toObject(), index, { withHistory: true })], (j) => j.orderId);
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
};

// ── GET /api/production/team: printers and what they have on hand ──────────────
exports.getTeam = async (req, res) => {
  try {
    const User = require('../../domains/users/user.model');
    const people = await User.find({ role: 'PRODUCTION_EXEC', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('name phone').sort({ name: 1 }).lean();
    res.json({ success: true, data: people.map((p) => ({ _id: p._id, name: p.name, phone: p.phone || '' })) });
  } catch (err) { fail(res, err); }
};

// ── POST /assign { productionExecutiveId, assignedMachine }  (managers) ────────
exports.assignJob = async (req, res) => {
  try {
    if (!isManager(req.user)) throw httpError(403, 'Only production managers can assign jobs.');
    const { order, item, pw, index } = await loadJob(req);
    const execId = req.body.productionExecutiveId || req.body.execId;
    const User = require('../../domains/users/user.model');
    // Someone on the team, the manager themselves, or whoever already has it (saving only the machine).
    const keep = [String(req.user._id), idOf(pw.productionExecutiveId)].includes(String(execId || ''));
    const exec = execId ? await User.findOne(keep ? { _id: execId } : { _id: execId, role: 'PRODUCTION_EXEC', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('name') : null;
    if (execId && !exec) throw httpError(400, 'Pick a printer from your team.');
    if (['ready', 'handed'].includes(stageOf(pw.status))) throw httpError(400, 'This job is already finished.');
    const before = idOf(pw.productionExecutiveId);
    pw.productionManagerId = req.user._id;
    pw.productionExecutiveId = exec ? exec._id : undefined;
    if (req.body.assignedMachine !== undefined) pw.assignedMachine = String(req.body.assignedMachine || '').slice(0, 60);
    if (req.body.estimatedCompletion) pw.estimatedCompletion = req.body.estimatedCompletion;
    log(pw, req, 'Assignment', pw.status, pw.status, exec ? `Given to ${exec.name}${pw.assignedMachine ? ` on ${pw.assignedMachine}` : ''}` : 'Unassigned');
    if (before && before !== idOf(exec)) {
      await notify([{ recipient: before, sender: req.user._id, title: 'Print job moved', message: `"${item.description}" (${order.orderNumber}) is now with ${exec ? exec.name : 'the manager'}.`, link: '/production/executive' }]);
    }
    if (exec && before !== String(exec._id) && String(exec._id) !== String(req.user._id)) {
      await notify([{ recipient: exec._id, sender: req.user._id, title: 'New print job for you', message: `${req.user.name} gave you "${item.description}" (${order.orderNumber}).`, link: '/production/executive' }]);
    }
    await saveAndReturn(res, order, index, exec ? `Given to ${exec.name}.` : 'Job unassigned.');
  } catch (err) { fail(res, err); }
};

// ── POST /start: queue -> printing ─────────────────────────────────────────────
exports.startJob = async (req, res) => {
  try {
    const { order, item, pw, index } = await loadJob(req);
    if (stageOf(pw.status) !== 'queue') throw httpError(400, 'Only jobs in the queue can be started.');
    const from = pw.status || 'Pending Production';
    // Whoever starts a job nobody has is doing it, managers included.
    if (!pw.productionExecutiveId) pw.productionExecutiveId = req.user._id;
    pw.status = 'Printing';
    pw.startedAt = pw.startedAt || new Date();
    log(pw, req, 'Status Update', from, 'Printing', 'Printing started');
    order.addTimelineEvent?.('Production Status Updated', `${item.description}: printing started`, req.user);
    await saveAndReturn(res, order, index, 'Printing started.');
  } catch (err) { fail(res, err); }
};

// ── POST /photos  (multipart "photo", or JSON { url } with a data URL) ─────────
exports.uploadProof = async (req, res) => {
  try {
    const uploaded = req.files?.photo?.[0];
    let url = req.body.url;
    const host = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    if (uploaded) {
      if (!/^image\//.test(uploaded.mimetype) && !/\.(jpe?g|png|webp|heic|gif)$/i.test(uploaded.originalname)) {
        require('fs').promises.unlink(uploaded.path).catch(() => {});
        throw httpError(400, 'Add a photo (JPG or PNG).');
      }
      url = `${host}/uploads/design/${uploaded.filename}`;
    } else if (url) {
      url = await saveBase64ToFileIfDataUrl(url, 'production', req);
    }
    if (!url) throw httpError(400, 'Add a photo of the printed job.');
    const { order, pw, index } = await loadJob(req);
    if (['handed'].includes(stageOf(pw.status))) throw httpError(400, 'This job has been handed over.');
    pw.proofs = pw.proofs || [];
    pw.proofs.push({ url, type: req.body.type || 'PRINTING_PIC', uploadedAt: new Date(), uploadedBy: req.user._id });
    log(pw, req, 'Photo added', pw.status, pw.status, '');
    await saveAndReturn(res, order, index, 'Photo added.');
  } catch (err) { fail(res, err); }
};

// ── POST /send-qc: printing -> qc. Needs a photo (a new one after rework) ──────
exports.sendToQc = async (req, res) => {
  try {
    const { order, item, pw, index } = await loadJob(req);
    if (stageOf(pw.status) !== 'printing') throw httpError(400, 'Only jobs being printed can go to quality check.');
    const job = toJob(order.toObject(), index);
    if (!job.photos.length) throw httpError(400, 'Add a photo of the printed job first.');
    if (!job.photoAfterRework) throw httpError(400, 'Add a new photo of the redone job first.');
    const from = pw.status;
    pw.status = 'QC Check';
    pw.qcStatus = 'Pending';
    if (pw.isDelayed) { pw.isDelayed = false; pw.delayReason = undefined; pw.delayNote = undefined; }
    log(pw, req, 'Status Update', from, 'QC Check', String(req.body.note || '').slice(0, 200));
    if (req.user.role === 'PRODUCTION_EXEC') {
      await notify((await managerIds(req.user._id)).map((m) => ({ recipient: m, sender: req.user._id, title: 'Ready for quality check', message: `${req.user.name} finished "${item.description}" (${order.orderNumber}).`, link: '/production/manager/qc' })));
    }
    await saveAndReturn(res, order, index, 'Sent to quality check.');
  } catch (err) { fail(res, err); }
};

// ── POST /qc { pass: true|false, remarks, damagedQuantity }  (managers) ────────
// Old clients send { qcAction: 'Approve' | 'Reject' }.
exports.performQC = async (req, res) => {
  try {
    if (!isManager(req.user)) throw httpError(403, 'Only production managers can pass or fail a job.');
    const { order, item, pw, index } = await loadJob(req);
    if (stageOf(pw.status) !== 'qc') throw httpError(400, 'This job is not waiting for quality check.');
    const pass = req.body.pass === true || req.body.qcAction === 'Approve';
    const remarks = String(req.body.remarks || '').trim().slice(0, 300);
    if (!pass && remarks.length < 3) throw httpError(400, 'Say what is wrong so it can be fixed.');
    const from = pw.status;
    pw.qcRemarks = remarks;
    pw.qcCompletedAt = new Date();
    if (req.body.damagedQuantity !== undefined) pw.damagedQuantity = Math.max(0, Number(req.body.damagedQuantity) || 0);
    if (pass) {
      pw.qcStatus = 'Approved';
      pw.reworkRequired = false;
      pw.status = 'Completed';
      pw.actualCompletion = new Date();
      pw.producedQuantity = item.quantity || pw.producedQuantity || 0;
    } else {
      pw.qcStatus = 'Rejected';
      pw.reworkRequired = true;
      pw.status = 'Rework In Progress';
      pw.reworkCount = (pw.reworkCount || 0) + 1;
      pw.reworkHistory = pw.reworkHistory || [];
      pw.reworkHistory.push({ reason: remarks, requestedAt: new Date(), requestedBy: req.user._id });
      if (pw.productionExecutiveId) {
        await notify([{ recipient: pw.productionExecutiveId._id || pw.productionExecutiveId, sender: req.user._id, title: 'Redo needed', message: `"${item.description}" (${order.orderNumber}) failed quality check: ${remarks}`.slice(0, 500), link: '/production/executive' }]);
      }
    }
    log(pw, req, pass ? 'QC Passed' : 'QC Failed', from, pw.status, remarks);
    order.addTimelineEvent?.('Production QC Performed', `${item.description}: quality check ${pass ? 'passed' : 'failed'}`, req.user);
    order.markModified('lineItems');
    await order.save();
    if (pass) { await afterProductionChange(order, req); await tellService(order, item, req); }
    await returnFresh(res, order, index, pass ? 'Passed. Ready to hand over.' : 'Sent back to redo.');
  } catch (err) { fail(res, err); }
};

// ── POST /handover: ready -> service team  (managers) ──────────────────────────
exports.handover = async (req, res) => {
  try {
    if (!isManager(req.user)) throw httpError(403, 'Only production managers can hand over jobs.');
    const { order, item, pw, index } = await loadJob(req);
    if (stageOf(pw.status) !== 'ready') throw httpError(400, 'Only jobs that passed quality check can be handed over.');
    const from = pw.status;
    pw.status = 'Ready For Service';
    pw.handoverStatus = 'Ready For Service';
    log(pw, req, 'Handed to service', from, pw.status, String(req.body.note || '').slice(0, 200));
    order.addTimelineEvent?.('Production Status Updated', `${item.description} handed to the service team`, req.user);
    order.markModified('lineItems');
    await order.save();
    await afterProductionChange(order, req);
    const User = require('../../domains/users/user.model');
    const svc = await User.find({ role: 'SERVICE_MANAGER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').lean();
    const to = svc.map((u) => ({ recipient: u._id, sender: req.user._id, title: 'Handed over by production', message: `"${item.description}" for ${order.clientSnapshot?.company || order.clientSnapshot?.name || 'a client'} (${order.orderNumber}) can be collected.`, link: '/service/manager/queue' }));
    if (contactOf(order)) to.push({ recipient: idOf(contactOf(order)), sender: req.user._id, title: 'Print ready', message: `"${item.description}" (${order.orderNumber}) is printed and handed to the service team.`, link: `/orders/${order._id}` });
    await notify(to);
    await returnFresh(res, order, index, 'Handed to the service team.');
  } catch (err) { fail(res, err); }
};

// ── POST /delay { reason, note }  /  DELETE /delay ─────────────────────────────
// Old clients send { isDelayed, delayReason, remarks }.
exports.reportDelay = async (req, res) => {
  try {
    const clear = req.method === 'DELETE' || req.body.isDelayed === false;
    const { order, item, pw, index } = await loadJob(req);
    if (clear) {
      if (!pw.isDelayed) throw httpError(400, 'This job is not marked as delayed.');
      pw.isDelayed = false;
      log(pw, req, 'Delay Resolved', pw.status, pw.status, String(req.body.note || '').slice(0, 200));
      pw.delayReason = undefined; pw.delayNote = undefined;
      return saveAndReturn(res, order, index, 'Delay cleared.');
    }
    if (['ready', 'handed'].includes(stageOf(pw.status))) throw httpError(400, 'This job is already finished.');
    let reason = req.body.reason || req.body.delayReason;
    let note = String(req.body.note ?? req.body.remarks ?? '').trim().slice(0, 300);
    if (!DELAY_REASONS.includes(reason)) { note = note || String(reason || '').slice(0, 300); reason = 'Other'; }
    if (reason === 'Other' && note.length < 3) throw httpError(400, 'Say what is holding it up.');
    pw.isDelayed = true;
    pw.delayReason = reason;
    pw.delayNote = note;
    pw.delayedAt = new Date();
    pw.delayedBy = req.user._id;
    log(pw, req, 'Marked Delayed', pw.status, pw.status, `${reason}${note ? `: ${note}` : ''}`);
    const to = [];
    if (contactOf(order)) to.push([idOf(contactOf(order)), `/orders/${order._id}`]);
    if (!isManager(req.user)) (await managerIds(req.user._id)).forEach((m) => to.push([m, '/production/manager/issues']));
    const msg = `${order.orderNumber} (${order.clientSnapshot?.company || order.clientSnapshot?.name || 'client'}): ${reason}${note ? `, ${note}` : ''}`.slice(0, 500);
    require('../../services/delayMessages.service').tellDeciders(order, req.user);
    await notify(to.map(([r, link]) => ({ recipient: r, sender: req.user._id, title: `Print delayed: ${item.description}`.slice(0, 120), message: msg, link })));
    await saveAndReturn(res, order, index, 'Marked as delayed. Sales has been told.');
  } catch (err) { fail(res, err); }
};

// Printing is finished and checked: the job opens for the service team.
async function tellService(order, item, req) {
  const User = require('../../domains/users/user.model');
  const svc = await User.find({ role: 'SERVICE_MANAGER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').lean();
  await notify(svc.map((u) => ({ recipient: u._id, sender: req.user._id, title: 'Printing done, your turn', message: `"${item.description}" for ${order.clientSnapshot?.company || order.clientSnapshot?.name || 'a client'} (${order.orderNumber}) is printed and checked. Book the visit or transfer it.`, link: '/service/manager/queue' })));
}

// When every item of an order is done in production, the order moves to the service queue.
async function afterProductionChange(order, req) {
  const allDone = order.lineItems.every((li) => !li.productionWorkflow || ['ready', 'handed'].includes(stageOf(li.productionWorkflow.status)) || li.productionWorkflow.handoverStatus === 'Handed Over');
  if (!allDone || order.status !== 'In_Production') return;
  try {
    const orderWorkflow = require('../../workflows/order.workflow');
    await orderWorkflow.updateOrderStatus(order._id, 'Ready_To_Deliver', { _id: req.user._id, role: 'ADMIN', name: req.user.name }, {}, { ipAddress: req.ip });
  } catch (e) { console.error('Could not move order to the service queue:', e.message); }
}

// ── PATCH /status { status }  (kept for older screens) ─────────────────────────
exports.updateStatus = async (req, res) => {
  const to = stageOf(req.body.status);
  const map = { printing: exports.startJob, qc: exports.sendToQc, handed: exports.handover };
  if (req.body.status === 'Completed' || req.body.status === 'Production Completed') { req.body.pass = true; return exports.performQC(req, res); }
  if (map[to]) return map[to](req, res);
  return res.status(400).json({ success: false, message: 'Use the job buttons to move it forward.' });
};

// ── GET /api/production/reports?from=YYYY-MM-DD&to=YYYY-MM-DD ──────────────────
exports.getReports = async (req, res) => {
  try {
    const from = req.query.from ? new Date(`${req.query.from}T00:00:00`) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const to = req.query.to ? endOfDay(`${req.query.to}T00:00:00`) : endOfDay(new Date());
    const orders = await Order.find({
      orderType: { $ne: 'Historical' },
      $or: [
        { 'lineItems.productionWorkflow.actualCompletion': { $gte: from, $lte: to } },
        { 'lineItems.productionWorkflow.startedAt': { $gte: from, $lte: to } },
        { 'lineItems.productionWorkflow.reworkHistory.requestedAt': { $gte: from, $lte: to } },
      ],
    }).select('orderNumber clientSnapshot lineItems deliveryDate').populate('lineItems.productionWorkflow.productionExecutiveId', 'name').lean();
    const within = (d) => d && new Date(d) >= from && new Date(d) <= to;
    const byExec = {}; const byDay = {}; const finished = [];
    let started = 0; let reworks = 0; let onTime = 0; let withDue = 0; let imported = 0; let hours = 0; let timed = 0;
    for (const o of orders) {
      o.lineItems.forEach((li) => {
        const pw = li.productionWorkflow || {};
        if (!jobTiming.doneHere(pw)) { if (within(pw.actualCompletion)) imported++; return; }
        const who = pw.productionExecutiveId?.name || 'Not assigned';
        const e = (byExec[who] = byExec[who] || { name: who, finished: 0, onTime: 0, withDue: 0, reworks: 0, hours: 0, timed: 0 });
        if (within(pw.startedAt)) { started++; const k = new Date(pw.startedAt).toISOString().slice(0, 10); (byDay[k] = byDay[k] || { date: k, started: 0, finished: 0 }).started++; }
        const rw = (pw.reworkHistory || []).filter((r) => within(r.requestedAt)).length;
        reworks += rw; e.reworks += rw;
        if (!within(pw.actualCompletion)) return;
        const due = li.deliveryDate || o.deliveryDate;
        const ok = jobTiming.onTime(pw.actualCompletion, due);
        const h = pw.startedAt ? Math.max(0, (new Date(pw.actualCompletion) - new Date(pw.startedAt)) / 36e5) : null;
        finished.push({ orderNumber: o.orderNumber, description: li.description, client: o.clientSnapshot?.company || o.clientSnapshot?.name || '', exec: who, finishedAt: pw.actualCompletion, due, onTime: ok, hours: h, reworks: pw.reworkCount || 0 });
        e.finished++; if (ok) { e.onTime++; onTime++; }
        if (ok !== null) { e.withDue++; withDue++; }
        if (h !== null) { e.hours += h; e.timed++; hours += h; timed++; }
        const k = new Date(pw.actualCompletion).toISOString().slice(0, 10);
        (byDay[k] = byDay[k] || { date: k, started: 0, finished: 0 }).finished++;
      });
    }
    finished.sort((a, b) => new Date(b.finishedAt) - new Date(a.finishedAt));
    res.json({
      success: true,
      data: {
        from, to, started, finished: finished.length, onTime, withDue, imported, reworks,
        avgHours: timed ? hours / timed : null,
        byExec: Object.values(byExec).filter((e) => e.finished || e.reworks).map((e) => ({ ...e, avgHours: e.timed ? e.hours / e.timed : null })).sort((a, b) => b.finished - a.finished),
        byDay: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
        jobs: finished.slice(0, 200),
      },
    });
  } catch (err) { fail(res, err); }
};

// ── GET /api/production/activity?scope=own|team&from&to: what was done on the jobs ──
exports.getActivity = async (req, res) => {
  try {
    const { getJobActivity } = require('../../services/jobActivity.service');
    res.json({ success: true, data: await getJobActivity(req.user, 'production', req.query) });
  } catch (err) { fail(res, err); }
};

exports.DELAY_REASONS = DELAY_REASONS;
exports.MANAGER_ROLES = MANAGER_ROLES;
