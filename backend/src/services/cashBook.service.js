// Cash book: opening and closing balance of every company account for one day, and what
// moved in and out of it.
//
// Money in and out of an account comes from three places:
//   1. Cash book entries (expenses, credit given / returned, other income, transfers).
//   2. Vendor payments, which already say which account paid them.
//   3. Client order payments. These don't say which account they went into, so they are
//      placed by payment method: Cash goes to the cash box, everything else (UPI, bank
//      transfer, cheque…) to the main bank account. The rule is sent with the report.
// Each account's balance starts from its opening balance on its opening date; anything
// before that date is ignored for that account.
const BankAccount = require('../domains/finance/bankAccount.model');
const CashEntry = require('../domains/finance/cashEntry.model');
const VendorPayment = require('../domains/vendors/vendorPayment.model');
const Order = require('../domains/orders/order.model');

const TZ = 'Asia/Kolkata';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VENDOR_PAID = ['Paid', 'Partial'];
const istKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d));
const istStart = (key) => new Date(`${key}T00:00:00+05:30`);
const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dayKeyExpr = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: field, timezone: TZ } });

/** Which account client payments of each method land in. */
function receiptRule(accounts) {
  const live = accounts.filter((a) => a.isActive !== false);
  const first = (type) => live.find((a) => a.type === type) || null;
  const cash = first('Cash') || first('Bank') || live[0] || null;
  const bank = first('Bank') || first('UPI / Wallet') || live[0] || null;
  return { cash, bank, accountFor: (method) => (method === 'Cash' ? cash : bank) };
}

exports.getDay = async (dateKey, now = new Date()) => {
  const todayKey = istKey(now);
  const key = DAY.test(dateKey || '') && dateKey <= todayKey ? dateKey : todayKey;
  const start = istStart(key);
  const end = istStart(addDays(key, 1));
  const monthStart = istStart(`${key.slice(0, 7)}-01`);

  const accounts = await BankAccount.find({ isDeleted: { $ne: true } }).sort({ isActive: -1, createdAt: 1 }).lean();
  const rule = receiptRule(accounts);

  const [entrySums, vendorSums, receiptSums, dayEntries, creditAll, monthExpenses] = await Promise.all([
    CashEntry.aggregate([
      { $match: { isDeleted: { $ne: true }, date: { $lt: end } } },
      { $group: { _id: { account: '$account', to: '$toAccount', kind: '$kind', day: dayKeyExpr('$date') }, amount: { $sum: '$amount' } } },
    ]),
    VendorPayment.aggregate([
      { $match: { isDeleted: { $ne: true }, status: { $in: VENDOR_PAID }, bankAccount: { $ne: null } } },
      { $addFields: { _d: { $ifNull: ['$paidDate', '$createdAt'] } } },
      { $match: { _d: { $lt: end } } },
      { $group: { _id: { account: '$bankAccount', day: dayKeyExpr('$_d') }, amount: { $sum: '$amount' } } },
    ]),
    Order.aggregate([
      { $match: { isDeleted: { $ne: true }, 'paymentRecords.receivedAt': { $lt: end } } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.receivedAt': { $lt: end }, 'paymentRecords.status': { $ne: 'Rejected' } } },
      { $group: { _id: { method: '$paymentRecords.method', day: dayKeyExpr('$paymentRecords.receivedAt') }, amount: { $sum: '$paymentRecords.amount' } } },
    ]),
    CashEntry.find({ isDeleted: { $ne: true }, date: { $gte: start, $lt: end } })
      .populate('account', 'name type').populate('toAccount', 'name type').populate('recordedBy', 'name')
      .sort({ date: -1, createdAt: -1 }).lean(),
    CashEntry.aggregate([
      { $match: { isDeleted: { $ne: true }, kind: { $in: ['Credit given', 'Credit returned'] }, date: { $lt: end } } },
      { $group: { _id: '$kind', amount: { $sum: '$amount' } } },
    ]),
    CashEntry.aggregate([
      { $match: { isDeleted: { $ne: true }, kind: 'Expense', date: { $gte: monthStart, $lt: end } } },
      { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ]);

  // ── Balances per account ────────────────────────────────────────────────────
  const rows = new Map(accounts.map((a) => {
    const openKey = a.openingDate ? istKey(a.openingDate) : null;
    return [String(a._id), {
      id: String(a._id), name: a.name, type: a.type, isActive: a.isActive !== false,
      openKey, notStarted: !!(openKey && openKey > key),
      opening: a.openingBalance || 0, in: 0, out: 0,
      parts: { clients: 0, vendors: 0, expenses: 0, credit: 0, other: 0, transfers: 0 },
    }];
  }));
  // Add one movement: before the day it changes the opening balance, on the day it counts as in/out.
  const move = (accountId, day, amount, part) => {
    const r = rows.get(String(accountId || ''));
    if (!r || !amount || (r.openKey && day < r.openKey)) return;
    if (day < key) { r.opening += amount; return; }
    if (amount > 0) r.in += amount; else r.out -= amount;
    r.parts[part] += amount;
  };
  entrySums.forEach(({ _id: g, amount }) => {
    if (g.kind === 'Transfer') { move(g.account, g.day, -amount, 'transfers'); move(g.to, g.day, amount, 'transfers'); return; }
    const sign = CashEntry.OUT_KINDS.includes(g.kind) ? -1 : 1;
    const part = g.kind === 'Expense' ? 'expenses' : g.kind === 'Other income' ? 'other' : 'credit';
    move(g.account, g.day, sign * amount, part);
  });
  vendorSums.forEach(({ _id: g, amount }) => move(g.account, g.day, -amount, 'vendors'));
  receiptSums.forEach(({ _id: g, amount }) => move(rule.accountFor(g.method)?._id, g.day, amount, 'clients'));

  const balances = [...rows.values()].map((r) => ({ ...r, closing: r.notStarted ? null : r.opening + r.in - r.out, opening: r.notStarted ? null : r.opening }));
  const started = balances.filter((b) => !b.notStarted);
  const sum = (f) => started.reduce((s, b) => s + (b[f] || 0), 0);

  // ── The day's entries ───────────────────────────────────────────────────────
  const expenses = dayEntries.filter((e) => e.kind === 'Expense');
  const byCategory = {};
  expenses.forEach((e) => { const c = e.category || 'Other'; byCategory[c] = (byCategory[c] || 0) + e.amount; });
  const given = creditAll.find((c) => c._id === 'Credit given')?.amount || 0;
  const returned = creditAll.find((c) => c._id === 'Credit returned')?.amount || 0;
  const dayTotal = (kind) => dayEntries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0);

  return {
    date: key,
    isToday: key === todayKey,
    accounts: balances,
    totals: { opening: sum('opening'), in: sum('in'), out: sum('out'), closing: sum('closing') },
    cashInHand: started.filter((b) => b.type === 'Cash').reduce((s, b) => ({ opening: s.opening + b.opening, closing: s.closing + b.closing }), { opening: 0, closing: 0 }),
    expenses: {
      total: dayTotal('Expense'),
      count: expenses.length,
      byCategory: Object.entries(byCategory).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
      monthTotal: monthExpenses[0]?.amount || 0,
      monthCount: monthExpenses[0]?.count || 0,
    },
    credit: { givenToday: dayTotal('Credit given'), returnedToday: dayTotal('Credit returned'), outstanding: given - returned },
    otherIncome: dayTotal('Other income'),
    entries: dayEntries.map((e) => ({
      id: String(e._id), date: e.date, kind: e.kind, category: e.category || null, amount: e.amount,
      account: e.account ? { id: String(e.account._id), name: e.account.name } : null,
      toAccount: e.toAccount ? { id: String(e.toAccount._id), name: e.toAccount.name } : null,
      party: e.party || null, method: e.method, note: e.note || null, by: e.recordedBy?.name || null, fromPayroll: !!e.source, createdAt: e.createdAt,
    })),
    receiptRule: { cash: rule.cash ? rule.cash.name : null, other: rule.bank ? rule.bank.name : null },
    options: { kinds: CashEntry.KINDS, categories: CashEntry.EXPENSE_CATEGORIES },
  };
};

exports.addEntry = async (body, user, source) => {
  const kind = CashEntry.KINDS.includes(body.kind) ? body.kind : null;
  const amount = Math.round(Number(body.amount) * 100) / 100;
  const err = (m) => Object.assign(new Error(m), { statusCode: 400 });
  if (!kind) throw err('Pick what kind of entry this is.');
  if (!(amount > 0)) throw err('Enter an amount more than zero.');
  if (!body.account) throw err('Pick the account the money went from or into.');
  const acc = await BankAccount.findOne({ _id: body.account, isDeleted: { $ne: true } }).select('_id').lean();
  if (!acc) throw err('That account was not found.');
  let toAccount;
  if (kind === 'Transfer') {
    if (!body.toAccount || String(body.toAccount) === String(body.account)) throw err('Pick a different account to move the money into.');
    const to = await BankAccount.findOne({ _id: body.toAccount, isDeleted: { $ne: true } }).select('_id').lean();
    if (!to) throw err('The account to move money into was not found.');
    toAccount = to._id;
  }
  const todayKey = istKey(new Date());
  const dayKey = DAY.test(body.date || '') ? body.date : todayKey;
  if (dayKey > todayKey) throw err('The date can\'t be in the future.');
  // Today: keep the time it was entered. An earlier day: midday, so it sits inside that IST day.
  const date = dayKey === todayKey ? new Date() : new Date(`${dayKey}T12:00:00+05:30`);
  const entry = await CashEntry.create({
    date, kind, amount, account: acc._id, toAccount,
    category: kind === 'Expense' ? (CashEntry.EXPENSE_CATEGORIES.includes(body.category) ? body.category : 'Other') : undefined,
    party: body.party ? String(body.party).slice(0, 120) : undefined,
    method: body.method || 'Cash',
    note: body.note ? String(body.note).slice(0, 500) : undefined,
    recordedBy: user._id,
    source,
  });
  return entry;
};

exports.removeEntry = async (id, user, fromPayroll = false) => {
  const e = await CashEntry.findOne({ _id: id, isDeleted: { $ne: true } });
  if (!e) throw Object.assign(new Error('Entry not found.'), { statusCode: 404 });
  if (e.source && !fromPayroll) throw Object.assign(new Error('This came from Payroll. Undo the payment there and it goes from here too.'), { statusCode: 409 });
  e.isDeleted = true;
  e.deletedAt = new Date();
  if ('deletedBy' in e.schema.paths) e.deletedBy = user._id;
  await e.save();
};
