/**
 * Designer reports: performance, productivity, client follow-up and approval proofs.
 *
 * A design job is one order line item with a designerWorkflow. It counts for a designer when
 * they are in its assignedDesigners, or the whole order is assigned to them (designAssignedTo).
 * Period figures are counted by when each thing happened (assigned, started, completed, sent
 * back for changes), in the viewer's time zone, using the same Month / Year / Custom windows
 * as the Performance page.
 */
const orderPeople = require('./orderPeople.service');
const jobTiming = require('./jobTiming');
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const { periodWindow } = require('./performanceReport.service');

const DONE = ['Completed', 'Client-Design Approved'];
const CLOSED_ORDER = ['Draft', 'Pending_Approval', 'Cancelled'];
const PROOF_TYPES = ['APPROVAL_PROOF', 'DEMO'];

const tzKey = (date, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(date);
const within = (d, win) => d && new Date(d) >= win.start && new Date(d) < win.end;
const hours = (a, b) => (new Date(b) - new Date(a)) / 36e5;
const round1 = (n) => Math.round(n * 10) / 10;

// When the job was started: the saved startedAt, else the first "In Progress" step.
const startedAtOf = (wf) => wf.startedAt
  || (wf.statusHistory || []).find((h) => h.status === 'In Progress')?.changedAt
  || null;

const isMine = (order, item, designerId) => {
  if (!designerId) return true;
  const id = String(designerId);
  return (item.designerWorkflow?.assignedDesigners || []).some((d) => String(d.userId) === id)
    || String(order.designAssignedTo || '') === id;
};

// Every design job the viewer may see, flattened to one row per job.
async function loadJobs(designerId) {
  const orders = await Order.find({
    'lineItems.designerWorkflow': { $exists: true },
    status: { $nin: CLOSED_ORDER },
    orderType: { $ne: 'Historical' },
  })
    .select('orderNumber clientSnapshot lineItems createdAt deliveryDate designAssignedTo salesExec status')
    .populate('salesExec', 'name phone')
    .lean();

  const jobs = [];
  for (const o of orders) {
    (o.lineItems || []).forEach((item, itemIndex) => {
      const wf = item.designerWorkflow;
      if (!wf || !isMine(o, item, designerId)) return;
      // The order is finished: a design nobody closed is no longer waiting work.
      if (['Completed', 'Delivered'].includes(o.status) && !DONE.includes(wf.currentStatus || 'Assigned')) return;
      const assignedAt = (wf.assignedDesigners || []).find((d) => !designerId || String(d.userId) === String(designerId))?.assignedAt
        || wf.statusHistory?.[0]?.changedAt || o.createdAt;
      jobs.push({
        orderId: o._id,
        orderNumber: o.orderNumber,
        itemIndex,
        description: item.description,
        client: {
          name: o.clientSnapshot?.name || '',
          company: o.clientSnapshot?.company || '',
          phone: o.clientSnapshot?.phone || '',
          email: o.clientSnapshot?.email || '',
        },
        salesExec: o.salesExec ? { name: o.salesExec.name, phone: o.salesExec.phone } : null,
        status: wf.currentStatus || 'Assigned',
        workflowType: wf.workflowType || 'DESIGN_CREATED',
        priority: wf.priority || 'Normal',
        revisionCount: wf.revisionCount || 0,
        assignedAt,
        startedAt: startedAtOf(wf),
        completedAt: wf.completedAt || null,
        approvalUploadedAt: wf.approvalUploadedAt || null,
        due: item.deliveryDate || wf.deadline || o.deliveryDate || null,
        history: (wf.statusHistory || []).map((h) => ({ status: h.status, at: h.changedAt, note: h.note || '' })),
        files: (item.serviceFiles || []).map((f) => ({
          type: f.type, url: f.fileUrl, name: f.fileName || '', size: f.fileSize || 0,
          at: f.uploadedAt, version: f.version || 1,
        })),
      });
    });
  }
  return jobs;
}

// A job is late when it is still open after its due date, or was finished after it.
const dueEnd = (due) => (due ? new Date(new Date(due).setHours(23, 59, 59, 999)) : null);
const isLateOpen = (j, now) => !DONE.includes(j.status) && j.due && dueEnd(j.due) < now;
const finishedOnTime = (j) => jobTiming.onTime(j.completedAt, j.due);

async function designStats({ designerId, period, tz = 'Asia/Kolkata' }) {
  const now = new Date();
  const win = periodWindow(period, tz, now);
  const jobs = await loadJobs(designerId);

  // ── What happened in the period ───────────────────────────────────────────
  const assigned = jobs.filter((j) => within(j.assignedAt, win));
  const started = jobs.filter((j) => within(j.startedAt, win));
  const completed = jobs.filter((j) => DONE.includes(j.status) && within(j.completedAt, win));
  const revisionSteps = jobs.flatMap((j) => j.history.filter((h) => h.status === 'Revision Requested' && within(h.at, win)).map((h) => ({ job: j, at: h.at })));
  const onTime = completed.filter(finishedOnTime);
  const withDue = completed.filter((j) => j.due); // without a due date there is nothing to be on time for
  const firstTime = completed.filter((j) => j.revisionCount === 0);
  const turnaround = completed
    .map((j) => hours(j.startedAt || j.assignedAt, j.completedAt))
    .filter((h) => h >= 0);
  const avgHours = turnaround.length ? turnaround.reduce((a, b) => a + b, 0) / turnaround.length : null;

  // Day by day, for the chart and the table.
  const byDay = Object.fromEntries(win.days.map((d) => [d.key, { key: d.key, weekday: d.weekday, assigned: 0, started: 0, completed: 0, revisions: 0 }]));
  const bump = (date, field) => { const k = date && tzKey(new Date(date), tz); if (byDay[k]) byDay[k][field] += 1; };
  assigned.forEach((j) => bump(j.assignedAt, 'assigned'));
  started.forEach((j) => bump(j.startedAt, 'started'));
  completed.forEach((j) => bump(j.completedAt, 'completed'));
  revisionSteps.forEach((r) => bump(r.at, 'revisions'));

  const countBy = (list, key) => list.reduce((acc, j) => { acc[j[key]] = (acc[j[key]] || 0) + 1; return acc; }, {});

  // ── Right now ─────────────────────────────────────────────────────────────
  const open = jobs.filter((j) => !DONE.includes(j.status));
  const queue = {
    assigned: open.filter((j) => j.status === 'Assigned').length,
    inProgress: open.filter((j) => j.status === 'In Progress').length,
    waitingClient: open.filter((j) => j.status === 'Demo Shared').length,
    revisions: open.filter((j) => j.status === 'Revision Requested').length,
    late: open.filter((j) => isLateOpen(j, now)).length,
  };

  return {
    period: { label: win.label, unit: win.unit, from: win.firstKey, to: win.lastKey, isCurrent: win.isCurrent },
    summary: {
      assigned: assigned.length,
      started: started.length,
      completed: completed.length,
      revisions: revisionSteps.length,
      onTime: onTime.length,
      withDue: withDue.length,
      onTimeRate: withDue.length ? Math.round((onTime.length / withDue.length) * 100) : null,
      firstTimeRate: completed.length ? Math.round((firstTime.length / completed.length) * 100) : null,
      avgTurnaroundHours: avgHours == null ? null : round1(avgHours),
      fastestHours: turnaround.length ? round1(Math.min(...turnaround)) : null,
      slowestHours: turnaround.length ? round1(Math.max(...turnaround)) : null,
    },
    days: Object.values(byDay),
    completedByPriority: countBy(completed, 'priority'),
    completedByType: countBy(completed, 'workflowType'),
    queue,
    completedList: completed
      .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt))
      .map((j) => ({
        orderId: j.orderId, orderNumber: j.orderNumber, itemIndex: j.itemIndex, description: j.description,
        client: j.client.company || j.client.name, priority: j.priority, revisionCount: j.revisionCount,
        completedAt: j.completedAt, due: j.due, onTime: finishedOnTime(j),
        hours: round1(hours(j.startedAt || j.assignedAt, j.completedAt)),
      })),
  };
}

// Open jobs grouped by client, with what each client is waiting on.
async function clientBoard({ designerId }) {
  const now = new Date();
  const jobs = await loadJobs(designerId);
  const lastStep = (j, status) => [...j.history].reverse().find((h) => h.status === status)?.at || null;
  const rows = jobs.map((j) => {
    const waitingSince = j.status === 'Demo Shared' ? (lastStep(j, 'Demo Shared') || j.approvalUploadedAt) : null;
    const lastActivity = [j.assignedAt, j.startedAt, j.completedAt, ...j.history.map((h) => h.at), ...j.files.map((f) => f.at)]
      .filter(Boolean).map((d) => new Date(d)).sort((a, b) => b - a)[0] || null;
    return {
      ...j,
      history: j.history.slice(-6),
      files: undefined,
      proofs: j.files.filter((f) => PROOF_TYPES.includes(f.type)).length,
      finals: j.files.filter((f) => f.type === 'FINAL').length,
      waitingDays: waitingSince ? Math.floor((now - new Date(waitingSince)) / 864e5) : null,
      late: isLateOpen(j, now),
      lastActivity,
    };
  });

  const groups = {};
  for (const r of rows) {
    const key = (r.client.phone || r.client.company || r.client.name || 'unknown').toLowerCase();
    if (!groups[key]) groups[key] = { key, client: r.client, salesExec: r.salesExec, jobs: [] };
    groups[key].jobs.push(r);
  }
  const clients = Object.values(groups).map((g) => {
    const openJobs = g.jobs.filter((j) => !DONE.includes(j.status));
    return {
      ...g,
      open: openJobs.length,
      waitingClient: openJobs.filter((j) => j.status === 'Demo Shared').length,
      revisions: openJobs.filter((j) => j.status === 'Revision Requested').length,
      late: openJobs.filter((j) => j.late).length,
      longestWaitDays: Math.max(0, ...openJobs.map((j) => j.waitingDays || 0)),
      lastActivity: g.jobs.map((j) => j.lastActivity).filter(Boolean).sort((a, b) => b - a)[0] || null,
      jobs: g.jobs.sort((a, b) => Number(DONE.includes(a.status)) - Number(DONE.includes(b.status))),
    };
  });
  // Clients who need a nudge first: waiting longest, then changes asked, then late.
  clients.sort((a, b) => (b.longestWaitDays - a.longestWaitDays) || (b.revisions - a.revisions) || (b.late - a.late) || (b.open - a.open));
  await orderPeople.attach(clients, (c) => c.jobs[0]?.orderId);
  return {
    clients,
    totals: {
      clients: clients.filter((c) => c.open > 0).length,
      waitingClient: clients.reduce((s, c) => s + c.waitingClient, 0),
      revisions: clients.reduce((s, c) => s + c.revisions, 0),
      late: clients.reduce((s, c) => s + c.late, 0),
    },
  };
}

// Every proof or demo shared with a client, newest first, with where that job stands.
async function proofList({ designerId }) {
  const jobs = await loadJobs(designerId);
  const proofs = [];
  for (const j of jobs) {
    const mine = j.files.filter((f) => PROOF_TYPES.includes(f.type)).sort((a, b) => new Date(b.at) - new Date(a.at));
    mine.forEach((f, i) => {
      const outcome = i > 0 ? 'replaced'
        : DONE.includes(j.status) ? 'approved'
          : j.status === 'Revision Requested' ? 'changes'
            : 'waiting';
      proofs.push({
        ...f, latest: i === 0, outcome,
        orderId: j.orderId, orderNumber: j.orderNumber, itemIndex: j.itemIndex, description: j.description,
        client: j.client, status: j.status, revisionCount: j.revisionCount,
      });
    });
  }
  proofs.sort((a, b) => new Date(b.at) - new Date(a.at));
  const latest = proofs.filter((p) => p.latest);
  const needProof = jobs.filter((j) => !DONE.includes(j.status) && j.status !== 'Assigned'
    && !j.files.some((f) => PROOF_TYPES.includes(f.type)))
    .map((j) => ({ orderId: j.orderId, orderNumber: j.orderNumber, itemIndex: j.itemIndex, description: j.description, client: j.client, status: j.status }));
  return {
    proofs,
    needProof,
    totals: {
      shared: latest.length,
      waiting: latest.filter((p) => p.outcome === 'waiting').length,
      changes: latest.filter((p) => p.outcome === 'changes').length,
      approved: latest.filter((p) => p.outcome === 'approved').length,
    },
  };
}

const toId = (v) => (mongoose.isValidObjectId(v) ? new mongoose.Types.ObjectId(String(v)) : null);

module.exports = { designStats, clientBoard, proofList, toId, DONE };
