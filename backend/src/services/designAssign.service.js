// How design jobs reach designers: settings, who is available, auto-assign, and time worked.
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const User = require('../domains/users/user.model');
const DesignSettings = require('../domains/design/designSettings.model');
const DesignerAway = require('../domains/design/designerAway.model');

const { CLOSED } = require('./jobFlow.service');

const DONE = ['Completed', 'Client-Design Approved'];
const SIZES = ['Simple', 'Medium', 'Complex'];
// Roles that always manage design assignments. Design leads (set in settings) also can.
const MANAGER_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER'];
// Only these may change the rules or choose design leads.
const OWNER_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD'];

const Leave = () => require('../domains/hr/leave.model');
const Notification = () => require('../domains/hr/notification.model');

async function getSettings() {
  let s = await DesignSettings.findOne({ key: 'main' });
  if (!s) {
    try { s = await DesignSettings.create({ key: 'main' }); } catch { s = await DesignSettings.findOne({ key: 'main' }); }
  }
  return s;
}

const isLead = (user, settings) => (settings?.leads || []).some((id) => String(id) === String(user?._id));
const canManage = (user, settings) => MANAGER_ROLES.includes(user?.role) || (user?.role === 'DESIGNER' && isLead(user, settings));
const canChangeRules = (user) => OWNER_ROLES.includes(user?.role);

// Company date (YYYY-MM-DD) for a moment, using the settings' time offset.
function dayKey(date = new Date(), offset = 330) {
  return new Date(new Date(date).getTime() + offset * 60000).toISOString().slice(0, 10);
}

// Who is working, keyed by designer id. away: true when marked away or on approved leave that day.
async function designerDay(dateKey, settings) {
  const s = settings || await getSettings();
  const designers = await User.find({ role: 'DESIGNER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('name phone noticeUntil').sort({ name: 1 }).lean();
  const ids = designers.map((d) => d._id);
  const offset = s.tzOffsetMinutes ?? 330;
  // The company day, as a real time range, to match leave dates stored as moments.
  const dayStart = new Date(new Date(`${dateKey}T00:00:00.000Z`).getTime() - offset * 60000);
  const dayEnd = new Date(dayStart.getTime() + 864e5 - 1);
  const [marks, leaves] = await Promise.all([
    DesignerAway.find({ user: { $in: ids }, date: dateKey }).populate('setBy', 'name').lean(),
    Leave().find({ employee: { $in: ids }, status: { $in: ['HR_APPROVED', 'ADMIN_APPROVED'] }, fromDate: { $lte: dayEnd }, toDate: { $gte: dayStart } }).select('employee leaveType').lean(),
  ]);
  const out = {};
  for (const d of designers) out[String(d._id)] = { _id: d._id, name: d.name, phone: d.phone, away: !!d.noticeUntil, reason: d.noticeUntil ? 'Serving notice' : '', source: d.noticeUntil ? 'notice' : null, lead: isLead(d, s) };
  for (const m of marks) Object.assign(out[String(m.user)], { away: true, reason: m.reason, source: 'marked', setBy: m.setBy?.name || '' });
  for (const l of leaves) Object.assign(out[String(l.employee)], { away: true, reason: `On leave (${(l.leaveType || '').toLowerCase()})`, source: 'leave' });
  return out;
}

// The client a job belongs to, so one client's designs stay with one designer.
function clientKey(order) {
  if (order.client) return `c:${order.client}`;
  const phone = String(order.clientSnapshot?.phone || '').replace(/\D/g, '').slice(-10);
  if (phone.length >= 6) return `p:${phone}`;
  const name = (order.clientSnapshot?.company || order.clientSnapshot?.name || '').trim().toLowerCase();
  return name ? `n:${name}` : `o:${order._id}`;
}

const designerIdsOf = (order, item) => {
  const own = (item.designerWorkflow?.assignedDesigners || []).map((d) => String(d.userId?._id || d.userId));
  if (own.length) return own;
  return order.designAssignedTo ? [String(order.designAssignedTo?._id || order.designAssignedTo)] : [];
};

const estimateOf = (wf, settings) => wf?.estimateMinutes || settings.sizeMinutes?.[wf?.size || 'Medium'] || 180;

function parseHM(hm, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
}

// Minutes of working hours between two moments (company time, working days only).
function workingMinutes(from, to, settings) {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (!(b > a)) return 0;
  const offset = (settings.tzOffsetMinutes ?? 330) * 60000;
  const ws = parseHM(settings.workStart, 570);
  const we = parseHM(settings.workEnd, 1110);
  const days = settings.workDays?.length ? settings.workDays : [1, 2, 3, 4, 5, 6];
  let total = 0;
  // Walk company days from the start day to the end day.
  let dayStartLocal = Math.floor((a + offset) / 864e5) * 864e5; // midnight, company time, as a shifted epoch
  const endLocal = b + offset;
  for (let guard = 0; dayStartLocal <= endLocal && guard < 800; guard++, dayStartLocal += 864e5) {
    const weekday = new Date(dayStartLocal).getUTCDay();
    if (!days.includes(weekday)) continue;
    const winStart = dayStartLocal + ws * 60000 - offset;
    const winEnd = dayStartLocal + we * 60000 - offset;
    const s = Math.max(a, winStart);
    const e = Math.min(b, winEnd);
    if (e > s) total += (e - s) / 60000;
  }
  return Math.round(total);
}

// Time spent designing: every stretch the job sat in "In Progress", counted in working hours only.
function workedMinutes(wf, settings, now = new Date()) {
  const h = [...(wf?.statusHistory || [])].filter((x) => x.changedAt).sort((x, y) => new Date(x.changedAt) - new Date(y.changedAt));
  let total = 0;
  let since = null;
  for (const step of h) {
    // A note-only entry (assigned, moved) repeats the current status: it neither starts nor stops the clock.
    if (step.status === 'In Progress') { if (!since) since = step.changedAt; continue; }
    if (since) { total += workingMinutes(since, step.changedAt, settings); since = null; }
  }
  if (since && (wf?.currentStatus || '') === 'In Progress') total += workingMinutes(since, now, settings);
  return total;
}

// Open work per designer: number of jobs and the hours they should take.
async function openLoad(settings) {
  const orders = await Order.find({ 'lineItems.designerWorkflow': { $exists: true }, status: { $nin: CLOSED }, orderType: { $ne: 'Historical' } })
    .select('lineItems.designerWorkflow designAssignedTo').lean();
  const load = {};
  for (const o of orders) {
    o.lineItems.forEach((item) => {
      const wf = item.designerWorkflow;
      if (!wf || DONE.includes(wf.currentStatus)) return;
      for (const id of designerIdsOf(o, item)) {
        const l = (load[id] ||= { jobs: 0, minutes: 0 });
        l.jobs++; l.minutes += Math.max(0, estimateOf(wf, settings) - workedMinutes(wf, settings));
      }
    });
  }
  return load;
}

// The designer who already handles this client, if any (open work first, then the last 6 months).
async function clientDesigner(order, available) {
  const key = clientKey(order);
  const or = [];
  if (order.client) or.push({ client: order.client });
  const phone = String(order.clientSnapshot?.phone || '').replace(/\D/g, '').slice(-10);
  if (phone.length >= 6) or.push({ 'clientSnapshot.phone': { $regex: `${phone}$` } });
  if (!or.length) return null;
  const since = new Date(Date.now() - 183 * 864e5);
  const others = await Order.find({ _id: { $ne: order._id }, $or: or, createdAt: { $gte: since }, 'lineItems.designerWorkflow': { $exists: true } })
    .select('client clientSnapshot lineItems.designerWorkflow designAssignedTo updatedAt').sort({ updatedAt: -1 }).limit(30).lean();
  let recent = null;
  for (const o of others) {
    if (clientKey(o) !== key) continue;
    for (const item of o.lineItems) {
      if (!item.designerWorkflow) continue;
      const ids = designerIdsOf(o, item).filter((id) => available.has(id));
      if (!ids.length) continue;
      if (!DONE.includes(item.designerWorkflow.currentStatus)) return ids[0]; // open work wins
      recent ||= ids[0];
    }
  }
  return recent;
}

// Picks a designer for a new order. Returns { id, why } or null when nobody is free.
async function pickDesigner(order, settings, day) {
  const free = Object.values(day).filter((d) => !d.away);
  if (!free.length) return null;
  const available = new Set(free.map((d) => String(d._id)));
  if (settings.keepClientTogether) {
    const same = await clientDesigner(order, available);
    if (same) return { id: same, why: 'already designs for this client' };
  }
  if (settings.mode === 'LEAST_BUSY') {
    const load = await openLoad(settings);
    free.sort((a, b) => ((load[a._id]?.minutes || 0) - (load[b._id]?.minutes || 0)) || ((load[a._id]?.jobs || 0) - (load[b._id]?.jobs || 0)) || a.name.localeCompare(b.name));
    return { id: String(free[0]._id), why: 'has the least work right now' };
  }
  // Take turns: the next designer after the last one picked, in name order, skipping anyone away.
  const everyone = Object.values(day).sort((a, b) => a.name.localeCompare(b.name));
  const last = everyone.findIndex((d) => String(d._id) === String(settings.lastTurn));
  for (let step = 1; step <= everyone.length; step++) {
    const d = everyone[(last + step + everyone.length) % everyone.length];
    if (!d.away) return { id: String(d._id), why: 'next in turn', turn: true };
  }
  return null;
}

async function notify(list) {
  const N = Notification();
  for (const n of list) { try { await N.create(n); } catch { /* a missed bell alert must not stop the work */ } }
}

// Gives every unassigned design job on this order to one designer. Mutates the order; the caller saves it.
async function autoAssignOrder(order, actor, { force = false, quiet = false } = {}) {
  const settings = await getSettings();
  const waiting = order.lineItems.filter((li) => li.designerWorkflow && !DONE.includes(li.designerWorkflow.currentStatus) && !(li.designerWorkflow.assignedDesigners || []).length);
  if (!waiting.length) return { assigned: false, reason: 'Nothing to assign' };
  if (!settings.autoAssign && !force) {
    order.addTimelineEvent('Waiting for a designer', 'Auto-assign is off. A manager will choose the designer.', actor);
    return { assigned: false, reason: 'Auto-assign is off' };
  }
  const day = await designerDay(dayKey(new Date(), settings.tzOffsetMinutes), settings);
  const pick = await pickDesigner(order, settings, day);
  if (!pick) {
    order.addTimelineEvent('Waiting for a designer', 'No designer is available today. A manager will choose the designer.', actor);
    return { assigned: false, reason: 'No designer available today' };
  }
  const designer = day[pick.id];
  const now = new Date();
  for (const li of waiting) {
    const wf = li.designerWorkflow;
    wf.assignedDesigners = [{ userId: designer._id, assignedAt: now, role: 'PRIMARY' }];
    wf.assignedHow = 'Auto';
    wf.statusHistory = wf.statusHistory || [];
    wf.statusHistory.push({ status: wf.currentStatus || 'Assigned', changedAt: now, changedBy: actor?._id, note: `Assigned to ${designer.name} automatically (${pick.why})` });
  }
  order.designAssignedTo = designer._id;
  order.markModified('lineItems');
  order.addTimelineEvent('Designer Assigned', `${designer.name} assigned automatically: ${pick.why}.`, actor);
  if (pick.turn) await DesignSettings.updateOne({ key: 'main' }, { $set: { lastTurn: designer._id } });
  const list = waiting.slice(0, 3).map((li) => li.description).join(', ') + (waiting.length > 3 ? ` and ${waiting.length - 3} more` : '');
  if (!quiet) await notify([{ recipient: designer._id, sender: actor?._id, type: 'System', title: waiting.length === 1 ? 'New design job for you' : `${waiting.length} design jobs for you`, message: `${order.clientSnapshot?.company || order.clientSnapshot?.name || 'A client'}: ${list}.`.slice(0, 500), link: '/design/work?tab=assigned' }]);
  return { assigned: true, designer: { _id: designer._id, name: designer.name }, why: pick.why, count: waiting.length };
}

module.exports = {
  DONE, SIZES, MANAGER_ROLES, OWNER_ROLES,
  getSettings, isLead, canManage, canChangeRules, dayKey, designerDay, clientKey, designerIdsOf,
  estimateOf, workingMinutes, workedMinutes, openLoad, pickDesigner, autoAssignOrder, notify,
};
