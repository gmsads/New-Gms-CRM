// Department-by-department view of one day, for the Owner's Daily Report.
// Each department has groups of people (e.g. Sales executives, Field executives) and one row
// per person with that department's numbers. Columns are described in the payload so the
// page can draw every table the same way.
//
// "Done on the day" numbers use the chosen day. "Open now" numbers (pending jobs) are live
// counts as of now, whatever day is chosen: the CRM does not keep a daily snapshot of them.
const Order = require('../domains/orders/order.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Visit = require('../domains/field/visits/visit.model');
const { madeBetween } = require('../domains/field/visits/visitRules');
const VendorPayment = require('../domains/vendors/vendorPayment.model');
const Task = require('../domains/sales/task.model');
const cashBook = require('./cashBook.service');

const LIVE = { isDeleted: { $ne: true } };
const CLOSED_ORDER = ['Draft', 'Pending_Approval', 'Cancelled', 'Canceled'];
const PROSPECT_DATE = { $ifNull: ['$createdAt', { $ifNull: ['$date', '$updatedAt'] }] };

const DESIGN_DONE = ['Completed', 'Client-Design Approved', 'Design Completed'];
const DESIGN_WAITING_CLIENT = ['Demo Shared', 'Demo Shared to Client'];
const PROD_DONE = ['Production Completed', 'Completed', 'Ready For Service'];
const PROD_QC = ['QC Pending', 'Pending QC', 'QC Check'];
const PROD_WAITING = ['Pending Production', 'Scheduled'];
const SERVICE_DONE = ['Service Completed'];
const SERVICE_WAITING_CLIENT = ['Client Confirmation Pending'];
const VENDOR_PAID = ['Paid', 'Partial'];

const SALES_GROUPS = [
  { key: 'exec', name: 'Sales executives', roles: ['SALES_EXEC', 'SR_SALES_EXEC'] },
  { key: 'tele', name: 'Tele-sales', roles: ['TELE_EXEC'] },
  { key: 'field', name: 'Field executives', roles: ['FIELD_EXEC'] },
  { key: 'mgr', name: 'Sales managers', roles: ['SALES_MANAGER', 'SR_SALES_MANAGER'] },
];
const DESIGN_ROLES = ['DESIGNER', 'SR_DESIGNER', 'DESIGN_MANAGER'];
const PROD_ROLES = ['PRODUCTION_MANAGER', 'PRODUCTION_EXEC'];
const SERVICE_ROLES = ['SERVICE_MANAGER', 'SERVICE_EXEC', 'SERVICE_OPERATIONS', 'OPERATION_MANAGER', 'OPERATION_EXEC'];
const ACCOUNTS_ROLES = ['ACCOUNTS'];
const TASK_TEAMS = [
  { key: 'it', name: 'IT department', test: (p) => p.role === 'IT' || /\b(it|tech|technology|software)\b/i.test(p.department || '') },
  { key: 'digital', name: 'Digital marketing', test: (p) => /digital|marketing|social media|seo/i.test(`${p.role} ${p.department || ''}`) },
  { key: 'video', name: 'Video team', test: (p) => /video/i.test(`${p.role} ${p.department || ''}`) },
];

const SALES_COLS = [
  { key: 'calls', label: 'Calls' },
  { key: 'visits', label: 'Visits' },
  { key: 'appointments', label: 'Appointments' },
  { key: 'met', label: 'Appts closed' },
  { key: 'quotations', label: 'Quotes' },
  { key: 'prospects', label: 'Prospects' },
  { key: 'orders', label: 'Orders' },
  { key: 'value', label: 'Sales', money: true },
  { key: 'collected', label: 'Cash received', money: true },
];
const DESIGN_COLS = [
  { key: 'assigned', label: 'Assigned' },
  { key: 'pending', label: 'Pending', live: true },
  { key: 'awaitingClient', label: 'Client approval pending', live: true },
  { key: 'completed', label: 'Completed' },
];
const PROD_COLS = [
  { key: 'started', label: 'Started' },
  { key: 'waiting', label: 'Waiting to start', live: true },
  { key: 'inProgress', label: 'In progress', live: true },
  { key: 'qc', label: 'QC pending', live: true },
  { key: 'completed', label: 'Completed' },
];
const SERVICE_COLS = [
  { key: 'scheduled', label: 'Scheduled for the day' },
  { key: 'open', label: 'Open jobs', live: true },
  { key: 'awaitingClient', label: 'Client confirmation pending', live: true },
  { key: 'completed', label: 'Completed' },
];
const ACCOUNTS_COLS = [
  { key: 'verified', label: 'Payments verified' },
  { key: 'verifiedAmount', label: 'Amount verified', money: true },
  { key: 'vendorPayments', label: 'Vendor payments made' },
  { key: 'vendorAmount', label: 'Vendor amount', money: true },
];
const TASK_COLS = [
  { key: 'done', label: 'Tasks completed' },
  { key: 'open', label: 'Tasks open', live: true },
];

const win = (a, b) => ({ $gte: a, $lt: b });
const idOf = (v) => (v ? String(v) : null);
const bump = (map, id, field, n = 1) => {
  if (!id) return;
  if (!map.has(id)) map.set(id, {});
  const r = map.get(id);
  r[field] = (r[field] || 0) + n;
};
const inDay = (d, start, end) => d && new Date(d) >= start && new Date(d) < end;

/**
 * @param {object} o  { start, end, people, stateOf, team } — people: active staff; team: the
 *   sales rows already worked out by the owner report (calls, appointments, quotes, orders…).
 */
exports.getDepartments = async ({ start, end, people, stateOf, team }) => {
  const ids = people.map((p) => p._id);
  const [prospects, visits, jobs, vendorPays, verified, tasks] = await Promise.all([
    Prospect.aggregate([
      { $match: LIVE },
      { $addFields: { _d: PROSPECT_DATE, _owner: { $ifNull: ['$assignedTo', '$createdBy'] } } },
      { $match: { _d: win(start, end), _owner: { $in: ids } } },
      { $group: { _id: '$_owner', n: { $sum: 1 } } },
    ]),
    Visit.aggregate([
      { $match: { assignedTo: { $in: ids }, ...madeBetween(start, end) } },
      { $group: { _id: '$assignedTo', n: { $sum: 1 } } },
    ]),
    // Every live order line with design, production or service work, for the per-person job counts.
    Order.find({ ...LIVE, status: { $nin: CLOSED_ORDER } })
      .select('lineItems.isDeleted lineItems.designerWorkflow.currentStatus lineItems.designerWorkflow.assignedDesigners lineItems.designerWorkflow.completedAt '
        + 'lineItems.productionWorkflow.status lineItems.productionWorkflow.productionExecutiveId lineItems.productionWorkflow.productionManagerId '
        + 'lineItems.productionWorkflow.startedAt lineItems.productionWorkflow.actualCompletion '
        + 'lineItems.serviceWorkflow.status lineItems.serviceWorkflow.serviceExecutiveId lineItems.serviceWorkflow.serviceManagerId '
        + 'lineItems.serviceWorkflow.scheduleDate lineItems.serviceWorkflow.completedAt')
      .lean(),
    VendorPayment.aggregate([
      { $match: { isDeleted: { $ne: true }, status: { $in: VENDOR_PAID } } },
      { $addFields: { _d: { $ifNull: ['$paidDate', '$createdAt'] } } },
      { $match: { _d: win(start, end) } },
      { $group: { _id: { by: '$recordedBy', method: '$paymentMethod' }, n: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
    Order.aggregate([
      { $match: { ...LIVE, 'paymentRecords.verifiedAt': win(start, end) } },
      { $unwind: '$paymentRecords' },
      { $match: { 'paymentRecords.verifiedAt': win(start, end), 'paymentRecords.status': 'Verified' } },
      { $group: { _id: '$paymentRecords.verifiedBy', n: { $sum: 1 }, amount: { $sum: '$paymentRecords.amount' } } },
    ]),
    Task.find({ assignedTo: { $in: ids } }).select('assignedTo status updatedAt').lean(),
  ]);

  // ── Per-person counts ─────────────────────────────────────────────────────────
  const M = new Map(); // id -> { field: n }
  prospects.forEach((r) => bump(M, idOf(r._id), 'prospects', r.n));
  visits.forEach((r) => bump(M, idOf(r._id), 'visits', r.n));
  jobs.forEach((o) => (o.lineItems || []).forEach((li) => {
    if (li.isDeleted) return;
    const d = li.designerWorkflow;
    if (d?.assignedDesigners?.length) {
      const st = d.currentStatus || 'Assigned';
      const done = DESIGN_DONE.includes(st);
      const seen = new Set();
      d.assignedDesigners.forEach((a) => {
        const id = idOf(a.userId);
        if (!id || seen.has(id)) return;
        seen.add(id);
        if (inDay(a.assignedAt, start, end)) bump(M, id, 'assigned');
        if (DESIGN_WAITING_CLIENT.includes(st)) bump(M, id, 'awaitingClient');
        else if (!done && st !== 'Client-Design Rejected') bump(M, id, 'pending');
        if (done && inDay(d.completedAt, start, end)) bump(M, id, 'completed');
      });
    }
    const p = li.productionWorkflow;
    if (p) {
      const st = p.status || 'Pending Production';
      [...new Set([idOf(p.productionExecutiveId), idOf(p.productionManagerId)].filter(Boolean))].forEach((id) => {
        if (inDay(p.startedAt, start, end)) bump(M, id, 'started');
        if (PROD_DONE.includes(st)) { if (inDay(p.actualCompletion, start, end)) bump(M, id, 'completed'); return; }
        if (PROD_QC.includes(st)) bump(M, id, 'qc');
        else if (PROD_WAITING.includes(st)) bump(M, id, 'waiting');
        else bump(M, id, 'inProgress');
      });
    }
    const s = li.serviceWorkflow;
    if (s) {
      const st = s.status || 'Pending Service';
      [...new Set([idOf(s.serviceExecutiveId), idOf(s.serviceManagerId)].filter(Boolean))].forEach((id) => {
        if (inDay(s.scheduleDate, start, end)) bump(M, id, 'scheduled');
        if (SERVICE_DONE.includes(st)) { if (inDay(s.completedAt, start, end)) bump(M, id, 'completed'); return; }
        bump(M, id, 'open');
        if (SERVICE_WAITING_CLIENT.includes(st)) bump(M, id, 'awaitingClient');
      });
    }
  }));
  verified.forEach((r) => { bump(M, idOf(r._id), 'verified', r.n); bump(M, idOf(r._id), 'verifiedAmount', r.amount); });
  vendorPays.forEach((r) => { bump(M, idOf(r._id.by), 'vendorPayments', r.n); bump(M, idOf(r._id.by), 'vendorAmount', r.amount); });
  tasks.forEach((t) => {
    const id = idOf(t.assignedTo);
    if (t.status === 'Done') { if (inDay(t.updatedAt, start, end)) bump(M, id, 'done'); } else bump(M, id, 'open');
  });

  const teamBy = new Map((team || []).map((r) => [r.id, r]));
  const rowFor = (p, cols) => {
    const id = String(p._id);
    const base = { ...(teamBy.get(id) || {}), ...(M.get(id) || {}) };
    const row = { id, name: p.name, role: p.role, photo: p.profileImage || null, attendance: stateOf(p) };
    cols.forEach((c) => { row[c.key] = base[c.key] || 0; });
    if (base.pace !== undefined) row.pace = base.pace;
    if (base.connected !== undefined) row.connected = base.connected;
    row.active = cols.some((c) => !c.live && row[c.key]);
    return row;
  };
  const sortRows = (rows, cols) => rows.sort((a, b) => {
    for (const c of cols.filter((x) => !x.live).reverse()) if (b[c.key] !== a[c.key]) return b[c.key] - a[c.key];
    return a.name.localeCompare(b.name);
  });
  const group = (key, name, members, cols) => {
    const rows = sortRows(members.map((p) => rowFor(p, cols)), cols);
    const totals = {};
    cols.forEach((c) => { totals[c.key] = rows.reduce((s, r) => s + (r[c.key] || 0), 0); });
    return { key, name, columns: cols, rows, totals };
  };
  const byRoles = (roles) => people.filter((p) => roles.includes(p.role));
  const placed = new Set();
  const take = (list) => { list.forEach((p) => placed.add(String(p._id))); return list; };

  const departments = [];
  departments.push({
    key: 'sales',
    name: 'Sales department',
    groups: SALES_GROUPS.map((g) => group(g.key, g.name, take(byRoles(g.roles)), SALES_COLS)).filter((g) => g.rows.length),
  });
  departments.push({ key: 'design', name: 'Design department', groups: [group('design', 'Designers', take(byRoles(DESIGN_ROLES)), DESIGN_COLS)] });
  departments.push({ key: 'production', name: 'Production department', groups: [group('production', 'Production team', take(byRoles(PROD_ROLES)), PROD_COLS)] });
  departments.push({ key: 'service', name: 'Service & operations', groups: [group('service', 'Service & operations team', take(byRoles(SERVICE_ROLES)), SERVICE_COLS)] });

  // Accounts: the company's money for the day, plus what each accounts person did.
  const [cash] = await Order.aggregate([
    { $match: { ...LIVE, status: { $nin: ['Cancelled', 'Canceled'] }, 'paymentRecords.receivedAt': win(start, end) } },
    { $unwind: '$paymentRecords' },
    { $match: { 'paymentRecords.receivedAt': win(start, end), 'paymentRecords.status': { $ne: 'Rejected' } } },
    {
      $group: {
        _id: null,
        total: { $sum: '$paymentRecords.amount' },
        count: { $sum: 1 },
        cash: { $sum: { $cond: [{ $eq: ['$paymentRecords.method', 'Cash'] }, '$paymentRecords.amount', 0] } },
      },
    },
  ]);
  const [vendorDue] = await VendorPayment.aggregate([
    { $match: { isDeleted: { $ne: true }, status: { $in: ['Pending', 'Overdue'] } } },
    { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  const book = await cashBook.getDay(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(start));
  const paidOut = vendorPays.reduce((s, r) => s + r.amount, 0);
  const paidOutCash = vendorPays.filter((r) => r._id.method === 'Cash').reduce((s, r) => s + r.amount, 0);
  departments.push({
    key: 'accounts',
    name: 'Accounts department',
    money: {
      received: cash?.total || 0,
      receivedCount: cash?.count || 0,
      receivedCash: cash?.cash || 0,
      vendorPaid: paidOut,
      vendorPaidCount: vendorPays.reduce((s, r) => s + r.n, 0),
      vendorPaidCash: paidOutCash,
      net: (cash?.total || 0) - paidOut,
      cashInHandChange: (cash?.cash || 0) - paidOutCash,
      vendorDue: vendorDue?.amount || 0,
      vendorDueCount: vendorDue?.count || 0,
    },
    book: {
      totals: book.totals, cashInHand: book.cashInHand, expenses: book.expenses, credit: book.credit, otherIncome: book.otherIncome,
      accounts: book.accounts.map((a) => ({ id: a.id, name: a.name, type: a.type, opening: a.opening, in: a.in, out: a.out, closing: a.closing, notStarted: a.notStarted })),
      receiptRule: book.receiptRule,
    },
    groups: [group('accounts', 'Accounts team', take(byRoles(ACCOUNTS_ROLES)), ACCOUNTS_COLS)],
  });

  TASK_TEAMS.forEach((t) => {
    const members = take(people.filter((p) => !placed.has(String(p._id)) && t.test(p)));
    departments.push({ key: t.key, name: t.name, groups: [group(t.key, 'Team', members, TASK_COLS)] });
  });

  return departments;
};
