/**
 * Who does the work while someone is on leave.
 *   1. approved   their manager is told what falls due in those days
 *   2. planned    the manager picks what moves and who takes it
 *   3. moved      on the first day of leave the work is lent out (handover.service does the moving)
 *   4. returned   the day after the leave, what is still open goes back by itself
 * An hourly check does steps 3 and 4. Approving leave never waits for any of this.
 */
const mongoose = require('mongoose');
const Leave = require('../domains/hr/leave.model');
const User = require('../domains/users/user.model');
const HandoverItem = require('../domains/hr/handoverItem.model');
const Notification = require('../domains/hr/notification.model');
const handover = require('./handover.service');
const { dayKey, dayStart, DAY_MS } = require('../domains/targets/targetDates');
const { AVAILABLE, WORKING, canTakeWork } = require('../utils/available');
const { APPROVED, coversDay, onLeave } = require('../utils/onLeave');

const SHORT_LEAVE = 3; // up to this many days only what is due moves, unless the manager says otherwise
const SCOPES = ['DUE', 'ALL', 'NONE'];
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const today = () => dayKey(new Date());
const nice = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const dates = (l) => (dayKey(l.fromDate) === dayKey(l.toDate) ? nice(l.fromDate) : `${nice(l.fromDate)} to ${nice(l.toDate)}`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const daysOf = (l) => Math.round((dayStart(dayKey(l.toDate)) - dayStart(dayKey(l.fromDate))) / DAY_MS) + 1;
const untilOf = (l) => new Date(dayStart(dayKey(l.toDate)).getTime() + DAY_MS - 1);
const suggested = (l) => (daysOf(l) <= SHORT_LEAVE ? 'DUE' : 'ALL');
const tell = (ids, title, message, link) => Notification.insertMany([...new Set(ids.filter(Boolean).map(String))].map((recipient) => ({ recipient, type: 'System', title, message, link, priority: 'HIGH' }))).catch((e) => console.error('[Leave cover] alert:', e.message));
const personOf = (id) => User.findById(id).select('name role status noticeUntil reportingManager homeBranch isDeleted').lean();

// ── Telling the manager ─────────────────────────────────────────────────────

async function askManager(leave, owner) {
  const work = await handover.dueWork(owner._id, untilOf(leave));
  if (!work.open) return false;
  const [boss] = await handover.managersFor(owner);
  if (!boss) return false;
  await tell([boss._id], `${owner.name} is on leave, ${dates(leave)}`, `${work.due ? `${plural(work.due, 'item')} fall due in those days.` : 'Nothing falls due in those days.'} ${work.open} open in all. Choose who looks after them.`, '/handover?tab=leave');
  return true;
}

/** Called after leave is approved or refused. Never throws: the decision itself must stand. */
exports.afterReview = async (leaveId, user) => {
  try {
    const leave = await Leave.findById(leaveId).lean();
    if (!leave) return;
    if (!APPROVED.includes(leave.status)) {
      if (leave.cover?.movedAt && !leave.cover.returnedAt) await finish(leave, user);
      return;
    }
    if (leave.cover?.scope || dayKey(leave.toDate) < today()) return;
    const owner = await personOf(leave.employee);
    if (!owner) return;
    await askManager(leave, owner);
    // Starting today: this was the first-day reminder too.
    if (dayKey(leave.fromDate) <= today()) await Leave.updateOne({ _id: leave._id }, { $set: { 'cover.remindedOn': today() } });
  } catch (e) { console.error('[Leave cover] after review:', e.message); }
};

// ── What the manager sees and chooses ───────────────────────────────────────

exports.list = async (user) => {
  const ids = await handover.scopeOf(user);
  const soon = new Date(Date.now() + 60 * DAY_MS);
  const leaves = await Leave.find({
    status: { $in: APPROVED }, ...(ids && { employee: { $in: ids } }),
    $or: [{ toDate: { $gte: dayStart(today()) }, fromDate: { $lte: soon } }, { 'cover.movedAt': { $ne: null }, 'cover.returnedAt': null }],
  }).sort({ fromDate: 1 }).limit(60).lean();
  const [people, named] = await Promise.all([
    User.find({ _id: { $in: leaves.map((l) => l.employee) } }).select('name role status noticeUntil').lean(),
    User.find({ _id: { $in: leaves.flatMap((l) => l.cover?.people || []) } }).select('name').lean(),
  ]);
  const by = new Map(people.map((p) => [String(p._id), p]));
  const names = new Map(named.map((p) => [String(p._id), p.name]));
  const inbox = await handover.inboxFilter(user);
  const out = [];
  for (const l of leaves) {
    const p = by.get(String(l.employee));
    if (!p || String(p._id) === String(user._id) || !handover.mayHandle(p, user)) continue;
    const c = l.cover || {};
    const now = dayKey(l.fromDate) <= today();
    const state = c.movedAt ? 'MOVED' : c.scope === 'NONE' ? 'KEPT' : c.scope ? 'PLANNED' : 'OPEN';
    const work = c.movedAt ? null : await handover.dueWork(p._id, untilOf(l));
    out.push({
      id: String(l._id), person: { id: String(p._id), name: p.name, role: p.role }, from: dayKey(l.fromDate), to: dayKey(l.toDate), days: daysOf(l), now, state,
      suggested: suggested(l), scope: c.scope || null, people: (c.people || []).map((i) => ({ id: String(i), name: names.get(String(i)) || '' })), moved: c.moved || 0, problem: c.problem || '', work,
      // To share out by this person, and with another manager (design work goes to the design manager).
      waiting: c.movedAt ? await HandoverItem.countDocuments({ $and: [inbox, { owner: p._id, reason: 'LENT', state: 'WITH_MANAGER' }] }) : 0,
      elsewhere: c.movedAt ? await HandoverItem.countDocuments({ owner: p._id, reason: 'LENT', state: 'WITH_MANAGER' }) : 0,
    });
  }
  // Nothing decided yet comes first, the soonest leave on top.
  return out.sort((a, b) => Number(a.state !== 'OPEN') - Number(b.state !== 'OPEN') || a.from.localeCompare(b.from));
};

/** Save the plan. If the leave has begun the work moves now, otherwise on its first day. */
exports.plan = async (id, body, user) => {
  if (!mongoose.isValidObjectId(id)) throw fail('Not found.', 404);
  const leave = await Leave.findById(id).lean();
  if (!leave) throw fail('This leave was not found.', 404);
  const owner = await handover.checkOwner(leave.employee, user);
  if (!APPROVED.includes(leave.status)) throw fail('This leave is not approved.', 409);
  if (dayKey(leave.toDate) < today()) throw fail('This leave is over.', 409);
  if (leave.cover?.movedAt) throw fail('This work has already moved. Share it out under "To share out", or give it back.', 409);
  const scope = SCOPES.includes(body?.scope) ? body.scope : null;
  if (!scope) throw fail('Choose what moves.');
  const people = scope === 'NONE' || !Array.isArray(body.people) ? [] : [...new Set(body.people)];
  if (people.some((p) => typeof p !== 'string' || !mongoose.isValidObjectId(p)) || people.length > 50) throw fail('Pick people from the list.');
  if (people.length) {
    const lanes = (await handover.dueWork(owner._id, untilOf(leave))).lanes.map((l) => l.lane);
    const can = new Set();
    for (const lane of lanes) (await handover.receivers(user, lane, String(owner._id))).forEach((p) => can.add(p.id));
    if (people.some((p) => !can.has(p))) throw fail('Someone you picked cannot take this work: they are leaving, not active, or not in your team.');
  }
  const r = await Leave.updateOne({ _id: leave._id, 'cover.movedAt': null }, { $set: { 'cover.scope': scope, 'cover.people': people, 'cover.by': user._id, 'cover.at': new Date(), 'cover.problem': '' } });
  if (!r.matchedCount) throw fail('This leave just changed. Refresh the page.', 409);
  const begun = dayKey(leave.fromDate) <= today();
  if (scope === 'NONE' || !begun) return { employee: owner._id, state: scope === 'NONE' ? 'KEPT' : 'PLANNED', moved: 0 };
  const done = await move(leave._id, user);
  if (!done) throw fail('This work is being moved right now. Refresh the page.', 409);
  return { employee: owner._id, state: 'MOVED', ...done };
};

// ── Moving out and back ─────────────────────────────────────────────────────

/** One worker at a time per leave; a claim left by a stopped server runs out after half an hour. */
const claim = (id, extra) => Leave.findOneAndUpdate({ _id: id, ...extra, $or: [{ 'cover.busyAt': null }, { 'cover.busyAt': { $lt: new Date(Date.now() - 30 * 60000) } }] }, { $set: { 'cover.busyAt': new Date() } }, { returnDocument: 'after' }).lean();
const release = (id, set = {}) => Leave.updateOne({ _id: id }, { $set: { ...set, 'cover.busyAt': null } });

async function move(id, user) {
  const leave = await claim(id, { status: { $in: APPROVED }, 'cover.scope': { $in: ['DUE', 'ALL'] }, 'cover.movedAt': null });
  if (!leave) return null;
  try {
    const owner = await personOf(leave.employee);
    const r = await handover.moveToManager(owner, { reason: 'LENT', leave: { scope: leave.cover.scope, until: untilOf(leave) } }, user);
    // Whatever cannot be given to the people picked stays with the manager, in the list to share out.
    let shared = 0; let problem = '';
    if (r.moved && leave.cover.people?.length) {
      for (const lane of r.lanes) {
        try {
          const can = new Set((await handover.receivers(user, lane, String(owner._id))).map((p) => p.id));
          const to = leave.cover.people.map(String).filter((p) => can.has(p));
          if (to.length) shared += (await handover.share({ owner: String(owner._id), lane, to, all: true }, user, { planned: true })).items;
        } catch (e) { if (e.statusCode !== 409) console.error('[Leave cover] sharing:', e.message); }
      }
      if (shared < r.moved) problem = `${plural(r.moved - shared, 'item')} could not go to the people picked and ${r.moved - shared === 1 ? 'is' : 'are'} waiting to be shared out.`;
    }
    await release(id, { 'cover.movedAt': new Date(), 'cover.moved': r.moved, 'cover.problem': problem });
    return { moved: r.moved, shared, manager: r.manager, problem };
  } catch (e) { await release(id); throw e; }
}

async function finish(row, user) {
  const leave = await claim(row._id, { 'cover.movedAt': { $ne: null }, 'cover.returnedAt': null });
  if (!leave) return null;
  try {
    const owner = await personOf(leave.employee);
    const { back } = await handover.returnWork(owner, user);
    await release(leave._id, { 'cover.returnedAt': new Date() });
    if (back) await tell([owner._id], 'Your work is back with you', `${plural(back, 'item')} looked after while you were away ${back === 1 ? 'is' : 'are'} yours again. Start with what is overdue.`, '/dashboard');
    return { back };
  } catch (e) { await release(leave._id); throw e; }
}

/** Someone came back early and the manager gave the work back by hand. */
exports.closed = (employee) => Leave.updateMany({ employee, 'cover.movedAt': { $ne: null }, 'cover.returnedAt': null }, { $set: { 'cover.returnedAt': new Date() } });

const actorFor = async (leave) => (await User.findOne({ _id: leave.cover?.by, ...AVAILABLE }).lean()) || User.findOne({ role: { $in: ['ADMIN', 'MD_CEO', 'CEO'] }, ...AVAILABLE }).sort({ createdAt: 1 }).lean();

exports.run = async () => {
  const key = today();
  const out = { moved: 0, returned: 0, reminded: 0 };
  const safely = async (fn) => { try { return await fn(); } catch (e) { console.error('[Leave cover]', e.message); return null; } };

  // Back at work: the leave is over and no other approved leave covers today.
  const over = await Leave.find({ 'cover.movedAt': { $ne: null }, 'cover.returnedAt': null, $or: [{ toDate: { $lt: dayStart(key) } }, { status: { $nin: APPROVED } }] }).limit(200).lean();
  for (const l of over) await safely(async () => {
    const owner = await personOf(l.employee);
    if (!owner || !WORKING.includes(owner.status)) {
      if (owner?.status === 'SUSPENDED') return; // still away
      // They left for good while on leave: the work stays where it is.
      await HandoverItem.updateMany({ owner: l.employee, reason: 'LENT', state: { $in: ['WITH_MANAGER', 'SHARED'] } }, { $set: { reason: 'EXIT' } });
      await release(l._id, { 'cover.returnedAt': new Date() });
      return;
    }
    if (!canTakeWork(owner) || await Leave.exists({ employee: l.employee, ...coversDay(key) })) return;
    if (await finish(l, await actorFor(l))) out.returned++;
  });

  const begun = await Leave.find({ ...coversDay(key), 'cover.movedAt': null }).limit(200).lean();
  for (const l of begun) await safely(async () => {
    const owner = await personOf(l.employee);
    if (!owner || !WORKING.includes(owner.status)) return;
    if (['DUE', 'ALL'].includes(l.cover?.scope)) { if (await move(l._id, await actorFor(l))) out.moved++; return; }
    if (l.cover?.scope || l.cover?.remindedOn) return;
    const mine = await Leave.updateOne({ _id: l._id, 'cover.remindedOn': null }, { $set: { 'cover.remindedOn': key } });
    if (mine.modifiedCount && await askManager(l, owner)) out.reminded++;
  });
  return out;
};
exports.start = () => { const go = () => exports.run().catch((e) => console.error('[Leave cover]', e.message)); go(); setInterval(go, 3600000).unref(); };
exports.onLeave = onLeave;
