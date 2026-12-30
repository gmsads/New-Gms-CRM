/**
 * Someone leaving, from resignation to the last signature.
 * HR and Admin run it; managers share out the work, Accounts settles the money.
 * Every way of switching a login off goes through `changeStatus` here, so work is never left behind.
 */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const ExitProcess = require('../domains/hr/exitProcess.model');
const CompanyAsset = require('../domains/hr/companyAsset.model');
const HRDocument = require('../domains/hr/hrDocument.model');
const HandoverItem = require('../domains/hr/handoverItem.model');
const Notification = require('../domains/hr/notification.model');
const handover = require('./handover.service');
const dues = require('./finalDues.service');
const { WORKING } = require('../utils/available');
const { istKey } = require('./payrollCalc');

const { statusOf } = ExitProcess;
const TYPES = ['RESIGNED', 'TERMINATED', 'RETIRED', 'CONTRACT_ENDED'];
const PRIVILEGED = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const text = (v, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isAdmin = (u) => ['ADMIN', 'MD_CEO'].includes(u.role);
const dayOf = (v, what) => {
  const key = typeof v === 'string' ? v.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(Date.parse(key)) || key < '2000-01-01' || key > '2100-01-01') throw fail(`Pick ${what}.`);
  return key;
};
const noon = (key) => new Date(`${key}T12:00:00+05:30`);
const today = () => istKey(new Date());
const tell = (ids, title, message, link) => Notification.insertMany([...new Set(ids.map(String))].map((recipient) => ({ recipient, type: 'System', title, message, link, priority: 'HIGH' }))).catch((e) => console.error('[Exit] alert:', e.message));
const hrTeam = async () => (await User.find({ role: 'HR', status: 'ACTIVE' }).select('_id').lean()).map((u) => u._id);
const nice = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

async function personFor(id, user) {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) throw fail('Pick a person from the list.');
  const p = await User.findById(id);
  if (!p) throw fail('That person was not found.', 404);
  if (PRIVILEGED.includes(p.role) && !isAdmin(user)) throw fail('Only an Admin or MD/CEO can change Admin, CEO or MD accounts.', 403);
  return p;
}

/** Keep one row per person; an earlier, finished exit goes into its history. */
async function openExit(person, set, user) {
  const old = await ExitProcess.findOne({ employee: person._id }).lean();
  if (!old) return ExitProcess.create({ employee: person._id, startedBy: user._id, startedAt: new Date(), resignationDate: new Date(), ...set });
  const { history = [], _id, __v, employee, ...was } = old;
  const done = ExitProcess.DONE.includes(old.status) || (old.status === 'LEFT' && set.status === 'NOTICE');
  return ExitProcess.findByIdAndUpdate(_id, done
    ? { $set: { resignationDate: new Date(), exitType: 'RESIGNED', startedBy: user._id, startedAt: new Date(), ...set, history: [...history, was] }, $unset: { ...(!set.reason && { reason: 1 }), exitInterviewNotes: 1, closedAt: 1, closedBy: 1, closeNote: 1, remindedOn: 1, ...(set.status === 'NOTICE' && { leftAt: 1 }) } }
    : { $set: set }, { new: true });
}

// ── One place that switches a login on or off ───────────────────────────────

/**
 * status INACTIVE: they left. SUSPENDED: away for now, work is only lent. ACTIVE / PROBATION: working.
 * The login goes off first; moving the work can never hold that up.
 */
exports.changeStatus = async (person, b, user) => {
  const { status } = b;
  if (!['ACTIVE', 'INACTIVE', 'SUSPENDED', 'PROBATION'].includes(status)) throw fail('Invalid status value.');
  if (person.removedAt) throw fail(`${person.name} is deleted. An Admin has to bring them back first.`, 409);
  const off = !WORKING.includes(status);
  if (off && String(person._id) === String(user._id)) throw fail('You cannot switch off your own login.');
  if (off && ['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(person.role) && WORKING.includes(person.status)
    && !await User.exists({ _id: { $ne: person._id }, role: { $in: ['ADMIN', 'MD_CEO', 'CEO', 'MD'] }, status: 'ACTIVE' })) throw fail('This is the only Admin login. Add another one first.');
  // "Suspended" was also offered as a reason for making someone inactive: they are expected back.
  const lent = status === 'SUSPENDED' || (status === 'INACTIVE' && b.inactiveReason === 'SUSPENDED');
  const left = status === 'INACTIVE' && !lent;
  let lastDay = null;
  if (left) {
    if (b.lastDay) { const key = dayOf(b.lastDay, 'the last working day'); if (key > today()) throw fail('The last working day is still ahead. Start their notice in Exit management instead; the login is switched off on the last day.'); lastDay = noon(key); }
    else if (person.noticeUntil) lastDay = person.noticeUntil < new Date() ? person.noticeUntil : noon(today());
  }

  const before = person.status;
  person.status = status;
  if (off) {
    if (['RESIGNED', 'SUSPENDED', 'OTHER'].includes(b.inactiveReason)) person.inactiveReason = b.inactiveReason;
    if (b.suspendFrom) person.suspendFrom = b.suspendFrom;
    if (b.suspendTo) person.suspendTo = b.suspendTo;
    if (b.resignationDate) person.resignationDate = b.resignationDate;
    if (b.inactiveRemark) person.inactiveRemark = b.inactiveRemark;
    if (lastDay) person.exitDate = lastDay;
    if (left) { person.exitReason = text(b.exitReason || b.reason, 300) || person.exitReason; if (TYPES.includes(b.exitType)) person.exitType = b.exitType; }
  } else {
    // Payroll stops paying from the leaving date, so someone who is back must not keep the old one.
    for (const k of ['inactiveReason', 'suspendFrom', 'suspendTo', 'resignationDate', 'inactiveRemark', 'exitDate', 'exitReason', 'exitType', 'noticeUntil']) person[k] = undefined;
  }
  if (left) person.noticeUntil = undefined;
  person.lastModifiedBy = user._id;
  await person.save();

  const out = { before, moved: 0, back: 0, problem: '' };
  try {
    if (left) await openExit(person, { status: 'LEFT', leftAt: new Date(), ...(lastDay && { proposedLastDay: lastDay }), ...(b.exitType && TYPES.includes(b.exitType) && { exitType: b.exitType }), ...(person.exitReason && { reason: person.exitReason }), ...(person.resignationDate && { resignationDate: person.resignationDate }) }, user);
    else if (!off) await ExitProcess.updateOne({ employee: person._id, status: { $nin: ExitProcess.DONE } }, { $set: { status: 'WITHDRAWN' } });
    if (off) {
      const r = await handover.moveToManager(person.toObject(), { reason: left ? 'EXIT' : 'LENT' }, user);
      Object.assign(out, { moved: r.moved, manager: r.manager, problem: r.missed ? `${r.missed} records changed at the same moment and stayed. Open Exit management and hand over again.` : '' });
    } else if (!WORKING.includes(before)) {
      out.back = (await handover.returnWork(person.toObject(), user)).back;
    }
  } catch (e) {
    console.error('[Exit] work not moved:', e.message);
    out.problem = e.statusCode ? e.message : 'Their work could not be moved. Open Exit management and hand it over there.';
  }
  return out;
};

// ── The exit itself ─────────────────────────────────────────────────────────

exports.begin = async (body, user) => {
  const person = await personFor(body?.employee, user);
  if (String(person._id) === String(user._id)) throw fail('Someone else has to start your exit.');
  if (person.role === 'VENDOR') throw fail('Vendors are managed under Vendors.');
  if (!WORKING.includes(person.status) && person.status !== 'SUSPENDED') throw fail(`${person.name} has already left.`, 409);
  if (person.noticeUntil) throw fail(`${person.name} is already serving notice.`, 409);
  const resigned = dayOf(body.resignationDate, 'the date they resigned');
  const lastKey = dayOf(body.lastDay, 'the last working day');
  if (resigned > today()) throw fail('The resignation date cannot be in the future.');
  if (lastKey < resigned) throw fail('The last working day cannot be before the resignation date.');
  const exitType = TYPES.includes(body.exitType) ? body.exitType : 'RESIGNED';
  const reason = text(body.reason, 1000);
  if (!reason) throw fail('Write the reason.');

  if (body.leaveNow === true) {
    if (lastKey > today()) throw fail('To switch the login off now, the last working day must be today or earlier.');
    person.resignationDate = noon(resigned);
    const r = await exports.changeStatus(person, { status: 'INACTIVE', inactiveReason: exitType === 'RESIGNED' ? 'RESIGNED' : 'OTHER', lastDay: lastKey, exitType, exitReason: reason }, user);
    return { employee: person._id, status: 'LEFT', ...r };
  }
  if (lastKey < today()) throw fail('That day has passed. Choose "Switch off the login now" instead.');
  person.set({ noticeUntil: noon(lastKey), resignationDate: noon(resigned), lastModifiedBy: user._id });
  await person.save();
  await openExit(person, { status: 'NOTICE', resignationDate: noon(resigned), proposedLastDay: noon(lastKey), exitType, reason }, user);
  const [boss] = await handover.managersFor(person.toObject());
  tell([...(boss ? [boss._id] : []), ...(await hrTeam())].filter((i) => String(i) !== String(user._id)), `${person.name} is leaving`, `Last working day: ${nice(noon(lastKey))}. New leads are no longer given to them.`, boss ? '/handover' : '/hr/exit');
  return { employee: person._id, status: 'NOTICE' };
};

const load = async (employee) => {
  if (typeof employee !== 'string' || !mongoose.isValidObjectId(employee)) throw fail('Not found.', 404);
  const e = await ExitProcess.findOne({ employee });
  if (!e) throw fail('No exit was started for this person.', 404);
  return e;
};

exports.update = async (employee, body, user) => {
  const e = await load(employee);
  const person = await personFor(employee, user);
  const now = statusOf(e.status);
  if (['CLOSED', 'WITHDRAWN'].includes(now)) throw fail('This exit is finished.', 409);
  if (body?.lastDay !== undefined) {
    const key = dayOf(body.lastDay, 'the last working day');
    if (key < istKey(e.resignationDate)) throw fail('The last working day cannot be before the resignation date.');
    if (now === 'NOTICE') { if (key < today()) throw fail('That day has passed. Pick today or later.'); person.noticeUntil = noon(key); } else {
      if (key > today()) throw fail('They have already left, so the last working day cannot be in the future.');
      person.exitDate = noon(key);
    }
    person.lastModifiedBy = user._id; await person.save();
    e.proposedLastDay = noon(key); e.remindedOn = undefined;
  }
  if (body?.exitInterviewNotes !== undefined) e.exitInterviewNotes = text(body.exitInterviewNotes, 4000);
  if (body?.reason !== undefined) { if (!text(body.reason)) throw fail('Write the reason.'); e.reason = text(body.reason); }
  if (TYPES.includes(body?.exitType)) { e.exitType = body.exitType; }
  e.status = now;
  await e.save();
  return { employee: person._id };
};

/** The last day is over: login off, everything left goes to the manager. */
exports.finish = async (employee, body, user) => {
  const e = await load(employee);
  if (statusOf(e.status) !== 'NOTICE') throw fail('This person is not serving notice.', 409);
  const person = await personFor(employee, user);
  const last = e.proposedLastDay ? istKey(e.proposedLastDay) : today();
  const r = await exports.changeStatus(person, { status: 'INACTIVE', inactiveReason: e.exitType === 'RESIGNED' ? 'RESIGNED' : 'OTHER', lastDay: last > today() ? today() : last, exitType: e.exitType, exitReason: e.reason }, user);
  return { employee: person._id, status: 'LEFT', ...r };
};

/** They stay after all. Work already handed over comes back if HR says so. */
exports.withdraw = async (employee, body, user) => {
  const e = await load(employee);
  if (statusOf(e.status) !== 'NOTICE') throw fail('Only a notice still running can be cancelled. For someone who left, make them active again under Employees.', 409);
  const person = await personFor(employee, user);
  person.set({ noticeUntil: undefined, resignationDate: undefined, lastModifiedBy: user._id });
  await person.save();
  await ExitProcess.updateOne({ _id: e._id }, { $set: { status: 'WITHDRAWN' } });
  let back = 0;
  if (body?.bringWorkBack !== false && WORKING.includes(person.status)) {
    await HandoverItem.updateMany({ owner: person._id, reason: 'EXIT', state: { $in: ['WITH_MANAGER', 'SHARED'] }, createdAt: { $gte: e.startedAt || e.createdAt } }, { $set: { reason: 'LENT' } });
    back = (await handover.returnWork(person.toObject(), user)).back;
  }
  return { employee: person._id, status: 'WITHDRAWN', back };
};

const LETTERS = ['EXPERIENCE_LETTER', 'RELIEVING_LETTER'];
/** What is still open for one person: work, items, money, letters. */
async function checklist(rows) {
  const ids = rows.map((r) => r.employee._id);
  const [assets, letters, money] = await Promise.all([
    CompanyAsset.find({ status: 'GIVEN', holder: { $in: ids } }).select('holder').lean(),
    HRDocument.find({ employee: { $in: ids }, documentType: { $in: LETTERS }, cancelledAt: null, 'contentData.paragraphs.0': { $exists: true } }).select('employee documentType createdAt').lean(),
    dues.duesOf(rows.map((r) => ({ _id: r.employee._id, lastDay: r.proposedLastDay }))),
  ]);
  const out = new Map();
  for (const r of rows) {
    const id = String(r.employee._id);
    const [own, waiting] = await Promise.all([handover.openCount(id), handover.waitingFor(r.employee._id)]);
    const d = money.get(id);
    const has = LETTERS.filter((t) => letters.some((l) => String(l.employee) === id && l.documentType === t && l.createdAt >= r.resignationDate));
    const items = assets.filter((a) => String(a.holder) === id).length;
    out.set(id, {
      work: { open: own, waiting, done: !own && !waiting }, assets: { open: items, done: !items },
      money: { owes: d.owes, unpaid: d.unpaid.length, final: d.final, notGiven: d.notGiven, done: d.clear }, letters: { made: has, done: has.length === LETTERS.length },
    });
  }
  return out;
}

const showExit = (e, check) => ({
  id: String(e._id), person: { id: String(e.employee._id), name: e.employee.name, role: e.employee.role, department: e.employee.department || '', code: e.employee.username || '', photo: e.employee.profileImage || '', active: WORKING.includes(e.employee.status) },
  status: statusOf(e.status), exitType: e.exitType, resignationDate: e.resignationDate, lastDay: e.proposedLastDay || null, reason: e.reason || '', closedAt: e.closedAt || null, closeNote: e.closeNote || '',
  overdue: statusOf(e.status) === 'NOTICE' && !!e.proposedLastDay && istKey(e.proposedLastDay) < today(), lastDayToday: statusOf(e.status) === 'NOTICE' && !!e.proposedLastDay && istKey(e.proposedLastDay) === today(), check: check || null,
});
const PERSON = { path: 'employee', select: 'name role department username status profileImage', options: { includeDeleted: true } };

exports.list = async () => {
  const all = (await ExitProcess.find().populate(PERSON).sort({ updatedAt: -1 }).limit(1000).lean()).filter((e) => e.employee);
  const open = all.filter((e) => !ExitProcess.DONE.includes(e.status));
  const checks = await checklist(open);
  return all.map((e) => showExit(e, checks.get(String(e.employee._id)))).sort((a, b) => Number(!a.check) - Number(!b.check) || (a.check ? new Date(a.lastDay || 8.64e15) - new Date(b.lastDay || 8.64e15) : 0));
};

exports.one = async (employee) => {
  const e = await load(employee);
  await e.populate(PERSON);
  if (!e.employee) throw fail('That person was not found.', 404);
  const row = e.toObject();
  const check = (await checklist([row])).get(String(row.employee._id));
  const d = (await dues.duesOf([{ _id: row.employee._id, lastDay: row.proposedLastDay }])).get(String(row.employee._id));
  return { ...showExit(row, check), exitInterviewNotes: row.exitInterviewNotes || '', dues: d, earlier: (row.history || []).map((h) => ({ status: statusOf(h.status), lastDay: h.proposedLastDay, reason: h.reason || '' })) };
};

/** Close it. Admin may close with money still open, with a reason; work and items must be done. */
exports.close = async (employee, body, user) => {
  const e = await load(employee);
  if (statusOf(e.status) !== 'LEFT') throw fail(statusOf(e.status) === 'NOTICE' ? 'Finish the last working day first.' : 'This exit is already finished.', 409);
  await e.populate(PERSON);
  const c = (await checklist([e.toObject()])).get(String(e.employee._id));
  if (!c.work.done) throw fail('Some of their work is not given to anyone yet.', 409);
  if (!c.assets.done) throw fail(`${c.assets.open} company ${c.assets.open === 1 ? 'item is' : 'items are'} not returned. Take ${c.assets.open === 1 ? 'it' : 'them'} back or mark as lost.`, 409);
  const note = text(body?.note, 500);
  if (!c.money.done && !(isAdmin(user) && note)) throw fail(isAdmin(user) ? 'Money is still open. Write why you are closing it anyway.' : 'Money is still open. Accounts has to settle it, or Admin can close it with a reason.', 409);
  const r = await ExitProcess.updateOne({ _id: e._id, status: e.status }, { $set: { status: 'CLOSED', closedAt: new Date(), closedBy: user._id, ...(note && { closeNote: note }) } });
  if (!r.modifiedCount) throw fail('This exit just changed. Refresh the page.', 409);
  return { employee: e.employee._id, status: 'CLOSED' };
};

/** Once a day: remind HR about people whose last day is today or has passed. */
exports.remind = async () => {
  const key = today();
  const due = await ExitProcess.find({ status: { $nin: [...ExitProcess.DONE, 'LEFT'] }, proposedLastDay: { $lte: new Date(`${key}T23:59:59+05:30`) }, remindedOn: { $ne: key } }).populate('employee', 'name status').limit(100).lean();
  for (const e of due) {
    if (!e.employee || !WORKING.includes(e.employee.status)) continue;
    const mine = await ExitProcess.updateOne({ _id: e._id, remindedOn: { $ne: key } }, { $set: { remindedOn: key } });
    if (mine.modifiedCount) await tell(await hrTeam(), istKey(e.proposedLastDay) === key ? `Last day of ${e.employee.name}` : `${e.employee.name} should have left`, 'Collect company items and finish the exit. That switches the login off.', `/hr/exit/${e.employee._id}`);
  }
  return due.length;
};
exports.start = () => { const run = () => exports.remind().catch((e) => console.error('[Exit]', e.message)); run(); setInterval(run, 3600000).unref(); };
