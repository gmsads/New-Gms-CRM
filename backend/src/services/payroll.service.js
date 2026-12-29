// Payroll: from attendance, approved leave, holidays and each person's salary to a payslip.
//   DRAFT     figures are worked out live; HR settles days that were not marked
//   SENT      figures are frozen, waiting for Admin / MD
//   APPROVED  payslips exist and staff can see their own; Accounts pays
//   PAID      everyone with something to pay has been paid
// Every move changes the status only if nobody else moved it first, so a double click does nothing twice.
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const Attendance = require('../domains/hr/attendance.model');
const Leave = require('../domains/hr/leave.model');
const Branch = require('../domains/hr/branch.model');
const Compensation = require('../domains/hr/compensation.model');
const Payslip = require('../domains/hr/payslip.model');
const Notification = require('../domains/hr/notification.model');
const PayrollSettings = require('../domains/hr/payrollSettings.model');
const SalaryRecord = require('../domains/hr/salaryRecord.model');
const SalaryAdvance = require('../domains/hr/salaryAdvance.model');
const { PayrollRun, PayrollChange } = require('../domains/hr/payrollRun.model');
const { canTakeWork } = require('../utils/available');
const cashBook = require('./cashBook.service');
const { DEFAULT_DAY } = require('./lateness');
const { decideDays, workOutPay, monthDays, monthLabel, istKey, MONTH, DAY, FIX_AS } = require('./payrollCalc');

const DIRECTORS = ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'COO']; // never check in, so attendance never cuts their pay
const NOT_STAFF = ['VENDOR', 'AGENT'];
const LEAVE_OK = ['HR_APPROVED', 'ADMIN_APPROVED'];
const DAY_MS = 864e5;
const TYPE_LABEL = { INCENTIVE: 'Incentive', COMMISSION: 'Commission', BONUS: 'Bonus', DEDUCTION: 'Deduction', REIMBURSEMENT: 'Expense paid back' };

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const isAdmin = (u) => ['ADMIN', 'MD_CEO'].includes(u.role);
const same = (a, b) => String(a) === String(b);
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const thisMonth = () => istKey(new Date()).slice(0, 7);
const checkId = (id) => { if (!mongoose.isValidObjectId(id) || typeof id === 'object') throw fail('Pick a person from the list.'); return String(id); };
const checkMonth = (m) => {
  if (typeof m !== 'string' || !MONTH.test(m) || m < '2020-01') throw fail('Pick a valid month.');
  return m;
};
const rupees = (v, what, { min = 1, max = 1e7 } = {}) => {
  const n = Number(v);
  if (typeof v === 'object' || v === '' || !Number.isFinite(n) || n < min || n > max) throw fail(`Enter ${what} between ${min} and ${max.toLocaleString('en-IN')}.`);
  return Math.round(n);
};
const person = (u) => (u ? { id: String(u._id), name: u.name, role: u.role, department: u.department || '', code: u.username || '' } : null);
const tell = (ids, title, message, link) => Notification.insertMany(ids.map((recipient) => ({ recipient, type: 'System', title, message, link })))
  .catch((e) => console.error('[PAYROLL] notification failed:', e.message));
const idsOf = async (roles) => (await User.find({ role: { $in: roles }, status: 'ACTIVE' }).select('_id').lean()).map((u) => u._id);

// ── Settings ────────────────────────────────────────────────────────────────
const getSettings = async () => {
  const doc = await PayrollSettings.findOne({ key: 'main' }).lean() || new PayrollSettings().toObject();
  delete doc._id; delete doc.__v; delete doc.key;
  return doc;
};
exports.getSettings = getSettings;

const cleanHolidays = (list) => {
  if (!Array.isArray(list) || list.length > 400) throw fail('Send the holiday list.');
  const seen = new Map();
  list.forEach((h) => {
    const name = text(h?.name, 80);
    if (!DAY.test(h?.date || '') || Number.isNaN(Date.parse(h.date)) || !name) throw fail('Every holiday needs a date and a name.');
    seen.set(h.date, { date: h.date, name });
  });
  return [...seen.values()].sort((a, b) => a.date.localeCompare(b.date));
};

exports.saveHolidays = async (list, user) => {
  await PayrollSettings.findOneAndUpdate({ key: 'main' }, { $set: { holidays: cleanHolidays(list), updatedBy: user._id } }, { upsert: true });
  return getSettings();
};

exports.saveSettings = async (body, user) => {
  const num = (v, what, max) => {
    const n = Number(v || 0);
    if (!Number.isFinite(n) || n < 0 || n > max) throw fail(`Check the ${what}.`);
    return n;
  };
  const b = body || {};
  const offs = [...new Set((Array.isArray(b.weeklyOffs) ? b.weeklyOffs : [0]).map(Number))];
  if (offs.some((d) => !(d >= 0 && d <= 6)) || offs.length > 6) throw fail('Pick the weekly off days.');
  const set = {
    weeklyOffs: offs,
    dayBasis: b.dayBasis === 'WORKING' ? 'WORKING' : 'CALENDAR',
    lateFine: num(b.lateFine, 'late fine', 1e5), lateFree: Math.round(num(b.lateFree, 'late days allowed', 31)),
    overtime: { mode: ['FIXED', 'TIMES'].includes(b.overtime?.mode) ? b.overtime.mode : 'OFF', rate: num(b.overtime?.rate, 'overtime rate', 1e5), hoursPerDay: num(b.overtime?.hoursPerDay || 8, 'hours in a day', 24) || 8 },
    pf: { on: b.pf?.on === true, employeePct: num(b.pf?.employeePct, 'PF rates', 100), employerPct: num(b.pf?.employerPct, 'PF rates', 100), wagePct: num(b.pf?.wagePct ?? 100, 'part of the salary PF is counted on', 100), wageLimit: num(b.pf?.wageLimit, 'PF limit', 1e7) },
    esi: { on: b.esi?.on === true, employeePct: num(b.esi?.employeePct, 'ESI rates', 100), employerPct: num(b.esi?.employerPct, 'ESI rates', 100), salaryLimit: num(b.esi?.salaryLimit, 'ESI limit', 1e7) },
    pt: { on: b.pt?.on === true, slabs: (Array.isArray(b.pt?.slabs) ? b.pt.slabs : []).slice(0, 20).map((s) => ({ above: num(s?.above, 'professional tax steps', 1e7), amount: num(s?.amount, 'professional tax steps', 1e5) })) },
    skip: {},
    updatedBy: user._id,
  };
  if (set.overtime.mode !== 'OFF' && !set.overtime.rate) throw fail('Enter the overtime rate, or turn overtime off.');
  if (set.pf.on && !(set.pf.employeePct && set.pf.wagePct)) throw fail('Enter the PF rates your accountant gave you, or turn PF off.');
  if (set.esi.on && !set.esi.employeePct) throw fail('Enter the ESI rates your accountant gave you, or turn ESI off.');
  if (set.pt.on && !set.pt.slabs.some((s) => s.amount > 0)) throw fail('Add the professional tax steps, or turn professional tax off.');
  for (const k of ['pf', 'esi', 'pt']) set.skip[k] = (Array.isArray(b.skip?.[k]) ? b.skip[k] : []).slice(0, 2000).map(checkId);
  if (b.holidays !== undefined) set.holidays = cleanHolidays(b.holidays);
  await PayrollSettings.findOneAndUpdate({ key: 'main' }, { $set: set }, { upsert: true, runValidators: true });
  return getSettings();
};

// ── Salaries ────────────────────────────────────────────────────────────────
/** Salary each person has in a month: the latest approved one that starts in or before it. */
async function salariesFor(month, ids) {
  const list = await SalaryRecord.find({ employee: { $in: ids }, status: 'APPROVED', fromMonth: { $lte: month } }).sort({ fromMonth: 1, decidedAt: 1 }).lean();
  return new Map(list.map((s) => [String(s.employee), s.amount]));
}

// A month that was already sent or approved keeps its figures, so a salary can't start inside one.
async function refuseClosedMonth(employee, fromMonth) {
  const closed = await PayrollRun.findOne({ month: { $gte: fromMonth }, status: { $ne: 'DRAFT' }, rows: { $elemMatch: { 'employee.id': String(employee), out: { $ne: true } } } }).sort({ month: -1 }).select('month').lean();
  if (closed) throw fail(`${monthLabel(closed.month)} salaries are already sent or approved for this person. Start the new salary from a later month.`, 409);
}

exports.listSalaries = async () => {
  const [users, records] = await Promise.all([
    User.find({ role: { $nin: NOT_STAFF }, status: { $in: ['ACTIVE', 'PROBATION', 'SUSPENDED'] } }).select('name role department username dateOfJoining').sort({ name: 1 }).lean(),
    SalaryRecord.find().populate('proposedBy decidedBy', 'name').sort({ fromMonth: -1, createdAt: -1 }).lean(),
  ]);
  const now = await salariesFor(thisMonth(), users.map((u) => u._id));
  const by = new Map();
  records.forEach((r) => { const k = String(r.employee); by.set(k, [...(by.get(k) || []), { id: String(r._id), amount: r.amount, fromMonth: r.fromMonth, reason: r.reason || '', status: r.status, by: r.proposedBy?.name || '', decidedBy: r.decidedBy?.name || '', note: r.note || '' }]); });
  return users.map((u) => {
    const history = by.get(String(u._id)) || [];
    return { ...person(u), joined: u.dateOfJoining ? istKey(u.dateOfJoining) : null, director: DIRECTORS.includes(u.role), salary: now.get(String(u._id)) || null, waiting: history.find((h) => h.status === 'PENDING') || null, history };
  });
};

exports.proposeSalary = async (body, user) => {
  const employee = checkId(body?.employee);
  const amount = rupees(body.amount, 'a monthly salary');
  const fromMonth = checkMonth(body.fromMonth);
  const emp = await User.findOne({ _id: employee, role: { $nin: NOT_STAFF } }).select('name role').lean();
  if (!emp) throw fail('That person was not found.', 404);
  if (!isAdmin(user) && same(employee, user._id)) throw fail('You cannot set your own salary. Ask Admin.', 403);
  if (!isAdmin(user) && DIRECTORS.includes(emp.role)) throw fail('Only Admin can set a director\'s salary.', 403);
  await refuseClosedMonth(employee, fromMonth);
  if (await SalaryRecord.exists({ employee, status: 'PENDING' })) throw fail('A salary change for this person is already waiting for Admin.', 409);
  const ok = isAdmin(user);
  const rec = await SalaryRecord.create({ employee, amount, fromMonth, reason: text(body.reason), proposedBy: user._id, status: ok ? 'APPROVED' : 'PENDING', ...(ok && { decidedBy: user._id, decidedAt: new Date() }) });
  if (!ok) tell(await idsOf(['ADMIN', 'MD_CEO', 'CEO', 'MD']), 'Salary to approve', `${user.name} set a salary for ${emp.name}. Please check and approve it.`, '/payroll?tab=salaries');
  return { id: String(rec._id), status: rec.status, employee };
};

exports.decideSalary = async (id, body, user) => {
  const rec = await SalaryRecord.findById(id).lean();
  if (!rec) throw fail('That salary was not found.', 404);
  const ok = body?.action === 'approve';
  if (!ok && body?.action !== 'reject') throw fail('Pick approve or reject.');
  if (!ok && !text(body.note)) throw fail('Write why you are rejecting it.');
  if (ok) await refuseClosedMonth(rec.employee, rec.fromMonth);
  const done = await SalaryRecord.findOneAndUpdate({ _id: id, status: 'PENDING' }, { $set: { status: ok ? 'APPROVED' : 'REJECTED', decidedBy: user._id, decidedAt: new Date(), note: text(body.note) } }, { new: true });
  if (!done) throw fail('This was already decided.', 409);
  if (done.proposedBy) tell([done.proposedBy], ok ? 'Salary approved' : 'Salary not approved', ok ? 'A salary you set was approved.' : `A salary you set was not approved: ${done.note}`, '/payroll?tab=salaries');
  return { id: String(done._id), status: done.status, employee: String(done.employee) };
};

// ── Advances ────────────────────────────────────────────────────────────────
const balanceOf = (a) => a.amount - (a.recovered || []).reduce((s, r) => s + r.amount, 0);
const showAdvance = (a) => ({
  id: String(a._id), employee: a.employee?.name ? person(a.employee) : { id: String(a.employee) }, amount: a.amount, monthly: a.monthly, startMonth: a.startMonth,
  reason: a.reason || '', status: a.status, note: a.note || '', by: a.requestedBy?.name || '', givenAt: a.givenAt || null, balance: a.status === 'GIVEN' ? balanceOf(a) : null, recovered: a.recovered || [],
});

exports.listAdvances = async (user) => {
  // Accounts only needs the ones it has to give or has given.
  const q = user.role === 'ACCOUNTS' ? { status: { $in: ['APPROVED', 'GIVEN'] } } : {};
  return (await SalaryAdvance.find(q).populate('employee', 'name role department username').populate('requestedBy', 'name').sort({ createdAt: -1 }).limit(500).lean()).map(showAdvance);
};

exports.askAdvance = async (body, user) => {
  const employee = checkId(body?.employee);
  const amount = rupees(body.amount, 'an amount');
  const monthly = rupees(body.monthly || body.amount, 'what to take back each month');
  if (monthly > amount) throw fail('What you take back each month cannot be more than the advance.');
  const startMonth = checkMonth(body.startMonth || thisMonth());
  const emp = await User.findOne({ _id: employee, role: { $nin: NOT_STAFF }, status: { $in: ['ACTIVE', 'PROBATION'] } }).select('name noticeUntil').lean();
  if (!emp) throw fail('That person was not found.', 404);
  if (emp.noticeUntil) throw fail(`${emp.name} is leaving, so a new advance cannot be given.`);
  const ok = isAdmin(user);
  const a = await SalaryAdvance.create({ employee, amount, monthly, startMonth, reason: text(body.reason), requestedBy: user._id, status: ok ? 'APPROVED' : 'PENDING', ...(ok && { decidedBy: user._id, decidedAt: new Date() }) });
  if (ok) tell(await idsOf(['ACCOUNTS']), 'Staff advance to give', `An advance for ${emp.name} is approved. Give it and record it.`, '/payroll?tab=advances');
  else tell(await idsOf(['ADMIN', 'MD_CEO', 'CEO', 'MD']), 'Staff advance to approve', `${user.name} asked for an advance for ${emp.name}.`, '/payroll?tab=advances');
  return { id: String(a._id), status: a.status, employee };
};

exports.decideAdvance = async (id, body, user) => {
  const ok = body?.action === 'approve';
  if (!ok && body?.action !== 'reject') throw fail('Pick approve or reject.');
  if (!ok && !text(body.note)) throw fail('Write why you are rejecting it.');
  // An approved advance that was not given yet can still be rejected.
  const a = await SalaryAdvance.findOneAndUpdate({ _id: id, status: ok ? 'PENDING' : { $in: ['PENDING', 'APPROVED'] } }, { $set: { status: ok ? 'APPROVED' : 'REJECTED', decidedBy: user._id, decidedAt: new Date(), note: text(body.note) } }, { new: true }).populate('employee', 'name');
  if (!a) throw fail('This was already decided.', 409);
  if (ok) tell(await idsOf(['ACCOUNTS']), 'Staff advance to give', `An advance for ${a.employee?.name || 'a staff member'} is approved. Give it and record it.`, '/payroll?tab=advances');
  return { id: String(a._id), status: a.status, employee: String(a.employee?._id || '') };
};

exports.giveAdvance = async (id, body, user) => {
  const asked = await SalaryAdvance.findById(id).select('employee').populate('employee', 'name status noticeUntil').lean();
  if (asked && !canTakeWork(asked.employee)) throw fail(`${asked.employee?.name || 'This person'} is leaving or has left. Reject this advance instead of giving it.`, 409);
  const a = await SalaryAdvance.findOneAndUpdate({ _id: id, status: 'APPROVED' }, { $set: { status: 'GIVEN', givenBy: user._id, givenAt: new Date() } }, { new: true });
  if (!a) throw fail('This advance is not waiting to be given.', 409);
  try {
    const entry = await cashBook.addEntry({ kind: 'Expense', category: 'Staff advance', amount: a.amount, account: body?.account, method: body?.method, date: body?.date, party: 'Staff', note: 'Staff advance (details in Payroll)' }, user, 'ADVANCE');
    a.cashEntry = entry._id; await a.save();
  } catch (e) {
    await SalaryAdvance.updateOne({ _id: id }, { $set: { status: 'APPROVED' }, $unset: { givenBy: 1, givenAt: 1 } });
    throw e.statusCode ? e : fail('Could not write it in the cash book. Check the account and date.');
  }
  return { id: String(a._id), status: a.status, employee: String(a.employee) };
};

exports.undoAdvance = async (id, user) => {
  if (await PayrollRun.exists({ status: 'SENT' })) throw fail('A salary month is waiting for approval and may use this advance. Finish that first.', 409);
  const a = await SalaryAdvance.findOneAndUpdate({ _id: id, status: 'GIVEN', recovered: { $size: 0 } }, { $set: { status: 'APPROVED' }, $unset: { givenBy: 1, givenAt: 1, cashEntry: 1 } });
  if (!a) throw fail('Only an advance that was given and not yet taken back from a salary can be undone.', 409);
  if (a.cashEntry) await cashBook.removeEntry(a.cashEntry, user, true);
  return { id: String(a._id), status: 'APPROVED', employee: String(a.employee) };
};

// ── Working out a month ─────────────────────────────────────────────────────
async function workOut(month) {
  const keys = monthDays(month);
  const [first, last] = [keys[0], keys[keys.length - 1]];
  const from = new Date(Date.parse(`${first}T00:00:00Z`) - DAY_MS);
  const to = new Date(Date.parse(`${last}T00:00:00Z`) + 2 * DAY_MS);
  const todayKey = istKey(new Date());
  const settings = await getSettings();

  const worked = await Attendance.distinct('employee', { date: { $gte: from, $lt: to }, status: { $in: ['PRESENT', 'HALF_DAY', 'WORK_FROM_HOME'] } });
  const users = await User.find({
    role: { $nin: NOT_STAFF }, isDeleted: { $in: [true, false, null] },
    $or: [
      { status: { $in: ['ACTIVE', 'PROBATION', 'SUSPENDED'] } },
      { exitDate: { $gte: from } }, { status: 'INACTIVE', resignationDate: { $gte: from } }, { status: 'INACTIVE', _id: { $in: worked } },
    ],
  }).select('name role department username status dateOfJoining exitDate noticeUntil resignationDate homeBranch').sort({ name: 1 }).lean();
  const ids = users.map((u) => u._id);

  const [att, leaves, branches, salaries, comps, advances, changes, lastDays] = await Promise.all([
    Attendance.find({ employee: { $in: ids }, date: { $gte: from, $lt: to } }).select('employee date status loginTime onTime lateMinutes checkIn').lean(),
    Leave.find({ employee: { $in: ids }, status: { $in: LEAVE_OK }, fromDate: { $lt: to }, toDate: { $gte: from } }).select('employee leaveType fromDate toDate').lean(),
    Branch.find({}).select('startTime graceMinutes').lean(),
    salariesFor(month, ids),
    Compensation.find({ employee: { $in: ids }, status: 'HR_APPROVED', payrollMonth: { $in: [null, month] }, date: { $lt: new Date(`${last}T23:59:59.999+05:30`) } }).sort({ date: 1 }).lean(),
    SalaryAdvance.find({ employee: { $in: ids }, status: 'GIVEN' }).sort({ givenAt: 1 }).lean(),
    PayrollChange.find({ month }).lean(),
    PayrollChange.find({ employee: { $in: ids }, lastDay: { $gt: '' } }).sort({ month: 1 }).select('employee lastDay').lean(),
  ]);

  const group = (list) => { const m = new Map(); list.forEach((x) => { const k = String(x.employee); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };
  const [attBy, leaveBy, compBy, advBy] = [group(att), group(leaves), group(comps), group(advances)];
  const changeBy = new Map(changes.map((c) => [String(c.employee), c]));
  // For someone who has left, the last day HR entered counts in every month, not only the one it was entered in.
  const lastDayBy = new Map(lastDays.map((c) => [String(c.employee), c.lastDay]));
  const branchDay = new Map(branches.map((b) => [String(b._id), { startTime: b.startTime || DEFAULT_DAY.startTime, graceMinutes: b.graceMinutes ?? DEFAULT_DAY.graceMinutes }]));
  const skipped = (k, id) => (settings.skip?.[k] || []).some((x) => same(x, id));

  const rows = [];
  for (const u of users) {
    const id = String(u._id);
    const salary = salaries.get(id) || 0;
    const director = DIRECTORS.includes(u.role);
    if (director && !salary) continue; // owners are only in payroll if a salary was set for them
    const change = changeBy.get(id) || {};
    const joinKey = u.dateOfJoining ? istKey(u.dateOfJoining) : null;
    if (joinKey && joinKey > last) continue;
    const leaving = u.exitDate || (u.status === 'INACTIVE' ? u.resignationDate : null);
    const lastKey = change.lastDay || (u.status === 'INACTIVE' ? lastDayBy.get(id) || (leaving ? istKey(leaving) : null) : null);
    if (lastKey && lastKey < first) continue;

    const records = new Map();
    (attBy.get(id) || []).forEach((r) => { const k = istKey(r.date); const cur = records.get(k); if (!cur || (!cur.checkIn?.at && r.checkIn?.at)) records.set(k, r); });
    const leaveDays = new Map();
    (leaveBy.get(id) || []).forEach((l) => { const [a, b] = [istKey(l.fromDate), istKey(l.toDate)]; keys.forEach((k) => { if (k >= a && k <= b) leaveDays.set(k, l.leaveType); }); });
    const fixes = new Map((change.days || []).map((d) => [d.date, d]));

    const decided = decideDays({ month, settings, joinKey, lastKey, todayKey, branchDay: branchDay.get(String(u.homeBranch)) || DEFAULT_DAY, records, leaves: leaveDays, fixes, noAttendance: director });
    const mine = compBy.get(id) || [];
    // The last salary takes back everything left of an advance: there is no later salary to take it from.
    const goes = lastKey || (u.noticeUntil ? istKey(u.noticeUntil) : null);
    const final = !!goes && goes <= last;
    const pay = workOutPay({
      salary, decided, settings,
      extras: mine.filter((c) => c.amount > 0).map((c) => ({ id: String(c._id), type: c.type, amount: c.amount, label: [`${TYPE_LABEL[c.type] || c.type}${c.date && istKey(c.date) < first ? ` of ${monthLabel(istKey(c.date).slice(0, 7))}` : ''}`, c.reason || c.subType].filter(Boolean).join(': ') })),
      advances: (advBy.get(id) || []).filter((a) => final || a.startMonth <= month).map((a) => ({ id: String(a._id), balance: balanceOf(a), monthly: final ? balanceOf(a) : a.monthly })),
      overtimeHours: change.overtimeHours || 0, tds: change.tds || 0,
      skip: { pf: skipped('pf', id), esi: skipped('esi', id), pt: skipped('pt', id) },
    });

    // Problems stop the month from being sent. Notes are only shown.
    const problems = []; const notes = [];
    if (!salary) problems.push({ code: 'SALARY', text: 'No salary set' });
    if (decided.count.NOT_MARKED) problems.push({ code: 'DAYS', text: `${decided.count.NOT_MARKED} ${decided.count.NOT_MARKED === 1 ? 'day' : 'days'} not marked` });
    if (u.status === 'INACTIVE' && !lastKey) problems.push({ code: 'LAST_DAY', text: 'Has left, last working day not known' });
    if (pay.net < 0) problems.push({ code: 'BELOW_ZERO', text: 'Deductions are more than the pay' });
    if (!joinKey && !director) notes.push('No joining date in the profile, so the month is counted from the 1st');
    if (u.status === 'SUSPENDED') notes.push('Suspended');
    if (decided.days.some((d) => d.noRequest)) notes.push('Marked on leave without a leave request, counted as paid leave');
    if (decided.workedOnOff) notes.push(`Worked on ${decided.workedOnOff} off ${decided.workedOnOff === 1 ? 'day' : 'days'} (no extra pay added)`);
    if (change.overtimeHours > 0 && settings.overtime?.mode === 'OFF') notes.push('Overtime hours entered, but overtime pay is off in settings');
    const out = !!change.leaveOut;

    rows.push({
      employee: person(u), director, joinKey: joinKey && joinKey >= first ? joinKey : null, lastKey: lastKey && lastKey <= last ? lastKey : null,
      days: decided.days.map(({ weeklyOff, ...d }) => d), count: decided.count, lateDays: decided.lateDays, lateMinutes: decided.lateMinutes,
      ...pay, change: { overtimeHours: change.overtimeHours || 0, tds: change.tds || 0, lastDay: change.lastDay || '', settled: (change.days || []).length },
      out, outReason: change.leaveOutReason || '', problems: out ? [] : problems, notes,
    });
  }
  return { rows, settings };
}

const totalsOf = (rows) => {
  const inn = rows.filter((r) => !r.out);
  const sum = (f) => inn.reduce((s, r) => s + (r[f] || 0), 0);
  const codes = {};
  inn.forEach((r) => { r.deductions.forEach((d) => { codes[d.code] = (codes[d.code] || 0) + d.amount; }); });
  const employer = {};
  inn.forEach((r) => (r.employer || []).forEach((d) => { employer[d.code] = (employer[d.code] || 0) + d.amount; }));
  return { people: inn.length, salary: sum('salary'), cuts: sum('cutTotal'), added: sum('added'), gross: sum('gross'), deducted: sum('deducted'), net: sum('net'), byDeduction: codes, employer, problems: inn.filter((r) => r.problems.length).length };
};

const LIVE = 'DRAFT';
exports.getMonth = async (monthIn) => {
  const month = checkMonth(monthIn);
  if (month > thisMonth()) throw fail('That month has not started yet.');
  const run = await PayrollRun.findOne({ month }).populate('sentBy approvedBy log.by', 'name').lean();
  const live = !run || run.status === LIVE;
  const { rows, settings } = live ? await workOut(month) : { rows: run.rows, settings: run.settings };
  const payslips = live ? [] : await Payslip.find({ run: run._id }).select('employee netPay paidAt paidOn batch payMethod').lean();
  const slipBy = new Map(payslips.map((p) => [String(p.employee), p]));
  const keys = monthDays(month);
  return {
    month, label: monthLabel(month), status: run?.status || LIVE, finished: istKey(new Date()) >= keys[keys.length - 1],
    backNote: live ? run?.backNote || '' : '', sentBy: run?.sentBy?.name || '', sentAt: live ? null : run?.sentAt, approvedBy: run?.approvedBy?.name || '', approvedAt: live ? null : run?.approvedAt,
    log: (run?.log || []).map((l) => ({ action: l.action, by: l.by?.name || '', at: l.at, note: l.note || '' })),
    rows: rows.map((r) => { const p = slipBy.get(r.employee.id); return { ...r, payslip: p ? { id: String(p._id), paidOn: p.paidAt ? p.paidOn : null, method: p.payMethod || '' } : null }; }),
    totals: totalsOf(rows), settings: { lateFine: settings.lateFine, overtime: settings.overtime, dayBasis: settings.dayBasis },
  };
};

exports.months = async () => (await PayrollRun.find().sort({ month: -1 }).select('month status totals').limit(60).lean())
  .map((r) => ({ month: r.month, label: monthLabel(r.month), status: r.status, net: r.status === LIVE ? null : r.totals?.net ?? null, people: r.status === LIVE ? null : r.totals?.people ?? null }));

// ── HR settles the month ────────────────────────────────────────────────────
async function openMonth(month) {
  const run = await PayrollRun.findOne({ month }).select('status').lean();
  if (run && run.status !== LIVE) throw fail(`${monthLabel(month)} is already sent. Take it back first to change it.`, 409);
}
const notOwn = (employee, user) => { if (!isAdmin(user) && same(employee, user._id)) throw fail('You cannot change your own salary sheet. Ask Admin.', 403); };

/** Mark days for one or more people. `unmarkedOnly` settles every day that has no attendance. */
exports.settleDays = async (monthIn, body, user) => {
  const month = checkMonth(monthIn);
  const b = body || {};
  const reason = text(b.reason);
  if (typeof b.as !== 'string' || !(b.as === 'CLEAR' || Object.hasOwn(FIX_AS, b.as))) throw fail('Pick what the day should count as.');
  if (b.as !== 'CLEAR' && !reason) throw fail('Write a reason. Admin sees it before approving.');
  const people = [...new Set((Array.isArray(b.employees) ? b.employees : []).map(checkId))];
  if (!people.length || people.length > 1000) throw fail('Pick at least one person.');
  if (people.length === 1) notOwn(people[0], user);
  await openMonth(month);
  const all = new Set(monthDays(month));
  const todayKey = istKey(new Date());
  const { rows } = await workOut(month);
  const byId = new Map(rows.map((r) => [r.employee.id, r]));
  let changed = 0; let skipped = 0;
  for (const id of people) {
    const row = byId.get(id);
    if (!row || row.director || (!isAdmin(user) && same(id, user._id))) { skipped += 1; continue; }
    const wanted = b.unmarkedOnly === true ? row.days.filter((d) => d.state === 'NOT_MARKED').map((d) => d.key) : [...new Set(Array.isArray(b.dates) ? b.dates : [])];
    if (!b.unmarkedOnly && (!wanted.length || wanted.some((d) => !all.has(d) || d > todayKey))) throw fail('Pick days in this month, up to today.');
    if (!wanted.length) continue;
    await PayrollChange.updateOne({ month, employee: id }, { $setOnInsert: { month, employee: id } }, { upsert: true });
    await PayrollChange.updateOne({ month, employee: id }, { $pull: { days: { date: { $in: wanted } } } });
    if (b.as !== 'CLEAR') await PayrollChange.updateOne({ month, employee: id }, { $push: { days: { $each: wanted.map((date) => ({ date, as: b.as, reason, by: user._id, at: new Date() })) } } });
    changed += wanted.length;
  }
  return { changed, skipped };
};

/** Overtime hours, TDS, last working day, or leave someone out of the month. */
exports.changePerson = async (monthIn, employeeIn, body, user) => {
  const month = checkMonth(monthIn);
  const employee = checkId(employeeIn);
  notOwn(employee, user);
  await openMonth(month);
  const b = body || {};
  const set = {};
  if (b.overtimeHours !== undefined) { const n = Number(b.overtimeHours || 0); if (!(n >= 0 && n <= 400)) throw fail('Check the overtime hours.'); set.overtimeHours = Math.round(n * 100) / 100; }
  if (b.tds !== undefined) set.tds = Number(b.tds) ? rupees(b.tds, 'the tax amount') : 0;
  if (b.lastDay !== undefined) { if (b.lastDay && (typeof b.lastDay !== 'string' || !DAY.test(b.lastDay) || b.lastDay.slice(0, 7) !== month)) throw fail('Pick a last working day in this month.'); set.lastDay = b.lastDay || ''; }
  if (b.leaveOut !== undefined) {
    set.leaveOut = b.leaveOut === true;
    set.leaveOutReason = text(b.leaveOutReason);
    if (set.leaveOut && !set.leaveOutReason) throw fail('Write why this person is left out this month.');
  }
  if (!Object.keys(set).length) throw fail('Nothing to change.');
  if (!(await User.exists({ _id: employee }))) throw fail('That person was not found.', 404);
  await PayrollChange.updateOne({ month, employee }, { $set: set }, { upsert: true });
  return { ok: true };
};

// ── Send, approve, send back ────────────────────────────────────────────────
const logged = (action, user, note) => ({ log: { action, by: user._id, at: new Date(), note: note || undefined } });
const freeComps = (month) => Compensation.updateMany({ payrollMonth: month, status: 'HR_APPROVED' }, { $set: { payrollMonth: null } });

exports.send = async (monthIn, user) => {
  const month = checkMonth(monthIn);
  const keys = monthDays(month);
  if (istKey(new Date()) < keys[keys.length - 1]) throw fail(`${monthLabel(month)} is not over yet. Send it on the last day of the month or later.`, 409);
  await openMonth(month);
  // One month at a time: the next one needs to know what this one took back from advances.
  const other = await PayrollRun.findOne({ status: 'SENT', month: { $ne: month } }).select('month').lean();
  if (other) throw fail(`${monthLabel(other.month)} is still waiting for approval. Finish it first.`, 409);
  const { rows, settings } = await workOut(month);
  const inn = rows.filter((r) => !r.out);
  const bad = inn.filter((r) => r.problems.length);
  if (bad.length) throw fail(`${bad.length} ${bad.length === 1 ? 'person needs' : 'people need'} attention first: ${bad.slice(0, 3).map((r) => r.employee.name).join(', ')}${bad.length > 3 ? '…' : ''}`, 409);
  if (!inn.length) throw fail('There is nobody to pay in this month.', 409);

  await PayrollRun.updateOne({ month }, { $setOnInsert: { month, status: LIVE } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
  const run = await PayrollRun.findOneAndUpdate({ month, status: LIVE }, {
    $set: { status: 'SENT', rows, totals: totalsOf(rows), settings, sentBy: user._id, sentAt: new Date(), backNote: '' }, $push: logged('SENT', user),
  }, { new: true });
  if (!run) throw fail('This month was already sent.', 409);

  // Hold the incentives and deductions used, so no other month and no "mark as paid" can use them too.
  const refs = inn.flatMap((r) => [...r.additions, ...r.deductions]).filter((l) => l.ref && l.code !== 'ADVANCE').map((l) => l.ref);
  const held = refs.length ? await Compensation.updateMany({ _id: { $in: refs }, status: 'HR_APPROVED', payrollMonth: { $in: [null, month] } }, { $set: { payrollMonth: month } }) : { matchedCount: 0 };
  if (held.matchedCount !== refs.length) {
    await freeComps(month);
    await PayrollRun.updateOne({ month, status: 'SENT' }, { $set: { status: LIVE, rows: [] } });
    throw fail('An incentive or deduction changed just now. Check the figures and send again.', 409);
  }
  tell(await idsOf(['ADMIN', 'MD_CEO', 'CEO', 'MD']), 'Salaries to approve', `${monthLabel(month)} salaries for ${inn.length} people are ready for your approval.`, `/payroll?month=${month}`);
  return { status: 'SENT' };
};

exports.sendBack = async (monthIn, body, user) => {
  const month = checkMonth(monthIn);
  const note = text(body?.note);
  if (!note) throw fail('Write what needs to change.');
  const run = await PayrollRun.findOneAndUpdate({ month, status: 'SENT' }, { $set: { status: LIVE, rows: [], backNote: note }, $push: logged('BACK', user, note) });
  if (!run) throw fail('This month is not waiting for approval.', 409);
  await freeComps(month);
  if (run.sentBy && !same(run.sentBy, user._id)) tell([run.sentBy], 'Salaries sent back', `${monthLabel(month)} salaries were sent back: ${note}`, `/payroll?month=${month}`);
  return { status: LIVE };
};

/** `seenSentAt` is the sending Admin was looking at: figures sent again since then must be looked at again. */
exports.approve = async (monthIn, user, seenSentAt) => {
  const month = checkMonth(monthIn);
  const seen = typeof seenSentAt === 'string' ? new Date(seenSentAt) : null;
  if (!seen || Number.isNaN(seen.getTime())) throw fail('Open the month again, look at the figures, then approve.');
  const run = await PayrollRun.findOneAndUpdate({ month, status: 'SENT', sentAt: seen }, { $set: { status: 'APPROVED', approvedBy: user._id, approvedAt: new Date() }, $push: logged('APPROVED', user) }, { new: true });
  if (!run && await PayrollRun.exists({ month, status: 'SENT' })) throw fail('HR sent this month again after you opened it. Look at the new figures, then approve.', 409);
  if (!run) throw fail('This month is not waiting for approval.', 409);
  const inn = run.rows.filter((r) => !r.out);
  try {
    for (const r of inn) for (const l of r.deductions.filter((d) => d.code === 'ADVANCE')) {
      const hit = await SalaryAdvance.updateOne({ _id: l.ref, status: 'GIVEN', 'recovered.month': { $ne: month } }, { $push: { recovered: { month, amount: l.amount } } });
      if (!hit.modifiedCount) throw fail(`The advance of ${r.employee.name} changed. Send the month back and send it again.`, 409);
    }
    const of = (r, ...c) => r.additions.filter((a) => c.includes(a.code)).reduce((s, a) => s + a.amount, 0);
    await Payslip.insertMany(inn.map((r) => ({
      employee: r.employee.id, month: +month.slice(5, 7), year: +month.slice(0, 4), monthKey: month, run: run._id,
      basicSalary: r.salary, allowances: of(r, 'REIMBURSEMENT', 'OVERTIME'), incentives: of(r, 'INCENTIVE'), salesCommission: of(r, 'COMMISSION'), bonus: of(r, 'BONUS'),
      deductions: r.deducted, grossEarnings: r.gross, netPay: r.net, status: 'APPROVED', generatedBy: user._id, detail: r,
    })));
  } catch (e) {
    await undoApproval(run);
    await PayrollRun.updateOne({ month, status: 'APPROVED' }, { $set: { status: 'SENT' } });
    throw e.statusCode ? e : fail('Could not make the payslips. Nothing was approved; try again.', 500);
  }
  await settle(run);
  tell(inn.map((r) => r.employee.id), 'Your payslip is ready', `Your payslip for ${monthLabel(month)} is ready.`, '/my-pay');
  tell(await idsOf(['ACCOUNTS']), 'Salaries to pay', `${monthLabel(month)} salaries are approved and ready to pay.`, '/payroll?tab=pay');
  return { status: 'APPROVED' };
};

async function undoApproval(run) {
  await Payslip.deleteMany({ run: run._id, paidAt: null });
  await SalaryAdvance.updateMany({ 'recovered.month': run.month }, { $pull: { recovered: { month: run.month } } });
}

/** Admin takes an approved month back to fix it. Only while nobody has been paid. */
exports.reopen = async (monthIn, body, user) => {
  const month = checkMonth(monthIn);
  const note = text(body?.note);
  if (!note) throw fail('Write why you are opening it again.');
  const run = await PayrollRun.findOneAndUpdate({ month, status: 'APPROVED' }, { $set: { status: LIVE, backNote: note } });
  if (!run) throw fail('Only an approved month that is not paid can be opened again.', 409);
  // Status is off APPROVED now, so no new payment can start; stop if one already did.
  if (await Payslip.exists({ run: run._id, paidAt: { $ne: null } })) {
    await PayrollRun.updateOne({ month, status: LIVE }, { $set: { status: 'APPROVED', backNote: '' } });
    throw fail('Some salaries are already paid. Undo those payments first.', 409);
  }
  await undoApproval(run);
  await freeComps(month);
  await PayrollRun.updateOne({ month, status: LIVE }, { $set: { rows: [] }, $push: logged('REOPENED', user, note) });
  return { status: LIVE };
};

// ── Paying ──────────────────────────────────────────────────────────────────
/** Close what is paid: incentives of paid people become "Paid", and the month becomes PAID when nobody is left. */
async function settle(run) {
  const slips = await Payslip.find({ run: run._id }).select('employee netPay paidAt').lean();
  const done = slips.filter((s) => s.paidAt || !s.netPay).map((s) => s.employee);
  const at = new Date();
  await Compensation.updateMany({ payrollMonth: run.month, status: 'HR_APPROVED', employee: { $in: done } }, { $set: { status: 'COMPLETED' }, $push: { reviewLog: { action: 'COMPLETED', by: run.approvedBy, at, note: `Paid with ${monthLabel(run.month)} salary` } } });
  await Compensation.updateMany({ payrollMonth: run.month, status: 'COMPLETED', employee: { $nin: done } }, { $set: { status: 'HR_APPROVED' }, $pull: { reviewLog: { action: 'COMPLETED' } } });
  const all = done.length === slips.length;
  await PayrollRun.updateOne({ _id: run._id, status: { $in: ['APPROVED', 'PAID'] } }, { $set: { status: all ? 'PAID' : 'APPROVED' } });
  return all;
}

/** What Accounts sees: approved months, names and the amount to pay. No salary, days or reasons. */
exports.toPay = async () => {
  const runs = await PayrollRun.find({ status: { $in: ['APPROVED', 'PAID'] } }).sort({ month: -1 }).limit(24).select('month status totals.byDeduction totals.employer').lean();
  const slips = await Payslip.find({ run: { $in: runs.map((r) => r._id) } }).select('run employee detail.employee netPay paidAt paidOn batch payMethod payAccount').populate('payAccount', 'name').sort({ createdAt: 1 }).lean();
  return runs.map((r) => {
    const mine = slips.filter((s) => same(s.run, r._id) && s.netPay > 0);
    // Taxes and funds cut from salaries still have to be paid to the government.
    const govt = ['PF', 'ESI', 'PT', 'TDS'].map((code) => ({ code, staff: r.totals?.byDeduction?.[code] || 0, company: r.totals?.employer?.[code] || 0 })).filter((g) => g.staff || g.company);
    return {
      month: r.month, label: monthLabel(r.month), status: r.status, govt,
      people: mine.map((s) => ({ id: String(s._id), name: s.detail?.employee?.name || 'Former employee', code: s.detail?.employee?.code || '', net: s.netPay, paid: !!s.paidAt, paidOn: s.paidAt ? s.paidOn : null, batch: s.batch ? String(s.batch) : null, method: s.payMethod || '', account: s.payAccount?.name || '' })),
    };
  });
};

exports.pay = async (monthIn, body, user) => {
  const month = checkMonth(monthIn);
  const ids = [...new Set((Array.isArray(body?.payslips) ? body.payslips : []).map(checkId))];
  if (!ids.length) throw fail('Pick who was paid.');
  const run = await PayrollRun.findOne({ month, status: 'APPROVED' }).select('month approvedBy').lean();
  if (!run) throw fail('This month is not approved, or it is already fully paid.', 409);
  const batch = new mongoose.Types.ObjectId();
  const mark = await Payslip.updateMany({ _id: { $in: ids }, run: run._id, paidAt: null, netPay: { $gt: 0 } }, { $set: { paidAt: new Date(), batch, status: 'PAID' } });
  const release = () => Payslip.updateMany({ batch }, { $set: { paidAt: null, status: 'APPROVED' }, $unset: { batch: 1, paidOn: 1, payMethod: 1, payAccount: 1, cashEntry: 1 } });
  let entry;
  try {
    if (mark.modifiedCount !== ids.length) throw fail('Some of these salaries are already paid. Refresh and pick again.', 409);
    if (!(await PayrollRun.exists({ _id: run._id, status: 'APPROVED' }))) throw fail('Admin opened this month again just now.', 409);
    const [{ total }] = await Payslip.aggregate([{ $match: { batch } }, { $group: { _id: null, total: { $sum: '$netPay' } } }]);
    entry = await cashBook.addEntry({ kind: 'Expense', category: 'Salaries & wages', amount: total, account: body.account, method: body.method, date: body.date, party: 'Staff', note: `${monthLabel(month)} salaries (details in Payroll)` }, user, 'PAYROLL');
    await Payslip.updateMany({ batch }, { $set: { paidOn: entry.date, payMethod: entry.method, payAccount: entry.account, cashEntry: entry._id } });
  } catch (e) {
    await release();
    if (entry) await cashBook.removeEntry(entry._id, user, true).catch(() => {});
    throw e.statusCode ? e : fail('Could not write it in the cash book. Check the account and the way it was paid.');
  }
  await settle(run);
  return { batch: String(batch), people: ids.length };
};

exports.undoPay = async (monthIn, batchIn, user) => {
  const month = checkMonth(monthIn);
  if (!mongoose.isValidObjectId(batchIn)) throw fail('That payment was not found.', 404);
  const run = await PayrollRun.findOne({ month }).select('month approvedBy').lean();
  const batch = new mongoose.Types.ObjectId(String(batchIn));
  const one = run && await Payslip.findOne({ run: run._id, batch }).select('cashEntry').lean();
  if (!one) throw fail('That payment was not found.', 404);
  const freed = await Payslip.updateMany({ run: run._id, batch, paidAt: { $ne: null } }, { $set: { paidAt: null, status: 'APPROVED' }, $unset: { batch: 1, paidOn: 1, payMethod: 1, payAccount: 1, cashEntry: 1 } });
  if (freed.modifiedCount && one.cashEntry) await cashBook.removeEntry(one.cashEntry, user, true);
  await settle(run);
  await PayrollRun.updateOne({ _id: run._id }, { $push: logged('PAYMENT_UNDONE', user) });
  return { people: freed.modifiedCount };
};

// ── Payslips ────────────────────────────────────────────────────────────────
const showSlip = (s) => ({
  id: String(s._id), month: s.monthKey, label: monthLabel(s.monthKey), net: s.netPay, gross: s.grossEarnings, paidOn: s.paidAt ? s.paidOn : null,
});
exports.mine = async (user) => {
  const [slips, advances] = await Promise.all([
    Payslip.find({ employee: user._id, run: { $exists: true } }).sort({ monthKey: -1 }).limit(60).select('monthKey netPay grossEarnings paidAt paidOn').lean(),
    SalaryAdvance.find({ employee: user._id, status: 'GIVEN' }).sort({ givenAt: -1 }).lean(),
  ]);
  return { payslips: slips.map(showSlip), advances: advances.map((a) => ({ id: String(a._id), amount: a.amount, monthly: a.monthly, givenAt: a.givenAt, balance: balanceOf(a) })) };
};

exports.payslip = async (id, user) => {
  const s = mongoose.isValidObjectId(id) ? await Payslip.findOne({ _id: id, run: { $exists: true } }).lean() : null;
  // Someone else's payslip looks the same as one that does not exist.
  if (!s || !(same(s.employee, user._id) || isAdmin(user) || user.role === 'HR')) throw fail('Payslip not found.', 404);
  const d = s.detail || {};
  const own = await User.findOne({ _id: s.employee, isDeleted: { $in: [true, false, null] } }).select('dateOfJoining').lean();
  return {
    ...showSlip(s), method: s.payMethod || '', joined: own?.dateOfJoining ? istKey(own.dateOfJoining) : null, employee: d.employee,
    salary: d.salary, basis: d.basis, paidDays: d.paidDays, perDay: d.perDay, cuts: d.cuts, earned: d.earned, additions: d.additions, deductions: d.deductions, deducted: d.deducted,
    lateDays: d.lateDays, count: d.count, days: (d.days || []).map(({ key, state, late, note }) => ({ key, state, late, note })),
  };
};
