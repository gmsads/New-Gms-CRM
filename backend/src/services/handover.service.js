/**
 * Handing over work when someone leaves or is away.
 *   1. start    everything unfinished moves to their manager (design jobs wait without a designer)
 *   2. share    the manager gives it out, client by client, so one client never ends up with two people
 *   3. giveBack after an absence, what is still open returns to the first owner
 * Every move changes a record only if the person we expect still has it, so two managers working
 * at once, or a double click, never overwrite each other.
 */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Team = require('../domains/hr/team.model');
const HandoverItem = require('../domains/hr/handoverItem.model');
const Notification = require('../domains/hr/notification.model');
const Order = require('../domains/orders/order.model');
const Lead = require('../domains/telecrm/models/lead.model');
const { istKey } = require('./payrollCalc');
const Prospect = require('../domains/sales/prospects/prospect.model');
const { KINDS, byKind, workOf, holdersOf } = require('./handoverKinds');
const { AVAILABLE, canTakeWork } = require('../utils/available');
const { getManagedUserIds, getLeadUserIds } = require('../utils/team.helper');
const { isTeamLead } = require('../domains/hr/positions');
const { onLeave } = require('../utils/onLeave');

const TOP = ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'COO'];
const EVERYONE = [...TOP, 'HR'];
const MANAGERS = ['BRANCH_HEAD', 'SR_SALES_MANAGER', 'SALES_MANAGER', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
const USERS = [...EVERYONE, ...MANAGERS];
/** Who does the work of each lane, and which managers can run it. */
const LANES = {
  SALES: { title: 'Sales', roles: ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'AGENT', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'BRANCH_HEAD'], managers: [...TOP, 'BRANCH_HEAD', 'SR_SALES_MANAGER', 'SALES_MANAGER'], fallback: ['BRANCH_HEAD'] },
  DESIGN: { title: 'Design', roles: ['DESIGNER'], managers: [...TOP, 'BRANCH_HEAD', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER'], fallback: ['PRODUCTION_MANAGER', 'OPERATION_MANAGER'], anyone: true },
  PRODUCTION: { title: 'Production', roles: ['PRODUCTION_EXEC', 'PRODUCTION_MANAGER'], managers: [...TOP, 'OPERATION_MANAGER', 'PRODUCTION_MANAGER'], fallback: ['PRODUCTION_MANAGER', 'OPERATION_MANAGER'], anyone: true },
  SERVICE: { title: 'Service', roles: ['SERVICE_EXEC', 'SERVICE_MANAGER'], managers: [...TOP, 'OPERATION_MANAGER', 'SERVICE_MANAGER'], fallback: ['SERVICE_MANAGER', 'OPERATION_MANAGER'], anyone: true },
  OPERATIONS: { title: 'Operations', roles: ['OPERATION_EXEC', 'OPERATION_MANAGER'], managers: [...TOP, 'OPERATION_MANAGER', 'BRANCH_HEAD'], fallback: ['OPERATION_MANAGER'], anyone: true },
  OTHER: { title: 'Tasks', roles: null, managers: null, fallback: [] },
  ROLE: { title: 'Set-up', roles: null, managers: null, fallback: [] },
};

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const str = (v) => (v ? String(v._id || v) : null);
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const cleanId = (v, what = 'Pick a person from the list.') => { if (typeof v !== 'string' || !mongoose.isValidObjectId(v)) throw fail(what); return v; };
const brief = (u) => (u ? { id: String(u._id), name: u.name, role: u.role } : null);
const keyOf = (i) => `${i.record}:${i.line ?? ''}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const tell = (rows) => (rows.length ? Notification.insertMany(rows.map((r) => ({ type: 'System', ...r }))).catch((e) => console.error('[Handover] alert:', e.message)) : null);
const personById = (id) => User.findOne({ _id: id, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('name role status noticeUntil reportingManager homeBranch isDeleted').lean();

/** People this user may see and act for; null means everyone. */
const scopeOf = async (user) => (EVERYONE.includes(user.role) ? null : isTeamLead(user) ? getLeadUserIds(user) : (await getManagedUserIds(user)) || [String(user._id)]);

const mayHandle = (owner, user) => !['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(owner.role) || ['ADMIN', 'MD_CEO'].includes(user.role);

async function checkOwner(id, user) {
  const owner = await personById(cleanId(String(id)));
  if (!owner) throw fail('That person is no longer in the CRM.', 404);
  const ids = await scopeOf(user);
  if (ids && (String(owner._id) === String(user._id) || !ids.includes(String(owner._id)))) throw fail('This person is not in your team.', 403);
  if (!mayHandle(owner, user)) throw fail('Only Admin or MD can hand over the work of an Admin or MD.', 403);
  return owner;
}

/** Reporting manager, then team manager or leader, then branch head, then Admin. */
async function managersFor(owner) {
  const teams = await Team.find({ isActive: { $ne: false }, $or: [{ members: owner._id }, { teamLeader: owner._id }] }).select('manager teamLeader').lean();
  const heads = owner.homeBranch ? await User.find({ role: 'BRANCH_HEAD', homeBranch: owner.homeBranch, ...AVAILABLE }).select('_id').lean() : [];
  const admins = await User.find({ role: { $in: ['ADMIN', 'MD_CEO', 'CEO'] }, ...AVAILABLE }).sort({ createdAt: 1 }).select('_id').lean();
  const order = [owner.reportingManager, ...teams.flatMap((t) => [t.manager, t.teamLeader]), ...heads.map((h) => h._id), ...admins.map((a) => a._id)].filter(Boolean).map(String);
  const ids = [...new Set(order)].filter((id) => id !== String(owner._id));
  const people = new Map((await User.find({ _id: { $in: ids } }).select('name role position status noticeUntil').lean()).map((u) => [String(u._id), u]));
  const away = await onLeave(ids);
  return ids.map((id) => people.get(id)).filter((u) => canTakeWork(u) && (TOP.includes(u.role) || MANAGERS.includes(u.role) || isTeamLead(u)))
    .sort((a, b) => Number(away.has(String(a._id))) - Number(away.has(String(b._id)))); // a manager on leave comes last
}

/** A lane needs a manager who can open its screens: a sales manager cannot run print jobs. */
async function laneManagers(owner, main) {
  const out = {};
  for (const [lane, l] of Object.entries(LANES)) {
    out[lane] = main;
    if (!l.managers || l.managers.includes(main.role)) continue;
    const people = await User.find({ role: { $in: [...l.fallback, 'ADMIN', 'MD_CEO', 'CEO'] }, _id: { $ne: owner._id }, ...AVAILABLE }).select('name role homeBranch').sort({ createdAt: 1 }).lean();
    const rank = (u) => (l.fallback.includes(u.role) ? l.fallback.indexOf(u.role) : 9) * 2 + (str(u.homeBranch) === str(owner.homeBranch) ? 0 : 1);
    out[lane] = people.sort((a, b) => rank(a) - rank(b))[0] || main;
  }
  return out;
}

// ── Moving records ──────────────────────────────────────────────────────────

/** Design jobs: take one person off these lines. The order-level designer first becomes each line's own, so finished work keeps its credit. */
async function takeOffDesign(items, from, actor) {
  const byOrder = new Map();
  items.forEach((i) => byOrder.set(String(i.record), [...(byOrder.get(String(i.record)) || []), i.line]));
  for (const [id, lines] of byOrder) {
    for (let tries = 0; tries < 3; tries++) {
      const o = await Order.findById(id).select('__v designAssignedTo lineItems.description lineItems.designerWorkflow.currentStatus lineItems.designerWorkflow.assignedDesigners').lean();
      if (!o) break;
      const set = {}; const push = { timeline: { event: 'Handed over', detail: `${plural(lines.length, 'design job')} of ${from.name} waiting for a designer`, by: actor._id, byRole: actor.role, at: new Date() } };
      o.lineItems.forEach((li, n) => {
        const wf = li.designerWorkflow;
        if (!wf) return;
        let own = wf.assignedDesigners || [];
        if (!own.length && o.designAssignedTo) own = [{ userId: o.designAssignedTo, assignedAt: new Date(), role: 'PRIMARY' }];
        if (lines.includes(n)) {
          own = own.filter((d) => str(d.userId) !== String(from._id));
          push[`lineItems.${n}.designerWorkflow.statusHistory`] = { status: wf.currentStatus || 'Assigned', changedAt: new Date(), changedBy: actor._id, note: `Taken off ${from.name} (handover)` };
        }
        set[`lineItems.${n}.designerWorkflow.assignedDesigners`] = own;
      });
      const r = await Order.updateOne({ _id: id, __v: o.__v }, { $set: set, $unset: { designAssignedTo: 1 }, $push: push, $inc: { __v: 1 } });
      if (r.modifiedCount) break;
    }
  }
}

/**
 * Give records to `to`. Each item: { record, line, expect: id or null, value: id or null }.
 * Returns the keys of the ones that really moved.
 */
const WON = { $or: [{ stage: 'Won' }, { status: { $in: ['Sale Confirmed', 'Order Confirmed'] } }] };

async function put(kind, items, from, to, actor) {
  if (!items.length) return new Set();
  const isOrder = kind.model === Order;
  const note = { event: 'Handed over', detail: `${kind.title}: ${from?.name || 'nobody'} to ${to?.name || 'nobody'}`, by: actor._id, byRole: actor.role, at: new Date() };
  const ops = items.map((i) => {
    const path = kind.line ? `lineItems.${i.line}.${kind.line}` : kind.path;
    const $set = { [path]: i.value ? oid(i.value) : null };
    // Reports count a lead in the month it was given, and lending it for a few days is not giving it.
    Object.entries(kind.set || {}).forEach(([k, f]) => { if (!(k === 'assignedDate' && i.reason === 'LENT')) $set[k] = f(to); });
    const update = { $set };
    const $push = { ...(kind.push && kind.push(from, to)), ...(isOrder && { timeline: note }) };
    if (Object.keys($push).length) update.$push = $push;
    if (kind.model.schema.options.optimisticConcurrency) update.$inc = { __v: 1 };
    // Reports read a win's date from the last change, so a handover must not touch it.
    const timestamps = kind.model !== Prospect;
    return { updateOne: { timestamps, filter: { _id: i.record, [path]: i.expect ? oid(i.expect) : null, isDeleted: { $ne: true } }, update } };
  });
  if (kind.model === Prospect && from?._id) {
    const mine = { _id: { $in: items.filter((i) => i.value && String(i.value) !== String(from._id)).map((i) => i.record) } };
    await Prospect.updateMany({ ...mine, firstOwner: null }, { $set: { firstOwner: from._id } }, { timestamps: false });
    await Prospect.updateMany({ ...mine, wonBy: null, ...WON }, { $set: { wonBy: from._id } }, { timestamps: false });
  }
  if (kind.kind === 'APPOINTMENT' && from?._id) {
    const today = new Date(`${istKey(new Date())}T00:00:00+05:30`);
    await kind.model.updateMany({ _id: { $in: items.filter((i) => i.value).map((i) => i.record) }, firstOwner: null, date: { $lt: today } }, { $set: { firstOwner: from._id, handedAt: today } }, { timestamps: false });
  }
  for (let n = 0; n < ops.length; n += 500) await kind.model.bulkWrite(ops.slice(n, n + 500), { ordered: false });
  const now = await holdersOf(kind, items);
  return new Set(items.filter((i) => now.has(keyOf(i)) && (now.get(keyOf(i))[0] || null) === (i.value ? String(i.value) : null)).map(keyOf));
}

// ── 1. Start ────────────────────────────────────────────────────────────────

const readAll = async (id) => {
  const out = [];
  for (const kind of KINDS) out.push({ kind, rows: await workOf(kind, id) });
  return out;
};
/**
 * Leave moves only open work, never reporting lines or teams. For a short leave: every client with
 * something due (or overdue) by `until`, with all of that client's open work, so whoever takes it can see it whole.
 */
const isDue = (r, until) => !!r.urgent || (!!r.dueAt && new Date(r.dueAt) <= until);
const forLeave = (all, { scope, until }) => {
  const open = all.filter((a) => !a.kind.past && a.kind.lane !== 'ROLE');
  if (scope !== 'DUE') return open;
  const due = new Set(open.flatMap((a) => a.rows.filter((r) => isDue(r, until)).map((r) => `${a.kind.lane}|${r.client}`)));
  return open.map((a) => ({ ...a, rows: a.rows.filter((r) => due.has(`${a.kind.lane}|${r.client}`)) }));
};
/** What someone on leave has, for the manager who decides. */
exports.dueWork = async (id, until) => {
  const open = forLeave(await readAll(id), { scope: 'ALL' });
  const moves = forLeave(open, { scope: 'DUE', until });
  const n = (list) => list.reduce((s, a) => s + a.rows.length, 0);
  const lanes = [...new Set(open.filter((a) => a.rows.length).map((a) => a.kind.lane))];
  return {
    open: n(open), due: open.reduce((s, a) => s + a.rows.filter((r) => isDue(r, until)).length, 0), dueMoves: n(moves),
    noDate: open.filter((a) => a.kind.line).reduce((s, a) => s + a.rows.filter((r) => !r.dueAt).length, 0),
    kinds: open.filter((a) => a.rows.length).map((a) => ({ title: a.kind.title, count: a.rows.length })),
    lanes: lanes.map((lane) => ({ lane, count: n(open.filter((a) => a.kind.lane === lane)) })).sort((a, b) => b.count - a.count),
  };
};
const summary = (all) => all.filter((a) => a.rows.length).map(({ kind, rows }) => ({ kind: kind.kind, title: kind.title, lane: kind.lane, past: !!kind.past, count: rows.length }));
const clientsIn = (all, past) => new Set(all.filter((a) => a.kind.lane === 'SALES' && !!a.kind.past === past).flatMap((a) => a.rows.map((r) => r.client)));

/** What someone still has, and who it would go to. Changes nothing. */
exports.preview = async (id, user) => {
  const owner = await checkOwner(id, user);
  const [all, managers, waiting, lent] = await Promise.all([
    readAll(owner._id), managersFor(owner),
    HandoverItem.countDocuments({ state: 'WITH_MANAGER', $or: [{ owner: owner._id }, { 'log.from': owner._id }] }),
    HandoverItem.countDocuments({ owner: owner._id, reason: 'LENT', state: { $in: ['WITH_MANAGER', 'SHARED'] } }),
  ]);
  const now = new Date();
  const open = clientsIn(all, false);
  return {
    person: { ...brief(owner), status: owner.status, noticeUntil: owner.noticeUntil || null },
    kinds: summary(all), total: all.reduce((s, a) => s + a.rows.length, 0),
    open: all.filter((a) => !a.kind.past && !a.kind.setup).reduce((s, a) => s + a.rows.length, 0),
    overdue: all.filter((a) => !a.kind.past).reduce((s, a) => s + a.rows.filter((r) => r.dueAt && new Date(r.dueAt) < now).length, 0),
    clients: open.size, pastClients: [...clientsIn(all, true)].filter((c) => !open.has(c)).length,
    manager: brief(managers[0]), managers: managers.map(brief), waiting, lent,
  };
};

/** Used by the leaving and suspending steps too, which have checked the person already. */
exports.moveToManager = async (owner, { reason, to, leave }, actor) => {
  const managers = await managersFor(owner);
  const main = to ? managers.find((m) => String(m._id) === String(to)) || await User.findOne({ _id: to, role: { $in: [...TOP, ...MANAGERS] }, ...AVAILABLE }).select('name role').lean() : managers[0];
  if (!main || String(main._id) === String(owner._id)) throw fail(to ? 'Pick a manager who is working and not leaving.' : 'There is no manager or Admin to take this work.');
  const lanes = await laneManagers(owner, main);
  const all = leave ? forLeave(await readAll(owner._id), leave) : await readAll(owner._id);
  const now = new Date();
  const got = new Map(); // manager id -> { moved, clients }
  let moved = 0; let missed = 0;

  for (const { kind, rows } of all) {
    if (!rows.length) continue;
    const manager = lanes[kind.lane];
    const direct = kind.lane === 'ROLE'; // nothing to share out: the manager simply takes the place
    // Work already lent to this person goes on under its first owner, so it can still go back.
    const lent = new Map((await HandoverItem.find({ holder: owner._id, kind: kind.kind, reason: 'LENT', state: { $in: ['WITH_MANAGER', 'SHARED'] }, owner: { $ne: owner._id } }).lean()).map((i) => [keyOf(i), i]));
    // Written first: if the server stops half way, a second start picks up whatever did not move.
    const step = { at: now, by: actor._id, from: owner._id, to: kind.design ? null : manager._id };
    const fresh = rows.filter((r) => !lent.has(keyOf(r))).map((r) => ({
      ...r, _id: new mongoose.Types.ObjectId(), kind: kind.kind, lane: kind.lane, owner: owner._id, holder: kind.design ? null : manager._id, manager: manager._id, reason, state: direct ? 'SHARED' : 'WITH_MANAGER', log: [step],
    }));
    if (fresh.length) await HandoverItem.insertMany(fresh);

    let ok;
    if (kind.design) {
      await takeOffDesign(rows, owner, actor);
      const after = await holdersOf(kind, rows);
      ok = new Set(rows.filter((r) => after.has(keyOf(r)) && !after.get(keyOf(r)).includes(String(owner._id))).map(keyOf));
      // Someone else was on the job as well: it goes on with them.
      const others = fresh.filter((f) => after.get(keyOf(f))?.length).map((f) => f._id);
      if (others.length) await HandoverItem.updateMany({ _id: { $in: others } }, { $set: { state: 'CLOSED' } });
    } else {
      // A person cannot report to themselves: if the new manager was in the leaver's team, they report one level up.
      const up = str(owner.reportingManager);
      const value = (r) => (kind.kind === 'REPORT' && String(r.record) === String(manager._id) ? (up && up !== String(manager._id) ? up : null) : String(manager._id));
      ok = await put(kind, rows.map((r) => ({ ...r, reason, expect: r.wasEmpty ? null : String(owner._id), value: value(r) })), owner, manager, actor);
    }
    const lost = fresh.filter((f) => !ok.has(keyOf(f))).map((f) => f._id);
    if (lost.length) await HandoverItem.deleteMany({ _id: { $in: lost } });
    const passed = [...lent.values()].filter((i) => ok.has(keyOf(i))).map((i) => i._id);
    if (passed.length) await HandoverItem.updateMany({ _id: { $in: passed } }, { $set: { holder: kind.design ? null : manager._id, manager: manager._id, state: direct ? 'SHARED' : 'WITH_MANAGER' }, $push: { log: step } });
    // Older rows about the same records are finished: this move replaces them.
    await HandoverItem.updateMany({ holder: owner._id, kind: kind.kind, reason: 'EXIT', state: { $in: ['WITH_MANAGER', 'SHARED'] }, record: { $in: rows.map((r) => r.record) } }, { $set: { state: 'CLOSED' } });

    moved += ok.size; missed += rows.length - ok.size;
    const g = got.get(String(manager._id)) || { moved: 0, clients: new Set() };
    rows.forEach((r) => { if (ok.has(keyOf(r)) && !direct) { g.moved++; g.clients.add(r.client); } });
    got.set(String(manager._id), g);
  }
  // Jobs that were waiting on this person to be shared, with nobody on them yet.
  await HandoverItem.updateMany({ manager: owner._id, state: 'WITH_MANAGER', holder: null }, { $set: { manager: lanes.DESIGN._id } });
  // Someone who is only away stays a design lead.
  if (reason === 'EXIT') await require('../domains/design/designSettings.model').updateMany({}, { $pull: { leads: owner._id } });

  await tell([...got].filter(([id, g]) => g.moved && id !== String(actor._id)).map(([id, g]) => ({
    recipient: id, sender: actor._id, title: `${owner.name}'s work is with you`,
    message: `${owner.name} is ${reason === 'EXIT' ? 'leaving' : 'away'}. ${plural(g.clients.size, 'client')} to share out with your team.`, link: '/handover', priority: 'HIGH',
  })));
  return { moved, missed, manager: brief(main), lanes: [...new Set(all.filter((a) => a.rows.length && a.kind.lane !== 'ROLE').map((a) => a.kind.lane))], clients: [...got.values()].reduce((s, g) => s + g.clients.size, 0) };
};

exports.start = async (id, body, user) => {
  const owner = await checkOwner(id, user);
  const reason = body?.reason === 'LENT' ? 'LENT' : body?.reason === 'EXIT' ? 'EXIT' : null;
  if (!reason) throw fail('Say if they are leaving or only away.');
  const to = body.to ? cleanId(body.to, 'Pick a manager from the list.') : null;
  const ids = await scopeOf(user);
  if (to && ids && !ids.includes(to) && to !== String(user._id)) throw fail('Pick a manager in your team.', 403);
  return { ...(await exports.moveToManager(owner, { reason, to }, user)), employee: owner._id };
};

// ── 2. Share out ────────────────────────────────────────────────────────────

/** Rows whose record was moved from another screen, or is gone, leave the list. */
async function dropStale(items) {
  const dead = [];
  const groups = new Map();
  items.forEach((i) => groups.set(i.kind, [...(groups.get(i.kind) || []), i]));
  for (const [name, list] of groups) {
    const now = byKind[name] ? await holdersOf(byKind[name], list) : new Map();
    list.forEach((i) => {
      const has = now.get(keyOf(i));
      if (!has || (i.holder ? !has.includes(String(i.holder)) : has.length)) dead.push(i._id);
    });
  }
  if (dead.length) await HandoverItem.updateMany({ _id: { $in: dead }, state: 'WITH_MANAGER' }, { $set: { state: 'CLOSED' } });
  const gone = new Set(dead.map(String));
  return items.filter((i) => !gone.has(String(i._id)));
}

function byClient(items) {
  const now = new Date();
  const map = new Map();
  for (const i of items) {
    const k = `${i.lane}|${i.client}`;
    const c = map.get(k) || { client: i.client, name: i.clientName, lane: i.lane, items: [], due: null, past: true };
    const past = !!byKind[i.kind]?.past;
    if (!past) c.past = false;
    c.items.push({ id: String(i._id), kind: i.kind, title: byKind[i.kind]?.title || i.kind, record: String(i.record), line: i.line, label: i.label, detail: i.detail, dueAt: i.dueAt, late: !!i.dueAt && new Date(i.dueAt) < now, past });
    if (i.dueAt && !past && (!c.due || new Date(i.dueAt) < new Date(c.due))) c.due = i.dueAt;
    map.set(k, c);
  }
  return [...map.values()].map((c) => ({ ...c, late: !!c.due && new Date(c.due) < now }))
    .sort((a, b) => Number(a.past) - Number(b.past) || (a.due ? new Date(a.due) : 9e15) - (b.due ? new Date(b.due) : 9e15) || a.name.localeCompare(b.name));
}

const inboxFilter = async (user) => { const ids = await scopeOf(user); return { state: 'WITH_MANAGER', ...(ids && { manager: { $in: ids.map(oid) } }) }; };

const SHOW = 300;
exports.inbox = async (user) => {
  const items = await dropStale(await HandoverItem.find(await inboxFilter(user)).sort({ createdAt: 1 }).lean());
  const people = new Map((await User.find({ _id: { $in: [...new Set(items.flatMap((i) => [String(i.owner), String(i.manager)]))] }, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('name role status noticeUntil').lean()).map((u) => [String(u._id), u]));
  const groups = new Map();
  items.forEach((i) => { const k = `${i.owner}|${i.manager}|${i.lane}`; groups.set(k, [...(groups.get(k) || []), i]); });
  return [...groups.values()].map((list) => {
    const clients = byClient(list);
    const [f] = list;
    return {
      owner: { ...brief(people.get(String(f.owner))), status: people.get(String(f.owner))?.status }, manager: brief(people.get(String(f.manager))), lane: f.lane, laneTitle: LANES[f.lane]?.title || f.lane, reason: f.reason, since: f.createdAt,
      total: clients.length, late: clients.filter((c) => c.late).length, past: clients.filter((c) => c.past).length, clients: clients.slice(0, SHOW),
    };
  });
};

/** People who can take work of this lane, with how much they already have. */
exports.receivers = async (user, lane, owner) => {
  const l = LANES[lane];
  if (!l || lane === 'ROLE') throw fail('Pick a kind of work.');
  const ids = l.anyone ? null : await scopeOf(user);
  const people = await User.find({ ...AVAILABLE, ...(l.roles ? { role: { $in: l.roles } } : { role: { $ne: 'VENDOR' } }), $and: [ids ? { _id: { $in: ids } } : {}, owner && mongoose.isValidObjectId(owner) ? { _id: { $ne: owner } } : {}] }).select('name role').sort({ name: 1 }).limit(300).lean();
  const who = people.map((p) => p._id);
  const load = new Map(who.map((id) => [String(id), 0]));
  const add = (rows) => rows.forEach((r) => { const k = String(r._id); if (load.has(k)) load.set(k, load.get(k) + r.n); });
  if (lane === 'SALES') {
    const count = (Model, match, field) => Model.aggregate([{ $match: { isDeleted: { $ne: true }, ...match, [field]: { $in: who } } }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }]);
    const live = { status: { $nin: ['Completed', 'Cancelled', 'Canceled'] } };
    (await Promise.all([
      count(Lead, { currentStatus: { $nin: ['Converted', 'Lost', 'Not Interested'] } }, 'assignedEmployee'),
      count(Prospect, { stage: { $nin: ['Won', 'Lost'] } }, 'assignedTo'),
      count(Order, { ...live, handledBy: null }, 'salesExec'), count(Order, live, 'handledBy'),
    ])).forEach(add);
  } else {
    for (const kind of KINDS.filter((k) => k.lane === lane)) for (const id of who) add([{ _id: id, n: (await workOf(kind, id)).length }]);
  }
  const away = await onLeave(who);
  return people.map((p) => ({ ...brief(p), load: load.get(String(p._id)), leaveUntil: away.get(String(p._id)) || null }))
    .sort((a, b) => Number(!!a.leaveUntil) - Number(!!b.leaveUntil) || a.load - b.load || a.name.localeCompare(b.name));
};

/** `planned`: people a manager chose for someone's leave get the work whichever manager it landed with. */
exports.share = async (body, user, { planned = false } = {}) => {
  const owner = cleanId(body?.owner); const lane = String(body?.lane || '');
  const to = Array.isArray(body?.to) ? [...new Set(body.to.map((t) => cleanId(t)))] : [];
  if (!to.length) throw fail('Pick who gets this work.');
  const can = new Map((await exports.receivers(user, lane, owner)).map((p) => [p.id, p]));
  if (to.some((t) => !can.has(t))) throw fail('Someone you picked cannot take this work: they are leaving, not active, or not in your team.');
  const filter = { ...(planned ? { state: 'WITH_MANAGER', reason: 'LENT' } : await inboxFilter(user)), owner: oid(owner), lane };
  if (!body.all) {
    if (!Array.isArray(body.clients) || !body.clients.length || body.clients.length > 2000 || body.clients.some((c) => typeof c !== 'string')) throw fail('Pick at least one client.');
    filter.client = { $in: body.clients };
  }
  const items = await dropStale(await HandoverItem.find(filter).lean());
  if (!items.length) throw fail('This work was already given out. Refresh the page.', 409);

  // Client by client to whoever has the least, so everything of one client stays with one person.
  const load = new Map(to.map((t) => [t, can.get(t).load]));
  const plan = new Map(to.map((t) => [t, []]));
  for (const c of byClient(items)) {
    const [next] = [...load].sort((a, b) => a[1] - b[1])[0];
    plan.get(next).push(...c.items.map((i) => i.id));
    load.set(next, load.get(next) + (c.past ? 0.1 : 1));
  }
  const byId = new Map(items.map((i) => [String(i._id), i]));
  const first = await personById(owner);
  const people = new Map((await User.find({ _id: { $in: [...to, ...new Set(items.map((i) => str(i.holder)).filter(Boolean))] } }).select('name role').lean()).map((u) => [String(u._id), u]));
  const result = []; let done = 0;
  for (const [id, itemIds] of plan) {
    const mine = itemIds.map((i) => byId.get(i));
    if (!mine.length) { result.push({ ...brief(people.get(id)), clients: 0, items: 0 }); continue; }
    const ok = [];
    for (const kind of KINDS) {
      const list = mine.filter((i) => i.kind === kind.kind);
      if (!list.length) continue;
      if (kind.design) {
        const settings = await require('./designAssign.service').getSettings();
        const out = await require('../api/controllers/design.controller').moveJobs({ jobs: list.map((i) => ({ orderId: String(i.record), itemIndex: i.line })), designerId: id, note: `From ${first?.name || 'a colleague'}`, actor: user, how: 'Manager', allowAway: true, settings });
        const went = new Set(out.moved.map((m) => `${m.orderId}:${m.itemIndex}`));
        ok.push(...list.filter((i) => went.has(keyOf(i))));
        await HandoverItem.updateMany({ _id: { $in: list.filter((i) => !went.has(keyOf(i))).map((i) => i._id) } }, { $set: { state: 'CLOSED' } });
      } else {
        const went = await put(kind, list.map((i) => ({ ...i, expect: str(i.holder), value: id })), people.get(str(list[0].holder)) || first, people.get(id), user);
        ok.push(...list.filter((i) => went.has(keyOf(i))));
      }
    }
    if (ok.length) await HandoverItem.bulkWrite(ok.map((i) => ({ updateOne: { filter: { _id: i._id }, update: { $set: { holder: oid(id), state: 'SHARED' }, $push: { log: { at: new Date(), by: user._id, from: i.holder, to: oid(id) } } } } })));
    const clients = new Set(ok.map((i) => i.client)).size;
    done += ok.length;
    result.push({ ...brief(people.get(id)), clients, items: ok.length });
    if (ok.length && id !== String(user._id) && lane !== 'DESIGN') {
      const late = new Set(ok.filter((i) => i.dueAt && i.dueAt < new Date() && !byKind[i.kind].past).map((i) => i.client)).size;
      await tell([{ recipient: id, sender: user._id, title: `${plural(clients, 'client')} from ${first?.name || 'a colleague'}`, message: `${user.name} gave you this work.${late ? ` Start with ${plural(late, 'client')} already overdue.` : ''}`, link: '/handover', priority: 'HIGH' }]);
    }
  }
  return { employee: oid(owner), people: result, items: done, skipped: items.length - done };
};

/** Work other people handed to me, by client, the most urgent first. */
exports.mine = async (user) => {
  const items = await dropStale(await HandoverItem.find({ holder: user._id, state: 'SHARED', lane: { $ne: 'ROLE' }, updatedAt: { $gte: new Date(Date.now() - 90 * 864e5) } }).sort({ updatedAt: -1 }).limit(3000).populate({ path: 'owner', select: 'name', options: { includeDeleted: true } }).lean());
  const from = new Map(items.map((i) => [`${i.lane}|${i.client}`, i.owner?.name || '']));
  const clients = byClient(items);
  return { total: clients.length, clients: clients.slice(0, SHOW).map((c) => ({ ...c, from: from.get(`${c.lane}|${c.client}`) })) };
};

// ── 3. Give back ────────────────────────────────────────────────────────────

/** The next call the stand-in planned with a client goes back with that client. */
async function bringCallBacks(kind, done, owner) {
  const plan = { PROSPECT: ['FOLLOWUP', 'prospect'], LEAD: ['LEAD_FOLLOWUP', 'leadId'] }[kind.kind];
  if (!plan) return;
  const f = byKind[plan[0]];
  const by = new Map();
  done.filter((i) => i.holder).forEach((i) => by.set(str(i.holder), [...(by.get(str(i.holder)) || []), i.record]));
  const lentOut = await HandoverItem.find({ owner: owner._id, kind: f.kind, reason: 'LENT', state: { $in: ['WITH_MANAGER', 'SHARED'] } }).distinct('record'); // these go back on their own
  for (const [holder, records] of by) await f.model.updateMany({ $and: [f.mine(holder), { [plan[1]]: { $in: records } }, { _id: { $nin: lentOut } }] }, { $set: { [f.path]: owner._id, ...(f.set?.userName && { userName: owner.name }) } });
}

exports.returnWork = async (owner, actor) => {
  const items = await HandoverItem.find({ owner: owner._id, reason: 'LENT', state: { $in: ['WITH_MANAGER', 'SHARED'] } }).lean();
  let back = 0; const from = new Map();
  for (const kind of KINDS) {
    const list = items.filter((i) => i.kind === kind.kind);
    if (!list.length) continue;
    // Still unfinished, and still with the person it was lent to.
    const open = new Set();
    for (const h of new Set(list.map((i) => str(i.holder)).filter(Boolean))) (await workOf(kind, h)).forEach((r) => open.add(`${h}|${keyOf(r)}`));
    const free = kind.design ? await holdersOf(kind, list.filter((i) => !i.holder)) : new Map();
    const ready = list.filter((i) => (i.holder ? open.has(`${i.holder}|${keyOf(i)}`) : free.get(keyOf(i))?.length === 0));
    let ok = new Set();
    if (kind.design && ready.length) {
      const settings = await require('./designAssign.service').getSettings();
      const out = await require('../api/controllers/design.controller').moveJobs({ jobs: ready.map((i) => ({ orderId: String(i.record), itemIndex: i.line })), designerId: String(owner._id), note: 'Back at work', actor, how: 'Manager', allowAway: true, settings });
      ok = new Set(out.moved.map((m) => `${m.orderId}:${m.itemIndex}`));
    } else if (ready.length) {
      const names = new Map((await User.find({ _id: { $in: [...new Set(ready.map((i) => str(i.holder)))] } }).select('name').lean()).map((u) => [String(u._id), u]));
      for (const h of new Set(ready.map((i) => str(i.holder)))) {
        const part = ready.filter((i) => str(i.holder) === h);
        (await put(kind, part.map((i) => ({ ...i, expect: h, value: i.wasEmpty ? null : String(owner._id) })), names.get(h) || { _id: oid(h), name: 'a colleague' }, owner, actor)).forEach((k) => ok.add(k));
      }
    }
    const done = list.filter((i) => ok.has(keyOf(i)));
    await bringCallBacks(kind, done, owner);
    done.forEach((i) => { if (i.holder) from.set(str(i.holder), (from.get(str(i.holder)) || 0) + 1); });
    if (done.length) await HandoverItem.bulkWrite(done.map((i) => ({ updateOne: { filter: { _id: i._id }, update: { $set: { holder: owner._id, state: 'BACK' }, $push: { log: { at: new Date(), by: actor._id, from: i.holder, to: owner._id } } } } })));
    const rest = list.filter((i) => !ok.has(keyOf(i))).map((i) => i._id);
    if (rest.length) await HandoverItem.updateMany({ _id: { $in: rest } }, { $set: { state: 'CLOSED' } });
    back += done.length;
  }
  await tell([...from].filter(([id]) => id !== String(actor._id)).map(([id, n]) => ({ recipient: id, sender: actor._id, title: `${owner.name} is back`, message: `${plural(n, 'piece', 'pieces')} of work you were looking after went back to them. Thank you.`, link: '/handover' })));
  return { back, stayed: items.length - back };
};

exports.giveBack = async (id, user) => {
  const owner = await checkOwner(id, user);
  if (!canTakeWork(owner)) throw fail(`${owner.name} must be active, and not leaving, to get their work back.`);
  const r = await exports.returnWork(owner, user);
  await require('./leaveCover.service').closed(owner._id);
  return { ...r, employee: owner._id };
};

/** What happened to one person's work: how much went to whom. */
exports.record = async (id, user) => {
  const owner = await checkOwner(id, user);
  const items = await HandoverItem.find({ $or: [{ owner: owner._id }, { 'log.from': owner._id }] }).sort({ createdAt: -1 }).limit(5000).lean();
  const names = new Map((await User.find({ _id: { $in: [...new Set(items.flatMap((i) => [str(i.holder), ...i.log.flatMap((l) => [str(l.by), str(l.to)])]).filter(Boolean))] }, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('name').lean()).map((u) => [String(u._id), u.name]));
  const moves = new Map();
  items.forEach((i) => i.log.forEach((l) => {
    const k = `${new Date(l.at).toISOString().slice(0, 16)}|${l.by}|${l.to || ''}`;
    const m = moves.get(k) || { at: l.at, by: names.get(str(l.by)) || '', to: l.to ? names.get(str(l.to)) || '' : 'Waiting for a designer', kinds: {}, items: 0 };
    m.items++; const t = byKind[i.kind]?.title || i.kind; m.kinds[t] = (m.kinds[t] || 0) + 1;
    moves.set(k, m);
  }));
  const count = (s) => items.filter((i) => i.state === s).length;
  return { person: brief(owner), waiting: count('WITH_MANAGER'), shared: count('SHARED'), back: count('BACK'), closed: count('CLOSED'), lent: items.filter((i) => i.reason === 'LENT' && ['WITH_MANAGER', 'SHARED'].includes(i.state) && String(i.owner) === String(owner._id)).length, moves: [...moves.values()].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 100) };
};

exports.waitingFor = async (id) => (await dropStale(await HandoverItem.find({ state: 'WITH_MANAGER', $or: [{ owner: id }, { 'log.from': id }] }).select('kind record line holder').lean())).length;
exports.openCount = async (id) => (await readAll(id)).filter((a) => !a.kind.setup).reduce((s, a) => s + a.rows.length, 0);
Object.assign(exports, { managersFor, checkOwner, scopeOf, mayHandle, inboxFilter });
exports.USERS = USERS;
exports.runsHandover = (user) => USERS.includes(user.role) || isTeamLead(user);
/** People a manager may hand over for, for the pick list. */
exports.team = async (user) => {
  const ids = await scopeOf(user);
  const list = await User.find({ role: { $ne: 'VENDOR' }, $and: [{ _id: { $ne: user._id } }, ids ? { _id: { $in: ids } } : {}] }).select('name role').sort({ name: 1 }).limit(1000).lean();
  return list.map(brief);
};
