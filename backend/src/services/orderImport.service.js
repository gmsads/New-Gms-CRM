/**
 * Turns rows of an old-orders Excel sheet into orders ready to save.
 * Two layouts are understood:
 *   - our own template / export ("Order ID", "Client Name"...), where Total is for the whole order
 *   - the old CRM's export ("Order No", "Customer"...), where Total is for each item
 * One order can take several rows; rows with the same order number belong together.
 */
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const text = (v) => String(v ?? '').trim();

// Every heading we accept for a field, best one first (compared without case, spaces or dots)
const HEADINGS = {
  orderNumber: ['Order ID', 'Order Number', 'Order No', 'Order #'],
  serial: ['Serial Number', 'S.No', 'Sl No', 'Sr No'],
  date: ['Order Date', 'createdAt', 'Date'],
  executive: ['Employee Name', 'Executive', 'Sales Executive', 'salesExec', 'Closed By', 'Sales Person', 'Assigned To', 'Sales Exec'],
  company: ['Business Name', 'Business', 'Company Name', 'Company'],
  client: ['Client Name', 'Customer', 'Customer Name', 'Contact Person', 'Name'],
  phone: ['Contact Number', 'Contact', 'Phone', 'Phone Number', 'Mobile', 'Mobile Number', 'Contact No'],
  email: ['Email', 'Email ID'],
  address: ['Business Address', 'Address', 'Location'],
  gst: ['GST Number', 'GST No', 'GSTIN'],
  source: ['Lead Source'],
  otherSource: ['Other Lead Source'],
  orderType: ['Client Type', 'Order Type'],
  requirement: ['Requirements', 'Requirement', 'Custom Requirement'],
  description: ['Description'],
  qty: ['Qty', 'Quantity'],
  rate: ['Rate', 'Price', 'unitPrice'],
  total: ['Total', 'Total Amount', 'Amount'],
  discount: ['Discount'],
  final: ['Final Amount', 'Grand Total'],
  delivery: ['Delivery Date'],
  status: ['Order Status', 'Status'],
  remark: ['Remark', 'Remarks'],
  isCompleted: ['Is Completed'],
  service: ['Service Assigned'],
  advance: ['Advance', 'Advance Paid'],
  balance: ['Pending Balance', 'Balance', 'Balance Due'],
  advanceDate: ['Advance Date'],
  paymentDate: ['Payment Date'],
  method: ['Payment Method'],
  cheque: ['Cheque Number', 'Cheque No'],
  createdBy: ['Created By'],
  payments: ['Payments'],
};
const FIELDS = Object.entries(HEADINGS).map(([k, list]) => [k, list.map(squash)]);

function readRow(raw) {
  const cells = {};
  for (const [k, v] of Object.entries(raw || {})) if (text(v) !== '' && typeof v !== 'object') cells[squash(k)] = v;
  const row = {};
  for (const [field, names] of FIELDS) {
    const hit = names.find((n) => cells[n] !== undefined);
    if (hit) row[field] = typeof cells[hit] === 'string' ? cells[hit].trim() : cells[hit];
  }
  row.totalIsForOrder = squash('Order ID') in cells; // our own template
  return row;
}

const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const has = (v) => v !== undefined && text(v) !== '';
const r2 = (n) => Math.round(n * 100) / 100;

function readDate(v) {
  if (!has(v)) return null;
  const serial = Number(v);
  if (serial > 20000 && serial < 100000) return new Date(Math.round((serial - 25569) * 864e5));
  const p = text(v).split(/[/\-.]/).map((x) => parseInt(x, 10));
  if (p.length === 3 && p.every(Number.isFinite)) {
    let [d, m, y] = p;
    if (d >= 1900) [y, m, d] = p;
    else if (d <= 12 && m > 12) [m, d] = p; // month first
    if (y < 100) y += y >= 50 ? 1900 : 2000;
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(y, m - 1, d, 12);
  }
  const other = new Date(text(v));
  return Number.isNaN(other.getTime()) ? null : other;
}

function readMethod(v, cheque) {
  const s = text(v).toLowerCase();
  if (!s) return has(cheque) ? 'Cheque' : 'Other';
  if (s.includes('cash')) return 'Cash';
  if (/upi|paytm|bhim/.test(s)) return 'UPI';
  if (s.includes('phonepe')) return 'PhonePe';
  if (/gpay|google/.test(s)) return 'GPay';
  if (/cheque|chq/.test(s)) return 'Cheque';
  if (/bank|neft|rtgs|imps|transfer/.test(s)) return 'Bank Transfer';
  return 'Other';
}

/** "14-03-2026: ₹60000 (Cash); 04-04-2026: ₹11500 (UPI)" */
const readPayments = (v) => text(v).split(';').map((x) => {
  const m = x.match(/^\s*([^:]+):\s*[^\d-]*([\d.,]+)\s*(?:\((.*)\))?/);
  return m && { date: readDate(m[1]), amount: num(m[2]), method: readMethod(m[3]) };
}).filter((p) => p && p.amount > 0);

/** Rows that belong to one order. A row without an order number continues the one above only if it names no client or date. */
function groupRows(rawRows) {
  const groups = [];
  const byKey = new Map();
  for (const raw of rawRows) {
    const row = readRow(raw);
    if (!['orderNumber', 'serial', 'company', 'client', 'phone', 'requirement', 'description', 'total', 'final'].some((k) => has(row[k]))) continue; // empty row
    const key = squash(row.orderNumber) || (has(row.serial) ? `serial-${squash(row.serial)}` : '');
    let group = key && byKey.get(key);
    if (!group && !key && groups.length && !['company', 'client', 'phone', 'date'].some((k) => has(row[k]))) group = groups[groups.length - 1];
    if (!group) { group = []; groups.push(group); if (key) byKey.set(key, group); }
    group.push(row);
  }
  return groups;
}

const DESIGN_DONE = (at) => ({ workflowType: 'DESIGN_CREATED', currentStatus: 'Completed', statusHistory: [{ status: 'Completed', changedAt: at, note: 'Brought in from an old orders sheet' }] });
const PRODUCTION_DONE = (qty, at) => ({ status: 'Completed', handoverStatus: 'Handed Over', producedQuantity: qty, qcStatus: 'Approved', startedAt: at, actualCompletion: at });
const SERVICE_DONE = (at) => ({ status: 'Service Completed', startedAt: at, completedAt: at });

// The sheet's status word -> where the work is, and the order status that goes with it.
//   pending, design pending -> design       onboarding, installation pending, service pending -> service
//   printing                -> production   completed, or nothing written -> done
const STATUS_OF = { design: 'Design_Pending', production: 'In_Production', service: 'Ready_To_Deliver', done: 'Completed' };
const ORDER = ['design', 'production', 'service', 'done'];
const SERVICE_WORDS = /install|nstallation|fitting|service|on ?-?boarding/;
const HELD = ['Draft', 'Pending_Approval', 'Cancelled'];
// Our own export writes the CRM's status names.
const CRM_STATUS = {
  draft: ['Draft', 'design'], pendingapproval: ['Pending_Approval', 'design'], confirmed: ['Confirmed', 'design'],
  designpending: ['Design_Pending', 'design'], designinprogress: ['Design_InProgress', 'design'], designreview: ['Design_Review', 'design'],
  designapproved: ['Design_Approved', 'production'], inproduction: ['In_Production', 'production'],
  readytodeliver: ['Ready_To_Deliver', 'service'], delivered: ['Completed', 'done'], completed: ['Completed', 'done'],
};
function readStatus(v) {
  const known = CRM_STATUS[squash(v)];
  if (known) return { status: known[0], stage: known[1] };
  const at = (stage) => ({ status: STATUS_OF[stage], stage });
  const s = text(v).toLowerCase();
  if (s.includes('cancel')) return { status: 'Cancelled', stage: 'design' };
  if (s.includes('draft')) return { status: 'Draft', stage: 'design' };
  const finished = /complet|done|finish/.test(s); // "printing completed" is ready for the next step
  if (/design/.test(s)) return at(finished || /approved/.test(s) ? 'production' : 'design');
  if (/print|production/.test(s)) return at(finished ? 'service' : 'production');
  if (SERVICE_WORDS.test(s)) return at(finished ? 'done' : 'service');
  if (/approv/.test(s) && !finished) return { status: 'Pending_Approval', stage: 'design' };
  if (/confirm|review/.test(s)) return { status: s.includes('review') ? 'Design_Review' : 'Confirmed', stage: 'design' };
  if (/progress/.test(s)) return at('production');
  if (/pending/.test(s) && !/balance|payment|amount/.test(s)) return at(/deliver/.test(s) ? 'service' : 'design');
  return at('done');
}

/** How far an item has moved: design, production, service or done. */
function stageOf(row, orderStage) {
  if (has(row.isCompleted)) {
    if (/^(y|true|1)/i.test(text(row.isCompleted))) return 'done';
    const s = `${text(row.remark)} ${text(row.status)}`.toLowerCase();
    if (s.includes('design')) return 'design';
    if (s.includes('print')) return 'production';
    if (SERVICE_WORDS.test(s)) return 'service';
    return 'design';
  }
  return has(row.status) ? readStatus(row.status).stage : orderStage; // later rows of an order leave it empty
}
function applyStage(item, stage, at) {
  const reached = ORDER.indexOf(stage);
  if (!reached) item.designerWorkflow = { workflowType: 'DESIGN_CREATED', currentStatus: 'Assigned' }; // waiting for a designer
  if (reached >= 1) { item.designerStatus = 'Completed'; item.designerWorkflow = DESIGN_DONE(at); }
  if (reached >= 2) { item.productionWorkflow = PRODUCTION_DONE(item.quantity, at); item.operationStatus = 'completed'; }
  if (reached >= 3) { item.serviceWorkflow = SERVICE_DONE(at); item.serviceStatus = 'completed'; }
  return item;
}

// Sheets often round the total to the rupee, so 18% may be up to a rupee off. Very small amounts
// are skipped: there a rupee is as big as the tax itself.
const is18 = (total, base) => base >= 50 && Math.abs(total - base * 1.18) <= 1;

/** The items whose 18% explains the gap between the items' sum and the order's total. Only when there is one answer. */
function taxedItems(items, gap) {
  const base = items.map((i) => i.quantity * i.unitPrice);
  if (gap < 9 || items.length > 10) return null;
  const hits = [];
  for (let set = 1; set < 2 ** items.length && hits.length < 2; set += 1) {
    const picked = base.reduce((s, b, i) => s + (set & (1 << i) ? b : 0), 0);
    if (is18(picked + gap, picked) && items.every((_, i) => !(set & (1 << i)) || base[i] > 0)) hits.push(items.filter((_, i) => set & (1 << i)));
  }
  return hits.length === 1 ? hits[0] : null;
}

/** One group of rows -> the order's fields. Its grand total always equals the sheet's final amount. */
function buildOrder(rows, importerId) {
  const top = rows[0];
  const date = readDate(top.date);
  const at = date || new Date();
  const paid = readPayments(rows.find((r) => has(r.payments))?.payments);
  const paidList = paid.reduce((s, p) => s + p.amount, 0);
  const advance = Math.max(0, num(top.advance));

  // ── Items
  const words = readStatus(top.status);
  const stages = rows.map((r) => stageOf(r, words.stage));
  const items = rows.map((r, i) => {
    const quantity = num(r.qty) >= 1 ? num(r.qty) : 1;
    let unitPrice = Math.max(0, num(r.rate));
    let gstRate = 0;
    if (!top.totalIsForOrder && has(r.total)) {
      const total = Math.max(0, num(r.total));
      const base = quantity * unitPrice;
      if (is18(total, base)) { gstRate = 18; if (Math.abs(total - base * 1.18) > 0.01) unitPrice = total / 1.18 / quantity; }
      else if (Math.abs(total - base) > 0.01) unitPrice = total / quantity;
    }
    const parts = [text(r.requirement), text(r.description)].filter(Boolean);
    const description = (parts[0] && parts[1] && squash(parts[0]).includes(squash(parts[1])) ? [parts[0]] : parts).join(' - ') || text(top.orderType) || 'Order item';
    const item = { description, quantity, unitPrice, discount: 0, gstRate };
    const due = readDate(r.delivery);
    if (due) item.deliveryDate = due;
    return applyStage(item, stages[i], at);
  });

  // ── Bring the items to the sheet's final amount
  const sum = () => items.reduce((s, i) => s + i.quantity * i.unitPrice * (1 + i.gstRate / 100), 0);
  let lines = sum();
  let final = Math.max(0, num(top.final));
  if (!has(top.final) || !final) final = Math.max(0, lines - num(top.discount)) || advance + paidList;
  if (lines > 0 && items.every((i) => !i.gstRate)) {
    const off = Math.max(0, num(top.discount));
    // 18% on every item, 18% after the sheet's discount, or 18% on some of the items
    const taxed = is18(final, lines) || (off > 0 && off < lines && is18(final, lines - off)) ? items : taxedItems(items, final - lines);
    if (taxed) {
      const before = taxed.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
      taxed.forEach((i) => { i.gstRate = 18; });
      // A few paise from rounding stay in the rate, so the order still equals the sheet's final amount
      const gap = final - sum();
      if (Math.abs(gap) <= 1.01) taxed.forEach((i) => { i.unitPrice += (gap / 1.18) * (i.unitPrice / before); });
      lines = sum();
    }
  }
  if (lines <= 0) items[0].unitPrice = final / items[0].quantity;
  else if (final < lines - 0.01) { const off = Math.min(100, (1 - final / lines) * 100); items.forEach((i) => { i.discount = off; }); }
  else if (final > lines + 0.01) items.push(applyStage({ description: 'Other charges', quantity: 1, unitPrice: r2(final - lines), discount: 0, gstRate: 0 }, 'done', at));

  // ── Payments: what is not in the payments list came as the advance
  const balance = has(top.balance) ? Math.min(final, Math.max(0, num(top.balance))) : Math.max(0, final - (advance || paidList));
  const received = r2(final - balance);
  const advanceDate = readDate(top.advanceDate) || at;
  const method = readMethod(top.method, top.cheque);
  const record = (amount, when, how, notes) => ({
    amount: r2(amount), method: how, chequeNumber: text(top.cheque), notes,
    receivedAt: when, verifiedAt: when, status: 'Verified', receivedBy: importerId, verifiedBy: importerId,
  });
  const paymentRecords = [];
  let left = received;
  const first = paid.length ? Math.max(0, received - paidList) : Math.min(received, advance || received);
  if (first > 0.009) { paymentRecords.push(record(first, advanceDate, method, 'Advance Payment')); left = r2(left - first); }
  for (const p of paid) {
    const amount = Math.min(p.amount, left);
    if (amount <= 0.009) break;
    paymentRecords.push(record(amount, p.date || advanceDate, p.method, 'Balance Payment'));
    left = r2(left - amount);
  }
  if (left > 0.009) paymentRecords.push(record(left, readDate(top.paymentDate) || advanceDate, method, 'Balance Payment'));

  // ── Status
  const done = stages.every((s) => s === 'done');
  const stage = ORDER.find((s) => stages.includes(s)); // the item furthest behind
  let status = words.status;
  if (done) status = 'Completed';
  else if (!HELD.includes(status) && (has(top.isCompleted) || words.stage !== stage)) status = STATUS_OF[stage];
  const working = !done && !HELD.includes(status);

  const line = (label, v) => has(v) && `${label}: ${text(v)}`;
  const deliveryDate = readDate(rows.map((r) => r.delivery).find(has));
  return {
    date,
    stage: done ? 'done' : working ? stage : 'held',
    executive: text(top.executive),
    email: text(top.email),
    order: {
      ...(has(top.orderNumber) && { orderNumber: text(top.orderNumber) }),
      orderType: text(top.orderType) || (working ? 'retail' : 'Historical'), // 'Historical' orders are locked
      clientSnapshot: {
        name: text(top.client) || text(top.company) || 'Historical Client',
        company: text(top.company), phone: text(top.phone), email: text(top.email),
        address: text(top.address), gstin: text(top.gst),
      },
      ...(has(top.address) && { deliveryAddress: text(top.address) }),
      ...(deliveryDate && { deliveryDate }),
      lineItems: items,
      paymentRecords,
      status,
      designStatus: stages.includes('design') ? 'Pending' : 'Completed',
      designRequired: working && stage === 'design',
      ...(working && stage === 'design' && { designRequestedAt: new Date() }),
      // Old orders were checked long ago, so they never join the "to verify" list
      ...(!HELD.includes(status) && { verificationStatus: 'Verified' }),
      notes: ['From an old orders sheet', line('Executive', top.executive), line('Created by', top.createdBy), line('Lead source', top.source),
        line('Other lead source', top.otherSource), line('Service', top.service), line('Status', top.status), line('Remark', top.remark)].filter(Boolean).join('\n'),
    },
  };
}

/** Finds the employee a sheet name means: full name first, then a part of the name when only one person fits. */
function employeeFinder(users) {
  const words = (s) => text(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !['sir', 'madam'].includes(w));
  const people = users.map((u) => ({ id: u._id, keys: [squash(u.name), squash(u.email), squash(u.phone)].filter(Boolean), words: words(u.name) }));
  const seen = new Map();
  return (name) => {
    const key = squash(name);
    if (!key) return null;
    if (!seen.has(key)) {
      const short = squash(words(name).join(''));
      let hit = people.filter((p) => p.keys.includes(key) || p.keys.includes(short));
      const w = words(name);
      if (!hit.length && w.length) hit = people.filter((p) => w.every((x) => p.words.includes(x)));
      seen.set(key, hit.length === 1 ? hit[0].id : null);
    }
    return seen.get(key);
  };
}

// Written when a person moves or closes the order itself.
const MOVED = ['Ready for Delivery', 'Order Delivered', 'Order Completed', 'Order Cancelled', 'Status Force-Updated'];
/** Someone has worked on this order in the CRM, or closed it, so a sheet must not replace it. */
const workStarted = (order) => (order.timeline || []).some((t) => t.by && MOVED.includes(t.event)) || order.lineItems.some((i) => {
  const d = i.designerWorkflow || {};
  return d.startedAt || (d.statusHistory || []).some((h) => h.changedBy && h.status !== 'Assigned') || (i.serviceFiles || []).length
    || (i.productionWorkflow?.auditLogs || []).length || (i.serviceWorkflow?.auditLogs || []).length;
});

const readOrders = (rawRows, importerId) => groupRows(rawRows).map((rows) => buildOrder(rows, importerId));

module.exports = { readOrders, employeeFinder, readDate, workStarted };
