/**
 * clientHistory.service — everything the company has done with one client, found by mobile number:
 * tele-sales lead (calls, remarks, follow-ups), prospect, sales follow-ups, appointments,
 * quotations, orders and payments, merged into one newest-first history plus money totals.
 *
 * Visibility: full-access roles see any client. Everyone else sees a client only when someone
 * they can see (themselves, their team, or a branch head's branch) owns or created one of that client's records.
 */
const Client = require('./client.model');
const Prospect = require('./prospects/prospect.model');
const Followup = require('./followups/followup.model');
const Appointment = require('./appointments/appointment.model');
const Quotation = require('./quotations/quotation.model');
const Order = require('../orders/order.model');
const orderPeople = require('../../services/orderPeople.service');
const Payment = require('../payments/payment.model');
const Lead = require('../telecrm/models/lead.model');
const LeadCall = require('../telecrm/models/leadCall.model');
const { connected: isConnected, talk: talkOf, tenDigits } = require('../telecrm/services/callRules');
const LeadFollowup = require('../telecrm/models/leadFollowup.model');
const { getClientUserIds } = require('../../utils/team.helper');
const { isHeld } = require('../../services/orderAttention');
const { recordOf } = require('../../services/clientRisk.service');

const LIVE = { isDeleted: { $ne: true } };
// Who handled a record, people who have left included: their clients still belong to the team and branch.
const staff = (path) => ({ path, select: 'name', match: { isDeleted: { $in: [true, false, null] } }, options: { includeDeleted: true } });
const idOf = (v) => (v && (v._id || v)) ? String(v._id || v) : null;
const nameOf = (v) => (v && typeof v === 'object' ? v.name : null) || null;
const num = (v) => Number(v) || 0;

/** Last 10 digits, so +91 / 0 / spaces don't matter. */
function last10(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : null;
}

async function getClientHistory(rawPhone, user) {
  const phone = last10(rawPhone);
  if (!phone) return { status: 400, message: 'That is not a valid mobile number.' };
  const re = new RegExp(`${phone}$`);
  // Phones are sometimes stored with spaces or dashes; match the digits loosely too.
  const loose = new RegExp(phone.split('').join('\\D*') + '$');
  const phoneOr = (field) => ({ $or: [{ [field]: re }, { [field]: loose }] });

  const [clients, prospects, leads, apptsByPhone, ordersByPhone] = await Promise.all([
    Client.find({ ...LIVE, ...phoneOr('phone') }).lean(),
    Prospect.find({ ...LIVE, $or: [phoneOr('phone'), phoneOr('alternateMobile')] }).populate(staff('assignedTo')).populate(staff('createdBy')).lean(),
    Lead.find({ ...LIVE, ...phoneOr('phone') }).populate(staff('assignedEmployee')).populate(staff('createdBy')).lean(),
    Appointment.find({ ...LIVE, ...phoneOr('phone') }).populate(staff('assignedTo')).populate(staff('createdBy')).lean(),
    Order.find({ ...LIVE, ...phoneOr('clientSnapshot.phone') }).populate(staff('salesExec')).populate(staff('handledBy')).lean(),
  ]);

  const prospectIds = prospects.map((p) => p._id);
  const clientIds = clients.map((c) => c._id);
  const leadIds = leads.map((l) => l._id);

  const [moreOrders, moreAppts, quotations, followups, calls, leadFollowups] = await Promise.all([
    Order.find({ ...LIVE, $or: [{ prospect: { $in: prospectIds } }, { client: { $in: clientIds } }] }).populate(staff('salesExec')).populate(staff('handledBy')).lean(),
    Appointment.find({ ...LIVE, prospect: { $in: prospectIds } }).populate(staff('assignedTo')).populate(staff('createdBy')).lean(),
    Quotation.find({ ...LIVE, prospect: { $in: prospectIds } }).populate(staff('executive')).lean(),
    Followup.find({ ...LIVE, $or: [{ prospect: { $in: prospectIds } }, { client: { $in: clientIds } }] }).populate('performedBy', 'name').lean(),
    LeadCall.find({ $or: [{ leadId: { $in: leadIds } }, { prospectId: { $in: prospectIds } }, ...(tenDigits(phone) ? [{ phone10: tenDigits(phone) }] : [])] }).lean(),
    LeadFollowup.find({ leadId: { $in: leadIds } }).lean(),
  ]);

  const uniq = (arr) => [...new Map(arr.map((x) => [String(x._id), x])).values()];
  const orders = uniq([...ordersByPhone, ...moreOrders]);
  const appointments = uniq([...apptsByPhone, ...moreAppts]);
  const payments = orders.length
    ? await Payment.find({ ...LIVE, order: { $in: orders.map((o) => o._id) } }).populate('collectedBy', 'name').populate('order', 'orderNumber').lean()
    : [];

  const found = clients.length + prospects.length + leads.length + orders.length + appointments.length;
  if (!found) return { status: 404, message: 'No records for this number yet.' };

  // ── Who may see this client ────────────────────────────────────────────
  const ids = await getClientUserIds(user);
  if (ids) {
    const mine = new Set(ids.map(String));
    const owners = [
      ...prospects.flatMap((p) => [idOf(p.assignedTo), idOf(p.createdBy)]),
      ...leads.flatMap((l) => [idOf(l.assignedEmployee), idOf(l.createdBy)]),
      ...orders.flatMap((o) => [idOf(o.salesExec), idOf(o.handledBy), idOf(o.createdBy)]),
      ...appointments.flatMap((a) => [idOf(a.assignedTo), idOf(a.createdBy)]),
      ...quotations.flatMap((q) => [idOf(q.executive), idOf(q.createdBy)]),
    ].filter(Boolean);
    if (!owners.some((o) => mine.has(o))) return { status: 404, message: 'No records for this number yet.' };
  }

  // ── Profile: newest details win ────────────────────────────────────────
  const byNewest = (a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
  const p0 = [...prospects].sort(byNewest)[0];
  const l0 = [...leads].sort(byNewest)[0];
  const o0 = [...orders].sort(byNewest)[0];
  const c0 = clients[0];
  const snap = o0?.clientSnapshot || {};
  const pick = (...vals) => vals.find((v) => v != null && String(v).trim() !== '') ?? null;
  const firstSeen = [...prospects.map((p) => p.createdDate || p.createdAt), ...leads.map((l) => l.createdAt), ...orders.map((o) => o.createdAt), ...clients.map((c) => c.createdAt)]
    .filter(Boolean).map((d) => new Date(d)).sort((a, b) => a - b)[0] || null;

  // The person to call about this client today, and whether they still work here.
  const ownerId = [p0?.assignedTo, l0?.assignedEmployee, o0?.handledBy, o0?.salesExec].filter((u) => nameOf(u)).map(idOf)[0];
  const ownerInfo = ownerId ? (await orderPeople.describe([ownerId])).get(ownerId) || null : null;

  const profile = {
    phone,
    name: pick(p0?.name, snap.name, l0?.contactPerson, c0?.name),
    company: pick(p0?.company, snap.company, l0?.companyName, c0?.company),
    email: pick(p0?.email, snap.email, l0?.email, c0?.email),
    alternatePhone: pick(p0?.alternateMobile, snap.alternateMobile, l0?.alternatePhone),
    city: pick(p0?.address?.city, snap.address?.city, l0?.city, c0?.city),
    gst: pick(p0?.gstNumber, snap.gstin, c0?.gstNumber),
    owner: pick(nameOf(p0?.assignedTo), nameOf(l0?.assignedEmployee), nameOf(o0?.handledBy), nameOf(o0?.salesExec)),
    ownerInfo,
    stage: p0?.stage || null,
    leadStatus: l0?.currentStatus || null,
    interestLevel: l0?.interestLevel || null,
    requirement: (p0?.requirement && (p0.requirement.service || p0.requirement.budget)) ? p0.requirement : (l0?.requirement?.type ? l0.requirement : null),
    source: pick(p0?.source, l0?.source),
    firstSeen,
    isClient: orders.some((o) => o.status !== 'Cancelled' && o.status !== 'Draft'),
    prospectId: p0?._id || null,
    leadId: l0?._id || null,
  };

  // ── Money ──────────────────────────────────────────────────────────────
  const liveOrders = orders.filter((o) => !['Cancelled', 'Draft'].includes(o.status) && !isHeld(o));
  const ordered = liveOrders.reduce((s, o) => s + num(o.grandTotal), 0);
  const paid = payments.filter((p) => p.status === 'Verified').reduce((s, p) => s + num(p.amount), 0);
  const settled = liveOrders.reduce((s, o) => s + num(o.settledAmount), 0);
  const record = recordOf(orders);
  const awaiting = payments.filter((p) => p.status === 'Pending').reduce((s, p) => s + num(p.amount), 0);
  const quoted = quotations.reduce((s, q) => s + num(q.totalAmount || q.subtotal), 0);
  // An order brought in from a sheet has its received money on the order, without a payment entry.
  const money = { ordered, paid: Math.max(paid, record.received), awaiting, due: record.pending, settled, quoted, orders: liveOrders.length, quotations: quotations.length };

  // ── One history, newest first ──────────────────────────────────────────
  const ev = [];
  const add = (e) => { if (e.at) ev.push(e); };

  leads.forEach((l) => {
    add({ kind: 'lead', at: l.createdAt, title: `Tele-sales lead ${l.leadNumber || ''}`.trim(), detail: [l.source, nameOf(l.assignedEmployee) && `assigned to ${nameOf(l.assignedEmployee)}`].filter(Boolean).join(' · ') });
    (l.timeline || []).filter((t) => t.type === 'REMARK').forEach((t) => add({ kind: 'remark', at: t.timestamp, title: 'Remark', note: t.description, by: t.performedByName }));
  });
  calls.forEach((c) => {
    const talked = talkOf(c);
    const connected = isConnected(c);
    const incoming = c.direction === 'Inbound';
    // A dialled call whose outcome was never saved: don't label it "Connected".
    const noOutcome = c.callStatus === 'Dialled' && !c.businessDisposition && !c.remarks;
    add({ kind: connected ? 'call' : 'missed', at: c.callStartTime || c.startTime || c.createdAt,
      title: noOutcome ? 'Call dialled' : incoming ? (connected ? 'Client called us' : 'Missed call from the client') : `Call · ${c.businessDisposition || c.callStatus || 'Called'}`,
      detail: noOutcome ? 'No outcome saved' : connected ? (talked ? `Talked ${Math.floor(talked / 60)}m ${talked % 60}s` : 'Connected') : 'Not connected', note: c.note || c.remarks, by: c.callerName });
  });
  leadFollowups.forEach((f) => add({ kind: 'followup', at: f.scheduledAt, title: `${f.type && f.type !== 'Call' ? f.type : 'Follow-up'} · ${f.status || 'Pending'}`, note: f.remarks, by: f.userName, upcoming: f.status === 'Pending' && new Date(f.scheduledAt) > new Date() }));
  prospects.forEach((p) => add({ kind: 'prospect', at: p.createdDate || p.createdAt, title: 'Became a prospect', detail: [p.source, p.stage && `stage ${p.stage}`].filter(Boolean).join(' · '), note: p.remarks, by: nameOf(p.createdBy) }));
  followups.forEach((f) => add({ kind: 'followup', at: f.completedAt || f.scheduledAt || f.createdAt, title: `${f.type || 'Follow-up'} · ${f.status || 'Scheduled'}`, detail: f.nextAction, note: f.notes, by: nameOf(f.performedBy), upcoming: f.status === 'Scheduled' && new Date(f.scheduledAt) > new Date() }));
  appointments.forEach((a) => add({ kind: 'meeting', at: a.date || a.createdAt, title: `${a.type || 'Appointment'} · ${String(a.status || 'Scheduled').replace(/_/g, ' ').toLowerCase()}`, detail: [a.time, a.venue].filter(Boolean).join(' · '), note: a.closingRemark || a.assigneeRemark || a.remark, by: nameOf(a.assignedTo) || nameOf(a.createdBy) }));
  quotations.forEach((q) => add({ kind: 'quote', at: q.sentAt || q.createdAt, title: `Quotation ${q.quotationId || ''} · ${q.status || 'Draft'}`.replace('  ', ' '), amount: num(q.totalAmount || q.subtotal), by: nameOf(q.executive) }));
  orders.forEach((o) => add({ kind: 'order', at: o.createdAt, title: `Order ${o.orderNumber || ''} · ${String(o.status || '').replace(/_/g, ' ')}`, amount: num(o.grandTotal), detail: (o.lineItems || []).slice(0, 3).map((i) => i.description).filter(Boolean).join(', '), by: nameOf(o.salesExec), ref: String(o._id) }));
  payments.forEach((p) => add({ kind: 'payment', at: p.collectedAt || p.createdAt, title: `Payment ${p.status === 'Verified' ? 'received' : p.status === 'Rejected' ? 'rejected' : 'awaiting check'}`, amount: num(p.amount), detail: [p.method, p.type, p.order?.orderNumber && `order ${p.order.orderNumber}`].filter(Boolean).join(' · '), by: nameOf(p.collectedBy), status: p.status }));

  ev.sort((a, b) => new Date(b.at) - new Date(a.at));

  const orderRows = orders.sort(byNewest).map((o) => {
    const got = num(o.totalPaid);
    return { _id: o._id, orderNumber: o.orderNumber, date: o.createdAt, status: o.status, total: num(o.grandTotal), paid: got, due: Math.max(0, num(o.grandTotal) - got - num(o.settledAmount)), settled: num(o.settledAmount), held: isHeld(o), items: (o.lineItems || []).length };
  });

  await orderPeople.attach(orderRows);

  return { status: 200, data: { profile, money, record, history: ev.slice(0, 300), orders: orderRows, counts: { calls: calls.length, followups: followups.length + leadFollowups.length, meetings: appointments.length, quotations: quotations.length, orders: orders.length, payments: payments.length } } };
}

module.exports = { getClientHistory, last10 };
