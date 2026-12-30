// Service: fitting / delivery of printed jobs at the client's site.
// A job is one order line item. Managers see it from the day the order is confirmed, but it is
// locked until printing is finished and checked (services/jobFlow.service.js holds that rule).
// Stages: waiting -> scheduled -> onsite -> signoff -> done. "Delayed" is a flag on any stage.
const { contactOf } = require('../../domains/orders/orderOwner');
const orderPeople = require('../../services/orderPeople.service');
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const jobTiming = require('../../services/jobTiming');
const { saveBase64ToFileIfDataUrl } = require('../../utils/fileStorage.helper');

const { CLOSED, settled, serviceOpen: inService, lockOf, LOCKED_TEXT, LOCK_POPULATE } = require('../../services/jobFlow.service');
const { tellDeciders } = require('../../services/delayMessages.service');
const { APPROVED_ONLY } = require('../../domains/vendors/approval');

const MANAGER_ROLES = ['ADMIN', 'MD_CEO', 'SERVICE_MANAGER', 'OPERATION_MANAGER'];
const DELAY_REASONS = ['Site Not Ready', 'Client Not Available', 'Labour Unavailable', 'Vehicle Issue', 'Vendor Delay', 'Weather', 'Material Issue', 'Other'];
const PHOTO_TYPES = ['BEFORE', 'DURING', 'AFTER', 'SIGNATURE'];
const ACTIVE_PEOPLE = { $in: ['ACTIVE', 'PROBATION'] };

const STAGE_OF = {
  'Pending Service': 'waiting',
  Scheduled: 'scheduled', 'Labour Assigned': 'scheduled', 'Vendor Assigned': 'scheduled',
  'In Transit': 'onsite', 'Installation Started': 'onsite', 'Installation In Progress': 'onsite', 'Installation Completed': 'onsite',
  'Client Confirmation Pending': 'signoff',
  'Service Completed': 'done',
};
const stageOf = (s) => STAGE_OF[s || 'Pending Service'] || 'waiting';

const isManager = (user) => MANAGER_ROLES.includes(user.role);
const fail = (res, err) => res.status(err.status || 500).json({ success: false, message: err.message });
const httpError = (status, message) => Object.assign(new Error(message), { status });
const idOf = (v) => (v ? String(v._id || v) : null);
const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const clean = (v, n = 300) => String(v ?? '').trim().slice(0, n);

async function notify(list) {
  const Notification = require('../../domains/hr/notification.model');
  for (const n of list) { try { if (n.recipient) await Notification.create({ type: 'System', ...n }); } catch { /* a missed alert must not stop the work */ } }
}

const addressOf = (order) => {
  const c = order.clientSnapshot || {};
  const a = c.shippingAddress?.line1 ? c.shippingAddress : c.billingAddress?.line1 ? c.billingAddress : null;
  if (a) return [a.line1, a.line2, a.landmark, a.city, a.pincode].filter(Boolean).join(', ');
  return c.address || order.deliveryAddress || '';
};

const toJob = (order, index, { withHistory = false } = {}) => {
  const item = order.lineItems[index];
  const sw = item.serviceWorkflow || {};
  const pw = item.productionWorkflow || {};
  const stage = stageOf(sw.status);
  const due = item.deliveryDate || order.deliveryDate || null;
  const done = stage === 'done';
  const today = new Date();
  const handed = (pw.auditLogs || []).filter((l) => l.action === 'Handed to service').slice(-1)[0];
  const photos = (sw.proofs || []).map((p) => ({ type: p.type, url: p.url, at: p.uploadedAt, by: p.uploadedBy?.name || null }));
  const has = (t) => photos.some((p) => p.type === t);
  const job = {
    orderId: order._id,
    orderNumber: order.orderNumber,
    itemIndex: index,
    description: item.description,
    quantity: item.quantity,
    unit: item.unit || '',
    size: [item.width, item.height].filter(Boolean).join(' x ') || item.size || '',
    client: { name: order.clientSnapshot?.name || '', company: order.clientSnapshot?.company || '', phone: order.clientSnapshot?.phone || '', altPhone: order.clientSnapshot?.alternateMobile || '' },
    salesExec: order.salesExec ? { _id: idOf(order.salesExec), name: order.salesExec.name || '' } : null,
    site: sw.siteAddress || addressOf(order),
    due,
    late: !!due && !done && !settled(order) && endOfDay(due) < today,
    dueToday: !!due && !done && new Date(due).toDateString() === today.toDateString(),
    status: sw.status || 'Pending Service',
    stage,
    lock: lockOf(order, item, 'service'),
    schedule: sw.scheduleDate || null,
    scheduleNote: sw.scheduleNote || '',
    fitter: sw.serviceExecutiveId ? { _id: idOf(sw.serviceExecutiveId), name: sw.serviceExecutiveId.name || '' } : null,
    labour: (sw.labourIds || []).map((l) => ({ _id: idOf(l), name: l.name || '' })),
    vehicle: sw.vehicleId ? { _id: idOf(sw.vehicleId), number: sw.vehicleId.vehicleNumber || '', driver: sw.vehicleId.driverName || '' } : null,
    vendor: sw.vendorId ? { _id: idOf(sw.vendorId), name: sw.vendorId.name || sw.vendorId.companyName || '' } : null,
    delayed: sw.isDelayed ? { reason: sw.delayReason || 'Other', note: sw.delayNote || '', at: sw.delayedAt || null } : null,
    photos,
    ready: { before: has('BEFORE'), after: has('AFTER') },
    confirmation: sw.clientConfirmation?.name ? { name: sw.clientConfirmation.name, note: sw.clientConfirmation.note || '', at: sw.clientConfirmation.at } : null,
    handedAt: handed?.timestamp || null,
    withProduction: ['Completed', 'Production Completed'].includes(pw.status) && !['Ready For Service', 'Handed Over'].includes(pw.handoverStatus),
    printPhotos: (pw.proofs || []).map((p) => p.url).filter(Boolean).slice(-3),
    startedAt: sw.startedAt || null,
    finishedAt: sw.completedAt || null,
    payment: { total: order.grandTotal || 0, paid: order.totalPaid || 0, settled: order.settledAmount || 0 },
  };
  if (withHistory) {
    job.history = (sw.auditLogs || []).slice().reverse().map((l) => ({ action: l.action, from: l.previousStatus, to: l.newStatus, note: l.remarks || '', by: l.updatedBy?.name || '', at: l.timestamp }));
  }
  return job;
};

const POPULATE = [
  ['salesExec', 'name'],
  ['lineItems.serviceWorkflow.serviceExecutiveId', 'name'],
  ['lineItems.serviceWorkflow.labourIds', 'name mobile'],
  ['lineItems.serviceWorkflow.vehicleId', 'vehicleNumber driverName'],
  ['lineItems.serviceWorkflow.vendorId', 'name contactNumber'],
  ['lineItems.serviceWorkflow.proofs.uploadedBy', 'name'],
  ['lineItems.productionWorkflow.productionExecutiveId', 'name'],
  ...LOCK_POPULATE,
];
const populated = (q) => POPULATE.reduce((acc, [p, s]) => acc.populate(p, s), q);

async function loadJob(req, { history = false } = {}) {
  const { orderId, itemIndex } = req.params;
  if (!mongoose.isValidObjectId(orderId)) throw httpError(404, 'Job not found.');
  let q = populated(Order.findById(orderId));
  if (history) q = q.populate('lineItems.serviceWorkflow.auditLogs.updatedBy', 'name');
  const order = await q;
  const index = Number(itemIndex);
  const item = order?.lineItems?.[index];
  if (!item) throw httpError(404, 'Job not found.');
  // Locked jobs can be looked at by managers, never worked on.
  const lock = lockOf(order, item, 'service');
  if (lock && (req.method !== 'GET' || !isManager(req.user))) throw httpError(400, LOCKED_TEXT[lock.at]);
  if (order.orderType === 'Historical') throw httpError(400, 'This is an old completed order and cannot be changed.');
  if (!item.serviceWorkflow) item.serviceWorkflow = {};
  const sw = item.serviceWorkflow;
  if (!isManager(req.user) && idOf(sw.serviceExecutiveId) !== String(req.user._id)) throw httpError(403, 'This job is with another fitter.');
  return { order, item, sw, index };
}

function log(sw, req, action, from, to, remarks = '') {
  sw.auditLogs = sw.auditLogs || [];
  sw.auditLogs.push({ action, previousStatus: from, newStatus: to, updatedBy: req.user._id, role: req.user.role, remarks, timestamp: new Date() });
}

async function save(order) { order.markModified('lineItems'); await order.save(); }
// What this person may see of a job: the client's payments are for managers only.
const forUser = (job, user) => { if (!isManager(user)) delete job.payment; return job; };
async function returnFresh(res, order, index, message) {
  const fresh = await populated(Order.findById(order._id)).populate('lineItems.serviceWorkflow.auditLogs.updatedBy', 'name').lean();
  const [data] = await orderPeople.attach([forUser(toJob(fresh, index, { withHistory: true }), res.req.user)], (j) => j.orderId);
  res.json({ success: true, message, data });
}

const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const who = (order) => order.clientSnapshot?.company || order.clientSnapshot?.name || 'the client';

// ── GET /api/service/jobs ─────────────────────────────────────────────────────
exports.getJobs = async (req, res) => {
  try {
    const since = new Date(Date.now() - 45 * 864e5); // finished jobs stay visible for 45 days
    const orders = await populated(Order.find({
      'lineItems.0': { $exists: true },
      status: { $nin: ['Draft', 'Pending_Approval', 'Cancelled'] },
      orderType: { $ne: 'Historical' },
    }).select('orderNumber clientSnapshot orderType lineItems deliveryDate deliveryAddress status salesExec grandTotal totalPaid settledAmount designStatus designRequired designAssignedTo')).lean();
    const mineOnly = !isManager(req.user);
    const jobs = [];
    const upcoming = []; // confirmed, but still in design or printing: shown locked to managers
    for (const order of orders) {
      order.lineItems.forEach((item, index) => {
        if (!inService(item)) {
          if (!mineOnly && !CLOSED.includes(order.status)) upcoming.push(toJob(order, index));
          return;
        }
        const sw = item.serviceWorkflow || {};
        if (stageOf(sw.status) === 'done' && sw.completedAt && new Date(sw.completedAt) < since) return;
        if (mineOnly && idOf(sw.serviceExecutiveId) !== String(req.user._id)) return;
        jobs.push(forUser(toJob(order, index), req.user));
      });
    }
    jobs.sort((a, b) => (a.schedule || a.due ? new Date(a.schedule || a.due) : Infinity) - (b.schedule || b.due ? new Date(b.schedule || b.due) : Infinity));
    // Nearest to being ready first: printing before design, then by due date.
    upcoming.sort((a, b) => (a.lock.at === 'printing' ? 0 : 1) - (b.lock.at === 'printing' ? 0 : 1) || (a.due ? new Date(a.due) : Infinity) - (b.due ? new Date(b.due) : Infinity));
    await orderPeople.attach([...jobs, ...upcoming], (j) => j.orderId);
    res.json({ success: true, count: jobs.length, data: jobs, upcoming, meta: { upcoming: upcoming.length } });
  } catch (err) { fail(res, err); }
};

exports.getJob = async (req, res) => {
  try {
    const { order, index } = await loadJob(req, { history: true });
    const [data] = await orderPeople.attach([forUser(toJob(order.toObject(), index, { withHistory: true }), req.user)], (j) => j.orderId);
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
};

// ── GET /resources: fitters, labour, vehicles, vendors for the schedule form ──
exports.getResources = async (req, res) => {
  try {
    const User = require('../../domains/users/user.model');
    const Labour = require('../../domains/service/models/labour.model');
    const Vehicle = require('../../domains/service/models/vehicle.model');
    const Vendor = require('../../domains/vendors/vendor.model');
    const [fitters, labour, vehicles, vendors] = await Promise.all([
      User.find({ role: 'SERVICE_EXEC', status: ACTIVE_PEOPLE }).select('name phone').sort({ name: 1 }).lean(),
      Labour.find({ availability: { $ne: 'Leave' } }).select('name mobile skill availability').sort({ name: 1 }).lean(),
      Vehicle.find({ status: { $ne: 'Maintenance' }, ...APPROVED_ONLY }).select('vehicleNumber driverName status').sort({ vehicleNumber: 1 }).lean(),
      Vendor.find({ status: 'Active', ...APPROVED_ONLY }).select('name contactNumber city').sort({ name: 1 }).lean().catch(() => []),
    ]);
    res.json({ success: true, data: { fitters, labour, vehicles, vendors } });
  } catch (err) { fail(res, err); }
};

// ── GET /activity?scope=own|team&from&to: what was done on the jobs ──────────
exports.getActivity = async (req, res) => {
  try {
    const { getJobActivity } = require('../../services/jobActivity.service');
    res.json({ success: true, data: await getJobActivity(req.user, 'service', req.query) });
  } catch (err) { fail(res, err); }
};

// ── POST /transfer { serviceExecutiveId }: give the job to a service executive (managers) ──
exports.transfer = async (req, res) => {
  try {
    if (!isManager(req.user)) throw httpError(403, 'Only service managers can transfer jobs.');
    const { order, item, sw, index } = await loadJob(req);
    if (['signoff', 'done'].includes(stageOf(sw.status))) throw httpError(400, 'The work on this job is already finished.');
    const User = require('../../domains/users/user.model');
    const id = req.body.serviceExecutiveId;
    const exec = mongoose.isValidObjectId(id) ? await User.findOne({ _id: id, role: 'SERVICE_EXEC', status: ACTIVE_PEOPLE }).select('name') : null;
    if (!exec) throw httpError(400, 'Pick a service executive from your team.');
    const before = idOf(sw.serviceExecutiveId);
    if (before === String(exec._id)) throw httpError(400, `${exec.name} already has this job.`);
    sw.serviceExecutiveId = exec._id;
    sw.serviceManagerId = req.user._id;
    log(sw, req, 'Transferred', sw.status, sw.status, `Given to ${exec.name}`);
    await save(order);
    const to = [{ recipient: exec._id, title: 'New service job for you', message: `${req.user.name} gave you "${item.description}" for ${who(order)} (${order.orderNumber}).${sw.scheduleDate ? ` Visit: ${when(sw.scheduleDate)}.` : ' Book the visit.'}` }];
    if (before) to.push({ recipient: before, title: 'Service job moved', message: `"${item.description}" for ${who(order)} (${order.orderNumber}) is now with ${exec.name}.` });
    await notify(to.map((n) => ({ ...n, sender: req.user._id, link: '/service/executive' })));
    await returnFresh(res, order, index, `Given to ${exec.name}.`);
  } catch (err) { fail(res, err); }
};

// ── POST /schedule { scheduleDate, serviceExecutiveId, labourIds, vehicleId, vendorId, siteAddress, note } ──
exports.schedule = async (req, res) => {
  try {
    // A service executive books visits for their own jobs (loadJob checks that), and stays on them.
    const { order, item, sw, index } = await loadJob(req);
    const stage = stageOf(sw.status);
    if (stage === 'done') throw httpError(400, 'This job is already finished.');
    const b = isManager(req.user) ? req.body : { ...req.body, serviceExecutiveId: String(req.user._id) };
    const at = new Date(b.scheduleDate);
    if (!b.scheduleDate || Number.isNaN(at.getTime())) throw httpError(400, 'Pick a date and time for the visit.');
    if (endOfDay(at) < new Date() && stage === 'waiting') throw httpError(400, 'Pick a date from today on.');
    const User = require('../../domains/users/user.model');
    const Labour = require('../../domains/service/models/labour.model');
    const Vehicle = require('../../domains/service/models/vehicle.model');
    const Vendor = require('../../domains/vendors/vendor.model');
    // Someone on the team, the manager themselves, or whoever already has it.
    const keep = [String(req.user._id), idOf(sw.serviceExecutiveId)].includes(String(b.serviceExecutiveId || ''));
    const fitter = b.serviceExecutiveId ? await User.findOne(keep ? { _id: b.serviceExecutiveId } : { _id: b.serviceExecutiveId, role: 'SERVICE_EXEC', status: ACTIVE_PEOPLE }).select('name') : null;
    if (b.serviceExecutiveId && !fitter) throw httpError(400, 'Pick a fitter from your team.');
    const labourIds = Array.isArray(b.labourIds) ? b.labourIds.filter((x) => mongoose.isValidObjectId(x)) : [];
    if (labourIds.length && (await Labour.countDocuments({ _id: { $in: labourIds } })) !== labourIds.length) throw httpError(400, 'Some of the labour picked no longer exists.');
    if (b.vehicleId && !(await Vehicle.exists({ _id: b.vehicleId, ...APPROVED_ONLY }))) throw httpError(400, 'Pick a vehicle from the list.');
    if (b.vendorId && !(await Vendor.exists({ _id: b.vendorId, ...APPROVED_ONLY }))) throw httpError(400, 'Pick a vendor from the list.');
    if (!fitter && !labourIds.length && !b.vendorId) throw httpError(400, 'Pick who will do the work: yourself, someone on your team, labour or a vendor.');

    const from = sw.status || 'Pending Service';
    const before = idOf(sw.serviceExecutiveId);
    const was = sw.scheduleDate ? new Date(sw.scheduleDate).getTime() : null;
    const vendorWas = { vendorId: idOf(sw.vendorId), date: sw.scheduleDate };
    sw.scheduleDate = at;
    if (isManager(req.user)) sw.serviceManagerId = req.user._id;
    sw.serviceExecutiveId = fitter ? fitter._id : undefined;
    sw.labourIds = labourIds;
    sw.vehicleId = b.vehicleId || undefined;
    sw.vendorId = b.vendorId || undefined;
    if (b.siteAddress !== undefined) sw.siteAddress = clean(b.siteAddress);
    sw.scheduleNote = clean(b.note);
    if (stage === 'waiting') sw.status = 'Scheduled';
    const crew = [fitter?.name, labourIds.length && `${labourIds.length} labour`, b.vendorId && 'vendor'].filter(Boolean).join(', ');
    log(sw, req, was ? 'Rescheduled' : 'Scheduled', from, sw.status, `${when(at)}${crew ? `, ${crew}` : ''}`);
    await save(order);
    require('../../services/clientMessages.service').vendorAssigned({ id: item._id, vendorId: b.vendorId, work: `${item.description} (${order.orderNumber})`, date: at, place: sw.siteAddress || addressOf(order) }, vendorWas);

    const to = [];
    if (fitter && String(fitter._id) !== String(req.user._id) && (before !== String(fitter._id) || was !== at.getTime())) to.push({ recipient: fitter._id, title: was && before === String(fitter._id) ? 'Visit moved' : 'New site visit for you', message: `"${item.description}" for ${who(order)} on ${when(at)}.`, link: '/service/executive' });
    if (contactOf(order)) to.push({ recipient: idOf(contactOf(order)), title: was ? 'Installation moved' : 'Installation booked', message: `"${item.description}" (${order.orderNumber}) on ${when(at)}. Let the client know.`, link: `/orders/${order._id}` });
    await notify(to.map((n) => ({ ...n, sender: req.user._id })));
    await returnFresh(res, order, index, was ? 'Visit moved.' : 'Visit booked.');
  } catch (err) { fail(res, err); }
};

// ── POST /start: scheduled -> on site ─────────────────────────────────────────
exports.start = async (req, res) => {
  try {
    const { order, item, sw, index } = await loadJob(req);
    if (stageOf(sw.status) !== 'scheduled') throw httpError(400, 'Only booked visits can be started.');
    const from = sw.status;
    sw.status = 'Installation In Progress';
    sw.startedAt = sw.startedAt || new Date();
    log(sw, req, 'Status Update', from, sw.status, 'Work started at site');
    // Fitting has begun, so the print has left production even if nobody pressed "Hand over".
    const pw = item.productionWorkflow;
    if (pw && ['Completed', 'Production Completed'].includes(pw.status) && !['Ready For Service', 'Handed Over'].includes(pw.handoverStatus)) {
      const was = pw.status;
      pw.status = 'Ready For Service';
      pw.handoverStatus = 'Ready For Service';
      log(pw, req, 'Handed to service', was, pw.status, 'Collected by the service team');
    }
    await save(order);
    await returnFresh(res, order, index, 'Work started.');
  } catch (err) { fail(res, err); }
};

// ── POST /photos  (multipart "photo" + type, or JSON { url, type }) ─────────────
exports.addPhoto = async (req, res) => {
  try {
    const type = String(req.body.type || '').toUpperCase();
    const uploaded = req.files?.photo?.[0];
    const drop = () => uploaded?.path && require('fs').promises.unlink(uploaded.path).catch(() => {});
    if (!PHOTO_TYPES.includes(type)) { drop(); throw httpError(400, 'Say which photo this is: before, during, after or signature.'); }
    let url = req.body.url;
    if (uploaded) {
      if (!/^image\//.test(uploaded.mimetype) && !/\.(jpe?g|png|webp|heic|gif)$/i.test(uploaded.originalname)) { drop(); throw httpError(400, 'Add a photo (JPG or PNG).'); }
      url = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}/uploads/design/${uploaded.filename}`;
    } else if (url) {
      url = await saveBase64ToFileIfDataUrl(url, 'service', req);
    }
    if (!url) throw httpError(400, 'Add a photo.');
    let job;
    try { job = await loadJob(req); } catch (e) { drop(); throw e; }
    const { order, sw, index } = job;
    const stage = stageOf(sw.status);
    if (stage === 'done') { drop(); throw httpError(400, 'This job is finished.'); }
    if (stage === 'waiting') { drop(); throw httpError(400, 'Book the visit first.'); }
    sw.proofs = sw.proofs || [];
    sw.proofs.push({ type, url, uploadedAt: new Date(), uploadedBy: req.user._id });
    log(sw, req, 'Proof Upload', sw.status, sw.status, `${type.toLowerCase()} photo`);
    await save(order);
    await returnFresh(res, order, index, 'Photo added.');
  } catch (err) { fail(res, err); }
};

// ── POST /signoff: on site -> waiting for client sign-off. Needs before and after photos ──
exports.askSignoff = async (req, res) => {
  try {
    const { order, sw, index } = await loadJob(req);
    if (stageOf(sw.status) !== 'onsite') throw httpError(400, 'Only jobs being fitted can go for sign-off.');
    const types = (sw.proofs || []).map((p) => p.type);
    if (!types.includes('BEFORE') || !types.includes('AFTER')) throw httpError(400, 'Add a before photo and an after photo first.');
    const from = sw.status;
    sw.status = 'Client Confirmation Pending';
    log(sw, req, 'Status Update', from, sw.status, 'Work done, waiting for client sign-off');
    await save(order);
    await returnFresh(res, order, index, 'Waiting for client sign-off.');
  } catch (err) { fail(res, err); }
};

// ── POST /complete { confirmedBy, note }: sign-off -> done  (managers) ─────────
exports.complete = async (req, res) => {
  try {
    if (!isManager(req.user)) throw httpError(403, 'Only service managers can close a job.');
    const { order, item, sw, index } = await loadJob(req);
    if (stageOf(sw.status) !== 'signoff') throw httpError(400, 'Send the job for client sign-off first.');
    const name = clean(req.body.confirmedBy, 80);
    if (name.length < 2) throw httpError(400, 'Write the name of the person at the client who accepted the work.');
    const types = (sw.proofs || []).map((p) => p.type);
    if (!types.includes('BEFORE') || !types.includes('AFTER')) throw httpError(400, 'Add a before photo and an after photo first.');
    const from = sw.status;
    sw.clientConfirmation = { name, note: clean(req.body.note), at: new Date(), by: req.user._id };
    sw.status = 'Service Completed';
    sw.completedAt = new Date();
    if (sw.isDelayed) { sw.isDelayed = false; const last = (sw.delays || []).slice(-1)[0]; if (last && !last.clearedAt) last.clearedAt = new Date(); }
    item.installedQuantity = item.quantity;
    item.remainingQuantity = 0;
    item.serviceStatus = 'completed';
    log(sw, req, 'Completed', from, sw.status, `Accepted by ${name}${sw.clientConfirmation.note ? `: ${sw.clientConfirmation.note}` : ''}`);
    order.addTimelineEvent?.('Service Completed', `${item.description}: accepted by ${name}`, req.user);
    await save(order);
    await afterServiceChange(order, req);
    if (contactOf(order)) await notify([{ recipient: idOf(contactOf(order)), sender: req.user._id, title: 'Installation done', message: `"${item.description}" for ${who(order)} is fitted and accepted by ${name}.`, link: `/orders/${order._id}` }]);
    await returnFresh(res, order, index, 'Job done.');
  } catch (err) { fail(res, err); }
};

// When every service item of an order is done, the order becomes Delivered with the after photo as proof.
async function afterServiceChange(order, req) {
  const items = order.lineItems.filter((li) => inService(li));
  if (!items.length || !items.every((li) => stageOf(li.serviceWorkflow?.status) === 'done')) return;
  if (order.status !== 'Ready_To_Deliver') return;
  const after = items.flatMap((li) => li.serviceWorkflow.proofs || []).filter((p) => p.type === 'AFTER').slice(-1)[0];
  try {
    const orderWorkflow = require('../../workflows/order.workflow');
    await orderWorkflow.updateOrderStatus(order._id, 'Delivered', { _id: req.user._id, role: 'ADMIN', name: req.user.name }, { deliveryProofUrl: after?.url }, { ipAddress: req.ip });
  } catch (e) { console.error('Could not mark order delivered:', e.message); }
}

// ── POST /delay { reason, note }  /  DELETE /delay ───────────────────────────
exports.delay = async (req, res) => {
  try {
    const { order, item, sw, index } = await loadJob(req);
    if (req.method === 'DELETE') {
      if (!sw.isDelayed) throw httpError(400, 'This job is not marked as delayed.');
      sw.isDelayed = false;
      const last = (sw.delays || []).slice(-1)[0];
      if (last && !last.clearedAt) last.clearedAt = new Date();
      log(sw, req, 'Delay Resolved', sw.status, sw.status, '');
      sw.delayReason = undefined; sw.delayNote = undefined;
      await save(order);
      return returnFresh(res, order, index, 'Delay cleared.');
    }
    if (stageOf(sw.status) === 'done') throw httpError(400, 'This job is already finished.');
    let reason = req.body.reason;
    const note = clean(req.body.note);
    if (!DELAY_REASONS.includes(reason)) reason = 'Other';
    if (reason === 'Other' && note.length < 3) throw httpError(400, 'Say what is holding it up.');
    sw.isDelayed = true;
    sw.delayReason = reason;
    sw.delayNote = note;
    sw.delayedAt = new Date();
    sw.delays = sw.delays || [];
    sw.delays.push({ reason, note, at: new Date(), by: req.user._id });
    log(sw, req, 'Marked Delayed', sw.status, sw.status, `${reason}${note ? `: ${note}` : ''}`);
    await save(order);
    const msg = `${order.orderNumber} (${who(order)}): ${reason}${note ? `, ${note}` : ''}`.slice(0, 500);
    const to = [];
    if (contactOf(order)) to.push([idOf(contactOf(order)), `/orders/${order._id}`]);
    if (!isManager(req.user)) {
      const User = require('../../domains/users/user.model');
      (await User.find({ role: 'SERVICE_MANAGER', status: ACTIVE_PEOPLE }).select('_id').lean()).forEach((u) => to.push([u._id, '/service/manager/delayed']));
    }
    tellDeciders(order, req.user);
    await notify(to.map(([r, link]) => ({ recipient: r, sender: req.user._id, title: `Installation delayed: ${item.description}`.slice(0, 120), message: msg, link })));
    await returnFresh(res, order, index, 'Marked as delayed. Sales has been told.');
  } catch (err) { fail(res, err); }
};

// ── GET /reports?from&to ──────────────────────────────────────────────────────
exports.getReports = async (req, res) => {
  try {
    const now = new Date();
    const from = req.query.from ? new Date(`${req.query.from}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = req.query.to ? endOfDay(`${req.query.to}T00:00:00`) : endOfDay(now);
    const within = (d) => d && new Date(d) >= from && new Date(d) <= to;
    const orders = await Order.find({
      orderType: { $ne: 'Historical' },
      $or: [
        { 'lineItems.serviceWorkflow.completedAt': { $gte: from, $lte: to } },
        { 'lineItems.serviceWorkflow.delays.at': { $gte: from, $lte: to } },
      ],
    }).select('orderNumber clientSnapshot lineItems deliveryDate').populate('lineItems.serviceWorkflow.serviceExecutiveId', 'name').lean();

    // Vendors and labour are looked up directly, so someone removed since still keeps their name here.
    const sws = orders.flatMap((o) => o.lineItems.map((li) => li.serviceWorkflow || {}));
    const Vendor = require('../../domains/vendors/vendor.model');
    const Labour = require('../../domains/service/models/labour.model');
    const [vendors, labour] = await Promise.all([
      Vendor.find({ _id: { $in: sws.map((w) => w.vendorId).filter(Boolean) }, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('name').lean(),
      Labour.find({ _id: { $in: sws.flatMap((w) => w.labourIds || []) } }).setOptions({ includeDeleted: true }).select('name').lean(),
    ]);
    const vendorName = new Map(vendors.map((v) => [String(v._id), v.name]));
    const labourName = new Map(labour.map((l) => [String(l._id), l.name]));

    const group = () => {
      const rows = new Map();
      return {
        add(id, name, { ok, d, late }) {
          const f = rows.get(id) || { id, name, finished: 0, onTime: 0, withDue: 0, days: 0, timed: 0, delays: 0 };
          rows.set(id, f);
          f.finished++; if (ok) f.onTime++;
          if (ok !== null) f.withDue++;
          if (d !== null) { f.days += d; f.timed++; }
          f.delays += late;
        },
        list: () => [...rows.values()].map(({ days, timed, ...f }) => ({ ...f, avgDays: timed ? days / timed : null })).sort((x, y) => y.finished - x.finished || x.name.localeCompare(y.name)),
      };
    };
    const byFitter = group(); const byVendor = group(); const byLabour = group();
    const reasons = {}; const finished = []; const delayed = [];
    let onTime = 0; let withDue = 0; let imported = 0; let days = 0; let timed = 0; let delays = 0;
    for (const o of orders) {
      const client = o.clientSnapshot?.company || o.clientSnapshot?.name || '';
      o.lineItems.forEach((li) => {
        const sw = li.serviceWorkflow || {};
        const vendor = sw.vendorId ? vendorName.get(String(sw.vendorId)) || 'Removed vendor' : '';
        const crew = (sw.labourIds || []).map((id) => ({ id: String(id), name: labourName.get(String(id)) || 'Removed labour' }));
        const name = sw.serviceExecutiveId?.name || vendor || 'Labour team';
        (sw.delays || []).filter((d) => within(d.at)).forEach((d) => {
          delays++; reasons[d.reason || 'Other'] = (reasons[d.reason || 'Other'] || 0) + 1;
          delayed.push({ orderNumber: o.orderNumber, description: li.description, client, who: name, reason: d.reason || 'Other', note: d.note || '', at: d.at, clearedAt: d.clearedAt || null });
        });
        if (!within(sw.completedAt)) return;
        if (!jobTiming.doneHere(sw)) { imported++; return; }
        const due = li.deliveryDate || o.deliveryDate;
        const ok = jobTiming.onTime(sw.completedAt, due);
        const handed = (li.productionWorkflow?.auditLogs || []).filter((l) => l.action === 'Handed to service').slice(-1)[0]?.timestamp;
        const d = handed ? Math.max(0, (new Date(sw.completedAt) - new Date(handed)) / 864e5) : null;
        const row = { ok, d, late: (sw.delays || []).length };
        // One job can involve a fitter, labour and a vendor: each list counts it once for each of them.
        if (sw.serviceExecutiveId) byFitter.add(idOf(sw.serviceExecutiveId), sw.serviceExecutiveId.name || 'Removed employee', row);
        if (sw.vendorId) byVendor.add(String(sw.vendorId), vendor, row);
        new Map(crew.map((c) => [c.id, c])).forEach((c) => byLabour.add(c.id, c.name, row));
        if (ok) onTime++;
        if (ok !== null) withDue++;
        if (d !== null) { days += d; timed++; }
        finished.push({ orderNumber: o.orderNumber, description: li.description, client, fitter: name, vendor, labour: crew.map((c) => c.name).join(', '), finishedAt: sw.completedAt, due, onTime: ok, days: d, acceptedBy: sw.clientConfirmation?.name || '' });
      });
    }
    finished.sort((x, y) => new Date(y.finishedAt) - new Date(x.finishedAt));
    delayed.sort((x, y) => new Date(y.at) - new Date(x.at));
    res.json({
      success: true,
      data: {
        from, to, finished: finished.length, onTime, withDue, imported, delays, avgDays: timed ? days / timed : null,
        reasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })).sort((x, y) => y.count - x.count),
        byFitter: byFitter.list(), byVendor: byVendor.list(), byLabour: byLabour.list(),
        jobs: finished, delayed,
      },
    });
  } catch (err) { fail(res, err); }
};

exports.DELAY_REASONS = DELAY_REASONS;
exports.MANAGER_ROLES = MANAGER_ROLES;
exports.inService = inService;
