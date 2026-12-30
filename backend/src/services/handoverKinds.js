/**
 * Every kind of work a person can own, where the owner is stored, and what counts as unfinished.
 * The handover service moves all of them the same way, so a new kind is one entry here.
 */
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const Lead = require('../domains/telecrm/models/lead.model');
const LeadFollowup = require('../domains/telecrm/models/leadFollowup.model');
const Prospect = require('../domains/sales/prospects/prospect.model');
const Followup = require('../domains/sales/followups/followup.model');
const Quotation = require('../domains/sales/quotations/quotation.model');
const Appointment = require('../domains/sales/appointments/appointment.model');
const Client = require('../domains/sales/client.model');
const Visit = require('../domains/field/visits/visit.model');
const Conversation = require('../domains/whatsapp/conversation.model');
const Task = require('../domains/sales/task.model');
const User = require('../domains/users/user.model');
const Team = require('../domains/hr/team.model');
const CampaignRule = require('../domains/telecrm/models/campaignRule.model');
const TeleCampaign = require('../domains/telecrm/models/teleCampaign.model');
const Issue = require('../domains/support/issue.model');

const LIVE = { isDeleted: { $ne: true } };
const DESIGN_DONE = ['Completed', 'Client-Design Approved'];
const PRINT_DONE = ['Completed', 'Production Completed', 'Ready For Service'];
const ORDER_CLOSED = ['Completed', 'Cancelled', 'Canceled'];
const APPT_OPEN = ['PENDING', 'SCHEDULED', 'RESCHEDULED', 'IN_PROGRESS', 'FOLLOWUP_REQUIRED', 'CLIENT_NOT_AVAILABLE'];
const VISIT_DONE = ['Completed', 'Cancelled', 'Canceled', 'Converted'];

const oid = (v) => new mongoose.Types.ObjectId(String(v));
const str = (v) => (v ? String(v._id || v) : null);
const tail = (phone) => { const d = String(phone || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? `p:${d}` : null; };
const rupees = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

const who = (d, phone, company, name) => ({ client: tail(phone) || `r:${d._id}`, clientName: String(company || name || 'No name').slice(0, 120) });
const ofOrder = (o) => who(o, o.clientSnapshot?.phone, o.clientSnapshot?.company, o.clientSnapshot?.name);
const ofProspect = (d) => { const p = d.prospect || d; return who(p, p.phone, p.company, p.name); };
const ORDER_FIELDS = 'orderNumber status balanceDue grandTotal deliveryDate clientSnapshot.name clientSnapshot.company clientSnapshot.phone salesExec handledBy';
const orderOpen = { $or: [{ status: { $nin: ORDER_CLOSED } }, { status: 'Completed', balanceDue: { $gt: 0 } }] };
const orderDetail = (o) => [String(o.status || '').replace(/_/g, ' '), o.balanceDue > 0 && !['Cancelled', 'Canceled'].includes(o.status) ? `${rupees(o.balanceDue)} due` : ''].filter(Boolean).join(', ');
const orderSeller = (id) => ({ $or: [{ salesExec: oid(id), handledBy: null }, { handledBy: oid(id) }] });

/** A person's slot on one order line, e.g. the fitter of one sign board. */
const lineKind = (kind, lane, title, path, open) => ({
  kind, lane, title, model: Order, line: path,
  mine: (id) => ({ ...LIVE, status: { $nin: ORDER_CLOSED }, [`lineItems.${path}`]: oid(id) }),
  select: `${ORDER_FIELDS} lineItems.description lineItems.deliveryDate lineItems.${path.split('.')[0]}`,
  open,
  row: (o, item) => ({ ...ofOrder(o), label: item.description || 'Job', detail: `${o.orderNumber || 'Order'}, ${item[path.split('.')[0]]?.status || 'not started'}`, dueAt: item.deliveryDate || o.deliveryDate || null }),
});
const roleKind = (kind, title, path) => ({
  kind, lane: 'ROLE', title, model: Order, path,
  mine: (id) => ({ ...LIVE, status: { $nin: ORDER_CLOSED }, [path]: oid(id) }), select: ORDER_FIELDS,
  row: (o) => ({ ...ofOrder(o), label: o.orderNumber || 'Order', detail: orderDetail(o), dueAt: o.deliveryDate }),
});

/** A set-up slot: a team they run, people who report to them. Goes straight to the manager. */
const setupKind = (kind, title, model, path, extra = {}, name = (d) => d.name) => ({
  kind, lane: 'ROLE', title, model, path, setup: true,
  mine: (id) => ({ ...LIVE, ...extra, [path]: oid(id) }), select: `name role ${path}`,
  row: (d) => ({ client: `r:${d._id}`, clientName: name(d) || title, label: title }),
});

const KINDS = [
  {
    kind: 'LEAD', lane: 'SALES', title: 'Leads', model: Lead, path: 'assignedEmployee',
    mine: (id) => ({ ...LIVE, assignedEmployee: oid(id), currentStatus: { $nin: ['Converted', 'Lost', 'Not Interested'] } }),
    select: 'leadNumber companyName contactPerson phone currentStatus priority',
    // `urgent`: has no date but cannot wait: a lead nobody has called, a client waiting for a reply.
    row: (d) => ({ ...who(d, d.phone, d.companyName, d.contactPerson), urgent: d.currentStatus === 'New', label: d.contactPerson || d.leadNumber, detail: [d.currentStatus, d.priority].filter(Boolean).join(', ') }),
    set: { assignedDate: () => new Date(), lockedBy: () => null, lockedUntil: () => null },
    push: (from, to) => ({ transferHistory: { fromUser: from._id, toUser: to?._id, transferredAt: new Date(), reason: 'Handover' } }),
  },
  {
    kind: 'LEAD_FOLLOWUP', lane: 'SALES', title: 'Call-backs', model: LeadFollowup, path: 'userId',
    mine: (id) => ({ userId: oid(id), status: { $in: ['Pending', 'Overdue'] } }),
    populate: ['leadId', 'contactPerson companyName phone'], select: 'leadId scheduledAt type status',
    row: (d) => ({ ...who(d.leadId || d, d.leadId?.phone, d.leadId?.companyName, d.leadId?.contactPerson), label: `${d.type || 'Call'} back`, detail: d.status, dueAt: d.scheduledAt }),
    set: { userName: (to) => to?.name || '' },
  },
  {
    kind: 'PROSPECT', lane: 'SALES', title: 'Prospects', model: Prospect, path: 'assignedTo',
    mine: (id) => ({ ...LIVE, stage: { $nin: ['Won', 'Lost'] }, $or: [{ assignedTo: oid(id) }, { assignedTo: null, createdBy: oid(id) }] }),
    select: 'name company phone stage priority nextFollowUpDate assignedTo',
    row: (d) => ({ ...ofProspect(d), label: d.name, detail: [d.stage, d.priority].filter(Boolean).join(', '), dueAt: d.nextFollowUpDate }),
  },
  {
    // Finished prospects move too: that is where repeat business comes from.
    kind: 'PAST_PROSPECT', lane: 'SALES', past: true, title: 'Past prospects', model: Prospect, path: 'assignedTo',
    mine: (id) => ({ ...LIVE, stage: { $in: ['Won', 'Lost'] }, assignedTo: oid(id) }),
    select: 'name company phone stage assignedTo',
    row: (d) => ({ ...ofProspect(d), label: d.name, detail: d.stage }),
  },
  {
    // Follow-ups already missed stay on the record of the person who missed them;
    // the new owner sees the client as due through the prospect itself.
    kind: 'FOLLOWUP', lane: 'SALES', title: 'Follow-ups', model: Followup, path: 'performedBy',
    mine: (id) => ({ ...LIVE, performedBy: oid(id), status: { $in: ['Scheduled', 'Rescheduled'] }, scheduledAt: { $gte: new Date() } }),
    populate: ['prospect', 'name company phone'], select: 'prospect type status scheduledAt',
    row: (d) => ({ ...ofProspect(d), label: d.type, detail: d.status, dueAt: d.scheduledAt }),
  },
  {
    kind: 'QUOTATION', lane: 'SALES', title: 'Quotations', model: Quotation, path: 'handledBy', first: 'executive',
    mine: (id) => ({ ...LIVE, status: { $in: ['Draft', 'Sent', 'Viewed', 'Approved'] }, $or: [{ executive: oid(id), handledBy: null }, { handledBy: oid(id) }] }),
    populate: ['prospect', 'name company phone'], select: 'quotationId status totalAmount prospect handledBy',
    row: (d) => ({ ...ofProspect(d), label: d.quotationId || 'Quotation', detail: `${d.status}, ${rupees(d.totalAmount)}` }),
  },
  {
    kind: 'ORDER', lane: 'SALES', title: 'Orders', model: Order, path: 'handledBy', first: 'salesExec',
    mine: (id) => ({ ...LIVE, $and: [orderSeller(id), orderOpen] }), select: ORDER_FIELDS,
    row: (o) => ({ ...ofOrder(o), label: o.orderNumber || 'Order', detail: orderDetail(o), dueAt: ORDER_CLOSED.includes(o.status) ? null : o.deliveryDate }),
  },
  {
    kind: 'PAST_ORDER', lane: 'SALES', past: true, title: 'Finished orders', model: Order, path: 'handledBy', first: 'salesExec',
    mine: (id) => ({ ...LIVE, $and: [orderSeller(id), { status: { $in: ORDER_CLOSED } }], $nor: [{ status: 'Completed', balanceDue: { $gt: 0 } }] }), select: ORDER_FIELDS,
    row: (o) => ({ ...ofOrder(o), label: o.orderNumber || 'Order', detail: orderDetail(o) }),
  },
  {
    kind: 'CLIENT', lane: 'SALES', past: true, title: 'Clients', model: Client, path: 'assignedTo',
    mine: (id) => ({ ...LIVE, assignedTo: oid(id) }), select: 'name company phone status assignedTo',
    row: (d) => ({ ...who(d, d.phone, d.company, d.name), label: d.name || d.company || 'Client', detail: d.status || '' }),
  },
  {
    kind: 'APPOINTMENT', lane: 'SALES', title: 'Appointments', model: Appointment, path: 'assignedTo',
    mine: (id) => ({ ...LIVE, status: { $in: APPT_OPEN }, assignedTo: oid(id) }), select: 'businessName contactPerson phone date time venue status prospect',
    row: (d) => ({ ...who(d, d.phone, d.businessName, d.contactPerson), label: `Meeting, ${d.time || ''}`.replace(/, $/, ''), detail: String(d.venue || '').slice(0, 80), dueAt: d.date }),
  },
  {
    // Meetings they booked: whoever goes there still goes, the new owner hears how it went.
    // Their own meetings count too, or they would turn into "booked by the leaver" once given away.
    kind: 'BOOKED_APPOINTMENT', lane: 'SALES', title: 'Meetings booked', model: Appointment, path: 'handledBy', first: 'createdBy',
    mine: (id) => ({ ...LIVE, status: { $in: APPT_OPEN }, $or: [{ createdBy: oid(id), handledBy: null }, { handledBy: oid(id) }] }),
    select: 'businessName contactPerson phone date time venue status handledBy',
    row: (d) => ({ ...who(d, d.phone, d.businessName, d.contactPerson), label: `Meeting booked, ${d.time || ''}`.replace(/, $/, ''), detail: String(d.venue || '').slice(0, 80), dueAt: d.date }),
  },
  {
    kind: 'VISIT', lane: 'SALES', title: 'Field visits', model: Visit, path: 'assignedTo',
    mine: (id) => ({ ...LIVE, assignedTo: oid(id), status: { $nin: VISIT_DONE } }), select: 'title businessName clientName phone scheduledDate status site location',
    row: (d) => ({ ...who(d, d.phone, d.businessName, d.clientName || d.title), label: d.title || 'Visit', detail: d.location || d.site || d.status || '', dueAt: d.scheduledDate }),
  },
  {
    kind: 'CHAT', lane: 'SALES', title: 'WhatsApp chats', model: Conversation, path: 'assignedTo',
    mine: (id) => ({ assignedTo: oid(id) }), select: 'name phone needsReply lastInboundAt',
    row: (d) => ({ ...who(d, d.phone, d.name, d.phone), urgent: !!d.needsReply, label: 'WhatsApp chat', detail: d.needsReply ? 'Waiting for a reply' : '' }),
  },
  {
    // Design jobs wait without a designer until someone is picked, as new jobs do.
    kind: 'DESIGN', lane: 'DESIGN', title: 'Design jobs', model: Order, line: 'designerWorkflow.assignedDesigners', design: true,
    mine: (id) => ({ ...LIVE, status: { $nin: ORDER_CLOSED }, $or: [{ 'lineItems.designerWorkflow.assignedDesigners.userId': oid(id) }, { designAssignedTo: oid(id) }] }),
    select: `${ORDER_FIELDS} designAssignedTo lineItems.description lineItems.deliveryDate lineItems.designerWorkflow.currentStatus lineItems.designerWorkflow.assignedDesigners`,
    open: (item) => !!item.designerWorkflow && !DESIGN_DONE.includes(item.designerWorkflow.currentStatus),
    row: (o, item) => ({ ...ofOrder(o), label: item.description || 'Design', detail: `${o.orderNumber || 'Order'}, ${item.designerWorkflow?.currentStatus || 'Assigned'}`, dueAt: item.deliveryDate || o.deliveryDate || null }),
  },
  lineKind('PRINT', 'PRODUCTION', 'Production jobs', 'productionWorkflow.productionExecutiveId', (i) => !PRINT_DONE.includes(i.productionWorkflow?.status)),
  lineKind('SERVICE', 'SERVICE', 'Service jobs', 'serviceWorkflow.serviceExecutiveId', (i) => i.serviceWorkflow?.status !== 'Service Completed'),
  { ...lineKind('PRINT_LEAD', 'ROLE', 'Production jobs managed', 'productionWorkflow.productionManagerId', (i) => !PRINT_DONE.includes(i.productionWorkflow?.status)) },
  { ...lineKind('SERVICE_LEAD', 'ROLE', 'Service jobs managed', 'serviceWorkflow.serviceManagerId', (i) => i.serviceWorkflow?.status !== 'Service Completed') },
  roleKind('ORDER_SALES_MANAGER', 'Orders managed (sales)', 'salesManager'),
  roleKind('ORDER_OPS_MANAGER', 'Orders managed (operations)', 'operationsManager'),
  roleKind('ORDER_SERVICE_MANAGER', 'Orders managed (service)', 'serviceManager'),
  { ...roleKind('ORDER_OPS', 'Operations orders', 'operationsExec'), lane: 'OPERATIONS' },
  {
    kind: 'TASK', lane: 'OTHER', title: 'Tasks', model: Task, path: 'assignedTo',
    mine: (id) => ({ ...LIVE, assignedTo: oid(id), status: { $ne: 'Done' } }), select: 'title status priority dueDate',
    row: (d) => ({ client: `r:${d._id}`, clientName: d.title, label: 'Task', detail: [d.status, d.priority].filter(Boolean).join(', '), dueAt: d.dueDate }),
  },
  {
    kind: 'ISSUE', lane: 'OTHER', title: 'Reported problems', model: Issue, path: 'assignedTo',
    mine: (id) => ({ assignedTo: oid(id), status: { $in: ['Open', 'In progress'] } }), select: 'number subject status priority',
    row: (d) => ({ client: `r:${d._id}`, clientName: d.subject, label: d.number || 'Problem', detail: [d.status, d.priority].filter(Boolean).join(', ') }),
  },
  setupKind('REPORT', 'People reporting to them', User, 'reportingManager', { status: { $ne: 'INACTIVE' } }),
  setupKind('TEAM', 'Teams managed', Team, 'manager'),
  setupKind('TEAM_LEADER', 'Teams led', Team, 'teamLeader'),
  setupKind('CAMPAIGN', 'Calling campaigns', TeleCampaign, 'campaignManager', { status: { $ne: 'Completed' } }),
  setupKind('LEAD_RULE', 'Lead rules', CampaignRule, 'assignToUser'),
  setupKind('LEAD_RULE_BACKUP', 'Lead rules (backup)', CampaignRule, 'fallbackUser'),
];

const at = (doc, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), doc);

/** Who has one line now. For design: the designers, or the designer of the whole order. */
const designersOf = (order, item) => {
  const own = (item.designerWorkflow?.assignedDesigners || []).map((d) => str(d.userId));
  return own.length ? own : [str(order.designAssignedTo)].filter(Boolean);
};

/** Unfinished work of one person, one row per piece. */
async function workOf(kind, id) {
  let q = kind.model.find(kind.mine(id)).select(kind.select);
  if (kind.populate) q = q.populate({ path: kind.populate[0], select: kind.populate[1], options: { includeDeleted: true } });
  const docs = await q.lean();
  const rows = [];
  for (const d of docs) {
    if (!kind.line) { rows.push({ record: d._id, line: null, wasEmpty: !!(kind.first || kind.kind === 'PROSPECT') && !at(d, kind.path), ...kind.row(d) }); continue; }
    (d.lineItems || []).forEach((item, i) => {
      const has = kind.design ? designersOf(d, item).includes(String(id)) : str(at(item, kind.line)) === String(id);
      if (has && kind.open(item)) rows.push({ record: d._id, line: i, wasEmpty: false, ...kind.row(d, item) });
    });
  }
  return rows;
}

/** Who holds these pieces right now: 'record:line' -> user id, null when nobody, missing when the record is gone. */
async function holdersOf(kind, items) {
  const fields = kind.design ? 'designAssignedTo lineItems.designerWorkflow.assignedDesigners' : kind.line ? `lineItems.${kind.line}` : kind.path;
  const docs = await kind.model.find({ _id: { $in: [...new Set(items.map((i) => String(i.record)))] }, ...LIVE }).select(fields).lean();
  const by = new Map(docs.map((d) => [String(d._id), d]));
  const out = new Map();
  for (const it of items) {
    const d = by.get(String(it.record));
    if (!d) continue;
    const item = it.line == null ? null : d.lineItems?.[it.line];
    out.set(`${it.record}:${it.line ?? ''}`, kind.design ? (item ? designersOf(d, item) : []) : [str(it.line == null ? at(d, kind.path) : at(item || {}, kind.line))].filter(Boolean));
  }
  return out;
}

module.exports = { KINDS, byKind: Object.fromEntries(KINDS.map((k) => [k.kind, k])), workOf, holdersOf, ORDER_CLOSED, orderOpen };
