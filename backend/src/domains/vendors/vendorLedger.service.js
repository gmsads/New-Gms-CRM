/**
 * Vendor ledger: the work given to a vendor (jobs, each with an agreed amount)
 * and the money paid to them, with what is still owed.
 *
 * A job's agreed amount is its `budget`. Cancelled jobs owe nothing.
 * Only payments with status Paid or Partial count as money paid; older records
 * marked Pending or Overdue are reminders, not money that has left an account.
 */
const mongoose = require('mongoose');
const Vendor = require('./vendor.model');
const VendorAssignment = require('./vendorAssignment.model');
const VendorPayment = require('./vendorPayment.model');

const PAID = ['Paid', 'Partial'];
const isPaid = (p) => PAID.includes(p.status);
const agreedOf = (job) => (job.status === 'Cancelled' ? 0 : Number(job.budget) || 0);

const jobState = (agreed, paid) => {
  if (agreed <= 0) return paid > 0 ? 'Paid' : 'No amount';
  if (paid <= 0) return 'Not paid';
  if (paid < agreed) return 'Part paid';
  if (paid === agreed) return 'Paid';
  return 'Overpaid';
};

/** What is left to pay on one job, ignoring one payment (used when editing it). */
async function remainingOnJob(assignmentId, exceptPaymentId) {
  const job = await VendorAssignment.findOne({ _id: assignmentId, isDeleted: false }).lean();
  if (!job) return null;
  const match = { assignment: job._id, isDeleted: false, status: { $in: PAID } };
  if (exceptPaymentId) match._id = { $ne: new mongoose.Types.ObjectId(String(exceptPaymentId)) };
  const [row] = await VendorPayment.aggregate([{ $match: match }, { $group: { _id: null, paid: { $sum: '$amount' } } }]);
  const agreed = agreedOf(job);
  const paid = row?.paid || 0;
  return { job, agreed, paid, left: agreed - paid };
}

async function getLedger(vendorId) {
  const vendor = await Vendor.findOne({ _id: vendorId, isDeleted: false }).populate('category', 'name').lean();
  if (!vendor) return null;

  const [jobs, payments] = await Promise.all([
    VendorAssignment.find({ vendor: vendor._id, isDeleted: false })
      .populate('order', 'orderNumber').sort({ startDate: 1, createdAt: 1 }).lean(),
    VendorPayment.find({ vendor: vendor._id, isDeleted: false })
      .populate('bankAccount', 'name type').populate('recordedBy', 'name')
      .sort({ paidDate: 1, createdAt: 1 }).lean(),
  ]);

  const paidByJob = new Map();
  for (const p of payments) {
    if (!isPaid(p) || !p.assignment) continue;
    const k = String(p.assignment);
    paidByJob.set(k, (paidByJob.get(k) || 0) + p.amount);
  }

  const jobRows = jobs.map((j) => {
    const agreed = agreedOf(j);
    const paid = paidByJob.get(String(j._id)) || 0;
    return {
      _id: j._id,
      title: j.campaignName,
      workType: j.workType || '',
      clientName: j.clientName || '',
      order: j.order ? { _id: j.order._id, orderNumber: j.order.orderNumber } : null,
      date: j.startDate,
      status: j.status,
      agreed,
      paid,
      left: agreed - paid,
      state: jobState(agreed, paid),
      notes: j.notes || '',
    };
  }).reverse(); // newest job first

  // Statement: work given adds to what we owe, payments reduce it
  const jobTitle = new Map(jobs.map((j) => [String(j._id), j.campaignName]));
  const lines = [
    ...jobs.filter((j) => agreedOf(j) > 0).map((j) => ({
      kind: 'work', _id: j._id, date: j.startDate, createdAt: j.createdAt, title: j.campaignName,
      detail: [j.workType, j.order?.orderNumber && `Order ${j.order.orderNumber}`].filter(Boolean).join(' · '),
      amount: agreedOf(j),
    })),
    ...payments.filter(isPaid).map((p) => ({
      kind: 'payment', _id: p._id, date: p.paidDate || p.createdAt, createdAt: p.createdAt,
      title: `${p.paymentType} payment`,
      job: p.assignment ? { _id: p.assignment, title: jobTitle.get(String(p.assignment)) || 'Job' } : null,
      paymentType: p.paymentType,
      method: p.paymentMethod || '',
      bankAccount: p.bankAccount ? { _id: p.bankAccount._id, name: p.bankAccount.name } : null,
      transactionId: p.transactionId || '',
      notes: p.notes || '',
      recordedBy: p.recordedBy?.name || '',
      amount: p.amount,
    })),
  ];
  // Order by calendar day (India time), work given before payments on the same day,
  // then by when the entry was recorded. Dates picked in a form carry no time of day.
  const dayKey = (d) => new Date(new Date(d).getTime() + 330 * 60000).toISOString().slice(0, 10);
  lines.sort((a, b) => dayKey(a.date).localeCompare(dayKey(b.date))
    || (a.kind === b.kind ? 0 : a.kind === 'work' ? -1 : 1)
    || new Date(a.createdAt) - new Date(b.createdAt));

  let balance = 0;
  for (const l of lines) {
    balance += l.kind === 'work' ? l.amount : -l.amount;
    l.balance = balance;
  }

  const workGiven = jobRows.reduce((s, j) => s + j.agreed, 0);
  const paid = payments.filter(isPaid).reduce((s, p) => s + p.amount, 0);
  const advanceUnlinked = payments.filter((p) => isPaid(p) && !p.assignment).reduce((s, p) => s + p.amount, 0);

  return {
    vendor: {
      _id: vendor._id, name: vendor.name, contactNumber: vendor.contactNumber,
      category: vendor.category?.name || '', city: vendor.city || vendor.baseLocation || '',
      gstNumber: vendor.gstNumber || '', paymentTerms: vendor.paymentTerms || '', status: vendor.status,
    },
    totals: {
      workGiven,
      paid,
      owed: workGiven - paid,
      jobs: jobRows.length,
      openJobs: jobRows.filter((j) => j.left > 0).length,
      unlinkedPaid: advanceUnlinked,
    },
    jobs: jobRows,
    statement: lines.reverse(), // newest first
  };
}

/** Work given, paid and owed for every vendor (for lists and summaries). */
async function getBalances() {
  const [work, paid] = await Promise.all([
    VendorAssignment.aggregate([
      { $match: { isDeleted: false, status: { $ne: 'Cancelled' } } },
      { $group: { _id: '$vendor', workGiven: { $sum: { $ifNull: ['$budget', 0] } }, jobs: { $sum: 1 } } },
    ]),
    VendorPayment.aggregate([
      { $match: { isDeleted: false, status: { $in: PAID } } },
      { $group: { _id: '$vendor', paid: { $sum: '$amount' }, lastPaidAt: { $max: { $ifNull: ['$paidDate', '$createdAt'] } } } },
    ]),
  ]);
  const map = new Map();
  for (const w of work) map.set(String(w._id), { vendor: w._id, workGiven: w.workGiven, jobs: w.jobs, paid: 0, lastPaidAt: null });
  for (const p of paid) {
    const row = map.get(String(p._id)) || { vendor: p._id, workGiven: 0, jobs: 0 };
    map.set(String(p._id), { ...row, paid: p.paid, lastPaidAt: p.lastPaidAt });
  }
  const rows = [...map.values()].map((r) => ({ ...r, owed: r.workGiven - r.paid }));
  const totals = rows.reduce((t, r) => ({ workGiven: t.workGiven + r.workGiven, paid: t.paid + r.paid, owed: t.owed + Math.max(0, r.owed) }), { workGiven: 0, paid: 0, owed: 0 });
  return { rows, totals };
}

module.exports = { getLedger, getBalances, remainingOnJob, PAID };
