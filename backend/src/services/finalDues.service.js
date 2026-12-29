/**
 * What is still open in money when someone leaves: advances not paid back, charges for lost or
 * damaged items, and salary not paid yet. Accounts settles it and sees amounts due, never a salary.
 */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const ExitProcess = require('../domains/hr/exitProcess.model');
const SalaryAdvance = require('../domains/hr/salaryAdvance.model');
const SalaryRecord = require('../domains/hr/salaryRecord.model');
const CompanyAsset = require('../domains/hr/companyAsset.model');
const Compensation = require('../domains/hr/compensation.model');
const Payslip = require('../domains/hr/payslip.model');
const { PayrollRun } = require('../domains/hr/payrollRun.model');
const cashBook = require('./cashBook.service');
const { istKey, monthLabel } = require('./payrollCalc');

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isAdmin = (u) => ['ADMIN', 'MD_CEO'].includes(u.role);
const balanceOf = (a) => a.amount - (a.recovered || []).reduce((s, r) => s + r.amount, 0);
const checkId = (v) => { if (typeof v !== 'string' || !mongoose.isValidObjectId(v)) throw fail('Not found.', 404); return v; };
const notOwn = (person, user) => { if (!isAdmin(user) && String(person) === String(user._id)) throw fail('You cannot settle your own dues. Ask Admin.', 403); };

/** Final salary of a leaver: not worked out yet, waiting to be paid, or paid. */
function finalPay(lastDay, slips, hasSalary) {
  if (!lastDay || !hasSalary) return { state: 'NONE' };
  const month = istKey(lastDay).slice(0, 7);
  const slip = slips.find((s) => s.monthKey === month);
  if (!slip) return { state: 'WAITING', month, label: monthLabel(month) };
  return { state: slip.paidAt || !slip.netPay ? 'PAID' : 'READY', month, label: monthLabel(month) };
}

/** Dues of these people: Map of user id to { advances, charges, unpaid, final, owes, clear }. */
exports.duesOf = async (people) => {
  const ids = people.map((p) => p._id);
  const [advances, assets, slips, paidStaff] = await Promise.all([
    SalaryAdvance.find({ employee: { $in: ids }, status: { $in: ['GIVEN', 'APPROVED', 'PENDING'] } }).sort({ givenAt: 1 }).lean(),
    CompanyAsset.find({ 'charges.person': { $in: ids } }).select('name type charges').lean(),
    Payslip.find({ employee: { $in: ids }, run: { $exists: true } }).select('employee monthKey netPay paidAt').lean(),
    SalaryRecord.distinct('employee', { employee: { $in: ids }, status: 'APPROVED' }),
  ]);
  const paid = new Set(paidStaff.map(String));
  return new Map(people.map((p) => {
    const mine = (x) => String(x) === String(p._id);
    const adv = advances.filter((a) => mine(a.employee));
    const given = adv.filter((a) => a.status === 'GIVEN').map((a) => ({
      id: String(a._id), amount: a.amount, balance: balanceOf(a), givenAt: a.givenAt,
      received: (a.recovered || []).filter((r) => r.month === 'RETURNED').map((r) => ({ id: String(r.ref), amount: r.amount, at: r.at, writtenOff: !!r.writtenOff, note: r.note || '' })),
    }));
    const charges = assets.flatMap((a) => a.charges.filter((c) => mine(c.person)).map((c) => ({ id: String(c._id), asset: String(a._id), item: a.name, amount: c.amount, reason: c.reason || '', status: c.status, note: c.note || '' })));
    const own = slips.filter((s) => mine(s.employee));
    const unpaid = own.filter((s) => !s.paidAt && s.netPay > 0).map((s) => ({ month: s.monthKey, label: monthLabel(s.monthKey), net: s.netPay }));
    const final = finalPay(p.lastDay, own, paid.has(String(p._id)));
    const notGiven = adv.filter((a) => a.status !== 'GIVEN').length;
    const owes = given.reduce((s, a) => s + a.balance, 0) + charges.filter((c) => c.status === 'DUE').reduce((s, c) => s + c.amount, 0);
    return [String(p._id), { advances: given, charges, unpaid, final, notGiven, owes, clear: !owes && !unpaid.length && !notGiven && ['NONE', 'PAID'].includes(final.state) }];
  }));
};

/** Everyone leaving, or gone with something still open. */
exports.list = async () => {
  const [exits, gone] = await Promise.all([
    ExitProcess.find({ status: { $nin: ExitProcess.DONE } }).select('employee proposedLastDay status').lean(),
    User.find({ status: 'INACTIVE', isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('_id').lean(),
  ]);
  const goneIds = gone.map((g) => g._id);
  const [adv, ch, sl] = await Promise.all([
    SalaryAdvance.distinct('employee', { employee: { $in: goneIds }, status: 'GIVEN' }), CompanyAsset.distinct('charges.person', { 'charges.status': 'DUE' }),
    Payslip.distinct('employee', { employee: { $in: goneIds }, run: { $exists: true }, paidAt: null, netPay: { $gt: 0 } }),
  ]);
  const inactive = new Set(goneIds.map(String));
  const ids = [...new Set([...exits.map((e) => String(e.employee)), ...adv.map(String), ...ch.map(String).filter((c) => inactive.has(c)), ...sl.map(String)])];
  const users = await User.find({ _id: { $in: ids }, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('name role department username status exitDate noticeUntil').sort({ name: 1 }).lean();
  const people = users.map((u) => ({ ...u, lastDay: u.exitDate || u.noticeUntil || exits.find((e) => String(e.employee) === String(u._id))?.proposedLastDay || null }));
  const dues = await exports.duesOf(people);
  const leaving = new Set(exits.map((e) => String(e.employee)));
  return people.map((p) => ({ id: String(p._id), name: p.name, role: p.role, code: p.username || '', left: p.status === 'INACTIVE', lastDay: p.lastDay, ...dues.get(String(p._id)) }))
    .filter((p) => leaving.has(p.id) || !p.clear).sort((a, b) => Number(a.clear) - Number(b.clear) || (a.lastDay || 0) - (b.lastDay || 0));
};

const noOpenMonth = async () => { if (await PayrollRun.exists({ status: 'SENT' })) throw fail('A salary month is waiting for approval and may use this amount. Finish that first.', 409); };

/** Money paid back in cash or by bank, or (Admin only) written off with a reason. */
exports.settleAdvance = async (id, body, user) => {
  const off = body?.writeOff === true;
  const note = text(body?.note);
  if (off && !isAdmin(user)) throw fail('Only Admin can write off an advance.', 403);
  if (off && !note) throw fail('Write why it is written off.');
  await noOpenMonth();
  const a = await SalaryAdvance.findOne({ _id: checkId(id), status: 'GIVEN' }).lean();
  if (!a) throw fail('That advance was not found.', 404);
  notOwn(a.employee, user);
  const left = balanceOf(a);
  const amount = off ? left : Math.round(Number(body?.amount));
  if (!(amount > 0)) throw fail(left > 0 ? 'Enter the amount received.' : 'Nothing is left to take back.');
  if (amount > left) throw fail(`Only ₹${left.toLocaleString('en-IN')} is left to take back.`);
  const ref = new mongoose.Types.ObjectId();
  // The rows must be the ones we just read, so two people cannot record the same money twice.
  const hit = await SalaryAdvance.updateOne({ _id: id, status: 'GIVEN', recovered: { $size: (a.recovered || []).length } }, { $push: { recovered: { month: 'RETURNED', amount, ref, at: new Date(), by: user._id, writtenOff: off, note } } });
  if (!hit.modifiedCount) throw fail('This advance just changed. Refresh the page.', 409);
  if (!off) {
    try {
      const entry = await cashBook.addEntry({ kind: 'Other income', amount, account: body?.account, method: body?.method, date: body?.date, party: 'Staff', note: 'Staff advance paid back (details in Payroll)' }, user, 'ADVANCE');
      await SalaryAdvance.updateOne({ _id: id, 'recovered.ref': ref }, { $set: { 'recovered.$.cashEntry': entry._id } });
    } catch (e) {
      await SalaryAdvance.updateOne({ _id: id }, { $pull: { recovered: { ref } } });
      throw e.statusCode ? e : fail('Could not write it in the cash book. Check the account and date.');
    }
  }
  return { employee: a.employee, balance: left - amount };
};

exports.undoSettle = async (id, refIn, user) => {
  await noOpenMonth();
  const ref = new mongoose.Types.ObjectId(checkId(refIn));
  const a = await SalaryAdvance.findOne({ _id: checkId(id), 'recovered.ref': ref }).lean();
  const row = a?.recovered.find((r) => String(r.ref) === String(ref));
  if (!row) throw fail('That was already undone.', 409);
  if (row.writtenOff && !isAdmin(user)) throw fail('Only Admin can undo a write-off.', 403);
  notOwn(a.employee, user);
  const hit = await SalaryAdvance.updateOne({ _id: id, 'recovered.ref': ref }, { $pull: { recovered: { ref } } });
  if (!hit.modifiedCount) throw fail('That was already undone.', 409);
  if (row.cashEntry) await cashBook.removeEntry(row.cashEntry, user, true);
  return { employee: a.employee };
};

/** A charge for a lost or damaged item: received, taken from the next salary, or (Admin only) dropped. */
exports.settleCharge = async (assetId, chargeId, body, user) => {
  const how = { received: 'PAID', salary: 'SALARY', waive: 'WAIVED' }[body?.how];
  const note = text(body?.note);
  if (!how) throw fail('Pick how it is settled.');
  if (how === 'WAIVED' && !isAdmin(user)) throw fail('Only Admin can drop a charge.', 403);
  if (how === 'WAIVED' && !note) throw fail('Write why it is dropped.');
  const cid = new mongoose.Types.ObjectId(checkId(chargeId));
  const asset = await CompanyAsset.findOne({ _id: checkId(assetId), charges: { $elemMatch: { _id: cid, status: 'DUE' } } }).lean();
  const c = asset?.charges.find((x) => String(x._id) === String(cid));
  if (!c) throw fail('This charge was already settled.', 409);
  notOwn(c.person, user);
  const hit = await CompanyAsset.updateOne({ _id: assetId, charges: { $elemMatch: { _id: cid, status: 'DUE' } } }, { $set: { 'charges.$.status': how, 'charges.$.settledAt': new Date(), 'charges.$.settledBy': user._id, 'charges.$.note': note } });
  if (!hit.modifiedCount) throw fail('This charge was already settled.', 409);
  try {
    if (how === 'PAID') {
      const e = await cashBook.addEntry({ kind: 'Other income', amount: c.amount, account: body?.account, method: body?.method, date: body?.date, party: 'Staff', note: `Charge for ${asset.type.toLowerCase()} (details in Payroll)` }, user, 'ASSET');
      await CompanyAsset.updateOne({ _id: assetId, 'charges._id': cid }, { $set: { 'charges.$.cashEntry': e._id } });
    }
    if (how === 'SALARY') {
      const p = await User.findOne({ _id: c.person, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }).select('status exitDate').lean();
      const final = p?.status === 'INACTIVE' && p.exitDate ? istKey(p.exitDate).slice(0, 7) : null;
      if (final && await PayrollRun.exists({ month: final, status: { $ne: 'DRAFT' } })) throw fail('Their last salary month is already sent, so it cannot be taken from salary. Receive it instead.', 409);
      const comp = await Compensation.create({ employee: c.person, type: 'DEDUCTION', subType: 'Company item', amount: c.amount, reason: `${asset.name}: ${c.reason || 'charge'}`.slice(0, 200), status: 'HR_APPROVED', hrApprovedBy: user._id, reviewLog: [{ action: 'HR_APPROVED', by: user._id, at: new Date(), note: 'Charge for a company item' }], ...(final && { date: p.exitDate }) });
      await CompanyAsset.updateOne({ _id: assetId, 'charges._id': cid }, { $set: { 'charges.$.compensation': comp._id } });
    }
  } catch (e) {
    await CompanyAsset.updateOne({ _id: assetId, 'charges._id': cid }, { $set: { 'charges.$.status': 'DUE' }, $unset: { 'charges.$.settledAt': 1, 'charges.$.settledBy': 1, 'charges.$.note': 1 } });
    throw e.statusCode ? e : fail('Could not save it. Check the account and date.');
  }
  return { employee: c.person };
};
