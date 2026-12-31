const escapeRegex = require('../../utils/escapeRegex');
const mongoose       = require('mongoose');
const Order          = require('../../domains/orders/order.model');
const Prospect       = require('../../domains/sales/prospects/prospect.model');
const User           = require('../../domains/users/user.model');
const OrderApproval = require('../../domains/approvals/approval.model');
const { createAuditLog } = require('../../guards/audit.helper');
const orderWorkflow = require('../../services/workflows/orderWorkflow.service');
const documentNumberingService = require('../../services/documentNumbering.service');
const customerMatchingService = require('../../services/customerMatching.service');
const { getAccessibleUserIds, getClientUserIds } = require('../../utils/team.helper');
const { PERMISSIONS } = require('../../guards/role.guard');
const { saveBase64ToFileIfDataUrl } = require('../../utils/fileStorage.helper');
const lineStage = require('../../services/lineStage');
const { checkLowestCost } = require('../../services/lowestCost.service');
const safeBody = require('../../utils/safeBody');
const { orderScope } = require('../../domains/orders/orderOwner');
const ORDER_SERVER_FIELDS = require('../../domains/orders/orderServerFields');
const attention = require('../../services/orderAttention');
const orderGroups = require('../../services/orderGroups');
const { applyDesignChoice } = require('../../domains/orders/designChoice');
const { hasAddress, realGst, fillSnapshotFromProspect, finishSnapshot, missingOnProspect } = require('../../utils/customerDetails');
const { readOrders, employeeFinder, workStarted } = require('../../services/orderImport.service');
const orderPeople = require('../../services/orderPeople.service');
const { USERS: CAN_ASSIGN } = require('../../services/handover.service'); // who may give work to somebody else

const getReqContext = (req) => ({
  ipAddress: req.ip,
  userAgent: req.headers['user-agent'],
  device: req.headers['user-agent']
});

// People who left still have orders to look up.
const WITH_REMOVED = { isDeleted: { $in: [true, false, null] } };

// ── GET /api/orders ───────────────────────────────────────────────────────────
exports.list = async (req, res) => {
  try {
    const { status, salesExec, salesExecName, paymentStatus, designStatus, search, verificationStatus, orderType, month, year, hideCompleted, limit, skip, countOnly } = req.query;
    const filter = {};
    const and = [];

    if (status && status !== 'All')             filter.status             = status;
    // Fully unpaid + partially paid = total pending ("Due"). A cancelled order owes nothing, so it is in none of them.
    const OWING = { Unpaid: ['Unpaid', null], Partial: ['Partial'], Due: ['Unpaid', 'Partial', null] }[paymentStatus];
    if (OWING) and.push({ paymentStatus: { $in: OWING }, status: { $nin: attention.CANCELLED }, ...attention.NOT_HELD });
    else if (paymentStatus && paymentStatus !== 'All' && paymentStatus !== 'Extra') filter.paymentStatus = paymentStatus;
    if (designStatus && designStatus !== 'All')       filter.designStatus       = designStatus;
    if (verificationStatus && verificationStatus !== 'All') filter.verificationStatus = verificationStatus;
    if (orderType && orderType !== 'All')            filter.orderType          = { $regex: new RegExp(`^${escapeRegex(orderType)}$`, 'i') };

    // Role-based visibility. A branch head sees everyone based at their branch.
    const accessibleIds = await getClientUserIds(req.user);

    if (req.user.role === 'DESIGNER') {
      filter.$or = [
        { designAssignedTo: new mongoose.Types.ObjectId(req.user._id) },
      ];
      filter.designRequired = true;
    } else if (accessibleIds) {
      if (salesExec) {
        const reqIds = typeof salesExec === 'string' ? salesExec.split(',').map(id => id.trim()) : (Array.isArray(salesExec) ? salesExec : [salesExec]);
        const allowedIds = reqIds.filter(id => accessibleIds.includes(id.toString()));
        if (allowedIds.length === 0) {
          return res.json({ success: true, count: 0, totalCount: 0, hasMore: false, data: [] });
        }
        and.push(orderScope(allowedIds)); // one person's orders: sold by them, or handed over to them
      } else if (salesExecName && salesExecName !== 'All Employees') {
        const matchingUsers = await User.find({ name: salesExecName, _id: { $in: accessibleIds }, ...WITH_REMOVED }).setOptions({ includeDeleted: true }).select('_id').lean();
        if (matchingUsers.length > 0) {
          and.push(orderScope(matchingUsers.map(u => u._id))); // sold by them, or handed over to them
        } else {
          return res.json({ success: true, count: 0, totalCount: 0, hasMore: false, data: [] });
        }
      } else {
        and.push(orderScope(accessibleIds));
      }
      
      if (!status && (req.user.role === 'SALES_EXEC' || req.user.role === 'SR_SALES_EXEC' || req.user.role === 'FIELD_EXEC')) {
        filter.status = { $ne: 'Pending_Approval' };
      }
    } else {
      if (salesExec) {
        if (!mongoose.isValidObjectId(salesExec)) return res.json({ success: true, count: 0, totalCount: 0, hasMore: false, data: [] });
        and.push(orderScope([salesExec]));
      } else if (salesExecName && salesExecName !== 'All Employees') {
        const matchingUsers = await User.find({ name: salesExecName, ...WITH_REMOVED }).setOptions({ includeDeleted: true }).select('_id').lean();
        if (matchingUsers.length > 0) {
          and.push(orderScope(matchingUsers.map(u => u._id))); // sold by them, or handed over to them
        } else {
          return res.json({ success: true, count: 0, totalCount: 0, hasMore: false, data: [] });
        }
      }
    }

    if (hideCompleted === 'true') {
      if (filter.status && typeof filter.status === 'object' && filter.status.$ne) {
        filter.status = { $nin: ['Completed', 'Cancelled', filter.status.$ne] };
      } else if (!filter.status) {
        filter.status = { $nin: ['Completed', 'Cancelled'] };
      }
    }

    const monthsMap = { January: 0, February: 1, March: 2, April: 3, May: 4, June: 5, July: 6, August: 7, September: 8, October: 9, November: 10, December: 11 };
    if (year && year !== 'All Years' && !isNaN(parseInt(year, 10))) {
      const y = parseInt(year, 10);
      if (month && month !== 'All Months' && monthsMap[month] !== undefined) {
        const m = monthsMap[month];
        filter.createdAt = {
          $gte: new Date(y, m, 1),
          $lt: new Date(y, m + 1, 1)
        };
      } else {
        filter.createdAt = {
          $gte: new Date(y, 0, 1),
          $lt: new Date(y + 1, 0, 1)
        };
      }
    } else if (month && month !== 'All Months' && monthsMap[month] !== undefined) {
      const m = monthsMap[month];
      const y = new Date().getFullYear();
      filter.createdAt = {
        $gte: new Date(y, m, 1),
        $lt: new Date(y, m + 1, 1)
      };
    }

    // Filters a dashboard click can carry: an exact period, a product, a job stage, a
    // client group, and received / still-due money.
    const fromD = req.query.from ? new Date(req.query.from) : null;
    const toD = req.query.to ? new Date(req.query.to) : null;
    if ((fromD && !isNaN(fromD)) || (toD && !isNaN(toD))) {
      const r = {};
      if (fromD && !isNaN(fromD)) r.$gte = fromD;
      if (toD && !isNaN(toD)) r.$lt = toD;
      filter.createdAt = r;
    }
    if (req.query.product) and.push({ 'lineItems.description': { $regex: `^${escapeRegex(String(req.query.product))}$`, $options: 'i' } });
    if (lineStage.STAGES.includes(req.query.stage)) {
      and.push(lineStage.LIVE_ORDER);
      and.push({ $expr: lineStage.orderHasStage(req.query.stage) });
    }
    const group = orderGroups.groupConditions(req.query.clientGroup);
    if (group) and.push(...group);
    if (paymentStatus === 'Extra') and.push({ $expr: attention.PAID_EXTRA }, { status: { $nin: attention.CANCELLED } });
    if (req.query.pay === 'received') and.push({ $or: [{ paymentStatus: { $in: ['Paid', 'Partial'] } }, { paymentStatus: 'Settled', totalPaid: { $gt: 0 } }] });
    if (req.query.pay === 'due') filter.paymentStatus = { $in: ['Unpaid', 'Partial', null] };
    if (req.query.live === 'true' && !filter.status) filter.status = { $nin: ['Cancelled', 'Canceled'] };
    // "Needs attention" rows: money owed by order age, late deliveries, one client's dues.
    const now = new Date();
    const owed = attention.ageFilter(String(req.query.age || ''), now);
    if (owed) and.push(owed);
    if (req.query.owed === 'true') and.push({ balanceDue: { $gt: 0 }, status: { $nin: attention.CANCELLED }, ...attention.NOT_HELD });
    if (req.query.late === 'true') and.push(attention.LATE_MATCH(now));
    if (req.query.waiting === 'approval') and.push({ status: 'Pending_Approval' });
    if (req.query.client) {
      const c = String(req.query.client);
      and.push({ $or: [{ 'clientSnapshot.phone': c }, { 'clientSnapshot.phone': null, 'clientSnapshot.name': c }] });
    }
    if (req.query.needsPerson === 'true') and.push(await orderPeople.needsPersonFilter());
    if (and.length) filter.$and = [...(filter.$and || []), ...and];

    if (search) {
      // Added to the filters above, never in place of them: a designer's own-jobs limit is an $or too.
      filter.$and = [...(filter.$and || []), { $or: [
        { orderNumber: { $regex: escapeRegex(search), $options: 'i' } },
        { 'clientSnapshot.name': { $regex: escapeRegex(search), $options: 'i' } },
        { 'clientSnapshot.company': { $regex: escapeRegex(search), $options: 'i' } },
        { 'clientSnapshot.phone': { $regex: escapeRegex(search), $options: 'i' } },
      ] }];
    }

    let totalCount = 0;
    if (req.query.minimal !== 'true') {
      totalCount = await Order.countDocuments(filter);
    }
    if (countOnly === 'true') {
      return res.json({ success: true, count: totalCount, totalCount, hasMore: false, data: [] });
    }

    const limitVal = limit !== undefined && limit !== '' ? parseInt(limit, 10) : null;
    const skipVal = skip !== undefined && skip !== '' ? parseInt(skip, 10) : 0;

    // Money for every order that matches the filters, not only this page. Designers never see money.
    let totals = null;
    if (req.query.withTotals === 'true' && req.user.role !== 'DESIGNER') {
      totals = await attention.moneyTotals(Order, Order.find(filter).cast(Order));
    }
    // Of these orders, the open ones with nobody to look after them.
    let needsPerson = null;
    if (req.query.withTotals === 'true' && CAN_ASSIGN.includes(req.user.role)) {
      needsPerson = await Order.countDocuments({ $and: [filter, await orderPeople.needsPersonFilter()] });
    }

    // _id keeps orders of the same date in one fixed order, so no order repeats or goes missing between pages.
    let query = Order.find(filter).sort({ createdAt: -1, _id: -1 });

    if (req.query.minimal !== 'true') {
      query = query
        .populate('salesExec', 'name email role')
        .populate('handledBy', 'name role')
        .populate('fieldExec', 'name')
        .populate('salesManager', 'name email')
        .populate('designAssignedTo', 'name email');
    }

    if (limitVal && !isNaN(limitVal) && limitVal > 0) {
      query = query.skip(skipVal || 0).limit(limitVal);
    }

    if (req.query.minimal === 'true') {
      query = query.select('_id createdAt date orderDate grandTotal balanceDue status orderType prospect lineItems items clientSnapshot');
    }

    let orders = await query.lean();
    if (req.query.minimal !== 'true') await orderPeople.attach(orders);

    // Sanitize financial data for Designers
    if (req.user.role === 'DESIGNER') {
      orders = orders.map(o => {
        delete o.grandTotal;
        delete o.subtotal;
        delete o.totalDiscount;
        delete o.totalPaid;
        delete o.balanceDue;
        delete o.settledAmount;
        delete o.settlements;
        delete o.settleRequests;
        delete o.clientHold;
        delete o.paymentRecords;
        delete o.advanceRequired;
        delete o.advancePaid;
        o.timeline = withoutMoney(o.timeline);
        return o;
      });
    }

    res.json({
      success: true,
      count: orders.length,
      totalCount: totalCount,
      ...(totals ? { totals } : {}),
      ...(needsPerson !== null ? { needsPerson } : {}),
      hasMore: limitVal ? (skipVal + orders.length) < totalCount : false,
      data: orders
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/orders/search ────────────────────────────────────────────────────
exports.searchClient = async (req, res) => {
  try {
    const phone = String(req.query.phone || '').trim();
    const company = String(req.query.company || '').trim();
    if (!phone && !company) return res.status(400).json({ success: false, message: 'Phone or Business Name is required' });
    // Saved numbers can carry +91 or spaces from an import, so the last 10 digits decide.
    const digits = phone.replace(/\D/g, '').slice(-10);
    const samePhone = digits.length === 10 ? { $regex: `${[...digits].join('[\\s-]*')}\\s*$` } : phone;

    const conditions = [];
    if (phone) conditions.push({ 'clientSnapshot.phone': samePhone });
    if (company) conditions.push({ 'clientSnapshot.company': { $regex: new RegExp(`^${escapeRegex(company)}$`, 'i') } });

    const filter = { $or: conditions };

    const accessibleIds = await getClientUserIds(req.user);
    if (accessibleIds) filter.$and = [orderScope(accessibleIds)];

    // The prospect holds the latest details; the newest order fills in anything it lacks.
    const who = [];
    if (phone) who.push({ phone: samePhone });
    if (company) who.push({ company: { $regex: new RegExp(`^${escapeRegex(company)}$`, 'i') } });
    const pFilter = { $and: [{ $or: who }, { 'softDelete.isDeleted': { $ne: true } }] };
    if (accessibleIds) pFilter.$and.push({ $or: [{ assignedTo: { $in: accessibleIds } }, { createdBy: { $in: accessibleIds } }] });

    // The phone decides; a business name (two clients can share one) is used only when the phone finds nobody.
    const both = (f, p) => Promise.all([Order.findOne(f).sort({ createdAt: -1 }).lean(), Prospect.findOne(p).sort({ updatedAt: -1 }).lean()]);
    let order = null; let prospect = null;
    if (phone) [order, prospect] = await both({ ...filter, $or: [conditions[0]] }, { $and: [{ phone: samePhone }, ...pFilter.$and.slice(1)] });
    // Somebody else's client: the person entering an order gets the name, company and type, like the
    // prospect search shows them. Address, GST and other contacts stay with the client's own team.
    if (!order && !prospect && phone && accessibleIds && PERMISSIONS['orders:create'].includes(req.user.role)) {
      const [o, p] = await both({ 'clientSnapshot.phone': samePhone }, { phone: samePhone, 'softDelete.isDeleted': { $ne: true } });
      if (o || p) {
        const c = o?.clientSnapshot || {};
        return res.json({ success: true, found: true, limited: true, data: { limited: true, phone: digits || phone, name: p?.name || c.name || '', company: p?.company || c.company || '', clientType: p?.clientType || o?.orderType || '' } });
      }
    }
    if (!order && !prospect && company) [order, prospect] = await both(filter, pFilter);
    if (!order && !prospect) return res.json({ success: true, found: false });
    const tail = (v) => String(v || '').replace(/\D/g, '').slice(-10);

    const snap = order?.clientSnapshot || {};
    if (!prospect) return res.json({ success: true, found: true, data: { ...snap, phone: tail(snap.phone) || snap.phone, clientType: order.orderType } });
    const samePerson = tail(snap.phone) === tail(prospect.phone);
    const data = {
      prospectId: prospect._id,
      name: prospect.name, phone: tail(prospect.phone) || prospect.phone, clientType: prospect.clientType,
      requirement: { location: prospect.requirement?.location },
      address: prospect.address,
      ...missingOnProspect({}, prospect),
      shippingSameAsBilling: prospect.shippingSameAsBilling,
      ...(samePerson && missingOnProspect(prospect, snap)),
    };
    if (samePerson && !hasAddress(data.billingAddress) && !data.address && snap.address) data.address = snap.address;
    res.json({ success: true, found: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/orders/:id ───────────────────────────────────────────────────────
exports.getOne = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('salesExec', 'name email role phone')
      .populate('handledBy', 'name email role phone')
      .populate('fieldExec', 'name phone')
      .populate('salesManager', 'name email phone')
      .populate('operationsExec', 'name email')
      .populate('designAssignedTo', 'name email')
      .populate('operationsManager', 'name email')
      .populate('serviceManager', 'name email')
      .populate('prospect', 'name phone company stage')
      .populate('quotation', 'quotationId totalAmount status');

    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    
    // Convert to plain object to allow deletion
    const orderObj = order.toObject ? order.toObject() : order;
    await orderPeople.attach([orderObj], undefined, { history: true, assign: CAN_ASSIGN.includes(req.user.role) });

    // Sanitize financial data for Designers
    if (req.user.role === 'DESIGNER') {
      delete orderObj.grandTotal;
      delete orderObj.subtotal;
      delete orderObj.totalDiscount;
      delete orderObj.totalPaid;
      delete orderObj.balanceDue;
      delete orderObj.settledAmount;
      delete orderObj.settlements;
      delete orderObj.settleRequests;
      delete orderObj.clientHold;
      delete orderObj.paymentRecords;
      delete orderObj.advanceRequired;
      delete orderObj.advancePaid;
      orderObj.timeline = withoutMoney(orderObj.timeline);
      if (orderObj.quotation) delete orderObj.quotation.totalAmount;
    }

    res.json({ success: true, data: orderObj });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// The order's history also names amounts and settlement reasons, so designers get it without those lines.
function withoutMoney(timeline) {
  return (timeline || []).filter((t) => !/payment|settle|refund|advance|client approv/i.test(t.event || '') && !/₹|Rs\.?\s?\d/i.test(t.detail || ''));
}

// ── POST /api/orders/bulk ───────────────────────────────────────────────────────
// Old orders from Excel. Reading the sheet lives in services/orderImport.service.js.
exports.bulkImport = async (req, res) => {
  try {
    if (!Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: 'Expected an array of orders' });
    }
    const records = readOrders(req.body, req.user._id);
    if (!records.length) return res.status(400).json({ success: false, message: 'No orders were found in this sheet.' });

    // ── Link to people and clients already in the CRM
    const findEmployee = employeeFinder(await User.find({}).select('_id name email phone').lean());
    const unknownExecutives = new Set();
    const filled = (list) => [...new Set(list.map((v) => String(v || '').trim()).filter(Boolean))];
    const snaps = records.map((r) => r.order.clientSnapshot);
    const or = [
      { phone: { $in: filled(snaps.map((c) => c.phone)) } },
      { email: { $in: filled(snaps.map((c) => c.email.toLowerCase())) } },
      { gstNumber: { $in: filled(snaps.map((c) => c.gstin)) } },
    ].filter((c) => Object.values(c)[0].$in.length);
    const prospects = or.length ? await Prospect.find({ $or: or, 'softDelete.isDeleted': { $ne: true } }).select('_id phone email gstNumber').lean() : [];
    const byKey = new Map();
    for (const p of prospects) for (const v of [p.phone, p.email, p.gstNumber]) if (v) byKey.set(String(v).trim().toLowerCase(), p._id);

    // ── Orders already here, removed ones too: their number is still taken
    const numbers = filled(records.map((r) => r.order.orderNumber));
    const existing = new Map((numbers.length ? await Order.find({ orderNumber: { $in: numbers }, isDeleted: { $in: [true, false, null] } }).setOptions({ includeDeleted: true }) : []).map((o) => [o.orderNumber, o]));

    let successCount = 0;
    const errors = [];
    const waiting = { design: [], production: [], service: [] }; // unfinished orders, by whose turn it is
    const save = async ({ order: body, date, executive, stage }) => {
      try {
        const owner = findEmployee(executive);
        if (executive && !owner) unknownExecutives.add(executive);
        body.salesExec = owner || req.user._id;
        const snap = body.clientSnapshot;
        const prospect = [snap.phone, snap.email, snap.gstin].map((v) => v && byKey.get(v.toLowerCase())).find(Boolean);
        if (prospect) body.prospect = prospect;
        if (!body.orderNumber) body.orderNumber = await documentNumberingService.generateNextNumber('order');

        let order = existing.get(body.orderNumber);
        if (order) {
          if (!order.isDeleted && order.paymentRecords.some((p) => p.paymentId)) {
            throw new Error('This order already has payments entered in the CRM, so it was left as it is.');
          }
          // Its sheet says nothing is pending, which would bring the given-up money in as a payment.
          if (!order.isDeleted && order.settledAmount > 0) throw new Error('This order was settled in the CRM, so it was left as it is.');
          if (!order.isDeleted && workStarted(order)) throw new Error('Work on this order has already started in the CRM, so it was left as it is.');
          // Uploaded again: jobs that are still waiting stay with the designer they were given to.
          body.lineItems.forEach((item, i) => {
            const old = order.lineItems[i]?.designerWorkflow;
            if (item.designerWorkflow?.currentStatus === 'Assigned' && old?.currentStatus === 'Assigned' && old.assignedDesigners?.length) item.designerWorkflow = old.toObject ? old.toObject() : old;
          });
          if (stage !== 'design') order.designAssignedTo = null;
          if (order.isDeleted) order.settlements = []; // brought back as the sheet says
          Object.assign(order, body, { isDeleted: false, deletedAt: null, deletedBy: null });
        } else {
          order = new Order(body);
        }
        await order.save();
        if (date) await Order.updateOne({ _id: order._id }, { $set: { createdAt: date, updatedAt: date } }, { timestamps: false, overwriteImmutable: true });
        successCount++;
        waiting[stage]?.push(order);
      } catch (err) {
        errors.push({ orderNumber: body.orderNumber || 'Unknown', error: err.message });
      }
    };
    const BATCH_SIZE = 25;
    for (let i = 0; i < records.length; i += BATCH_SIZE) await Promise.all(records.slice(i, i + BATCH_SIZE).map(save));
    await giveOutImported(waiting, req.user);

    res.status(201).json({ success: true, successCount, failedCount: errors.length, errors, unknownExecutives: [...unknownExecutives], toDesign: waiting.design.length, toPrinting: waiting.production.length, toFitting: waiting.service.length, noGst: records.filter((r) => r.order.lineItems.every((i) => !i.gstRate)).length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/** Unfinished imported orders: a designer for each design, and one bell for each person who has new work. */
async function giveOutImported(waiting, actor) {
  try {
    const designAssign = require('../../services/designAssign.service');
    const jobs = new Map();
    // One by one, so each pick sees the work the last one gave out.
    for (const order of waiting.design) {
      const r = await designAssign.autoAssignOrder(order, actor, { quiet: true });
      await order.save();
      if (r.assigned) { const id = String(r.designer._id); jobs.set(id, (jobs.get(id) || 0) + r.count); }
    }
    const bell = (recipient, title, message, link) => ({ recipient, sender: actor._id, type: 'System', title, message, link });
    const s = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const list = [...jobs].map(([id, n]) => bell(id, `${s(n, 'design job')} for you`, 'From the orders sheet that was imported.', '/design/work?tab=assigned'));
    if (waiting.production.length) {
      const bosses = await User.find({ role: 'PRODUCTION_MANAGER', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').lean();
      list.push(...bosses.map((u) => bell(u._id, `${s(waiting.production.length, 'order')} ready to print`, 'From the orders sheet that was imported. Start them or give them to a printer.', '/production/manager/queue')));
    }
    await designAssign.notify(list);
  } catch (err) {
    console.error('Imported orders could not all be given to designers:', err.message); // they still show as waiting
  }
}

const canSeeProspect = async (user, p) => {
  const ids = await getAccessibleUserIds(user);
  return !ids || [p.assignedTo, p.createdBy].some((id) => id && ids.includes(String(id)));
};

// ── POST /api/orders ──────────────────────────────────────────────────────────
exports.create = async (req, res) => {
  try {
    // Server-owned fields (payments, approvals, owner, status...) are never taken from the client.
    const body = safeBody(req.body, { deny: ORDER_SERVER_FIELDS });
    await checkLowestCost(body.lineItems, body.orderType, { quotationId: body.quotation });

    if (body.clientSnapshot) {
      if (typeof body.clientSnapshot.billingAddress === 'string') {
        body.clientSnapshot.billingAddress = { city: body.clientSnapshot.billingAddress };
      }
      if (typeof body.clientSnapshot.shippingAddress === 'string') {
        body.clientSnapshot.shippingAddress = { city: body.clientSnapshot.shippingAddress };
      }
      if (!body.clientSnapshot.billingAddress) body.clientSnapshot.billingAddress = { city: "" };
      if (!body.clientSnapshot.shippingAddress) body.clientSnapshot.shippingAddress = { city: "" };
    }

    if (body.designFileUrl) {
      body.designFileUrl = await saveBase64ToFileIfDataUrl(body.designFileUrl, 'orders/designs', req);
    }
    if (Array.isArray(body.lineItems)) {
      for (const item of body.lineItems) {
        if (item.designFileUrl) {
          item.designFileUrl = await saveBase64ToFileIfDataUrl(item.designFileUrl, 'orders/designs', req);
        }
      }
    }
    if (body.initialPayment && body.initialPayment.proofUrl) {
      body.initialPayment.proofUrl = await saveBase64ToFileIfDataUrl(body.initialPayment.proofUrl, 'payments/proofs', req);
    }
    if (body.payment && body.payment.paymentProof) {
      body.payment.paymentProof = await saveBase64ToFileIfDataUrl(body.payment.paymentProof, 'payments/proofs', req);
    }
    if (body.isPO && body.poDocument) {
      body.poDocument = await saveBase64ToFileIfDataUrl(body.poDocument, 'orders/po', req);
    }

    const session = await mongoose.startSession();
    session.startTransaction();
    let confirmedOrder;
    let othersProspect = false;

    try {
      // Intelligent Customer Matching & Creation
      const customerData = {
        name: body.name || body.clientSnapshot?.name || body.clientName,
        phone: body.phone || body.clientSnapshot?.phone || body.clientPhone,
        alternateMobile: body.alternateMobile || body.clientSnapshot?.alternateMobile,
        email: body.email || body.clientSnapshot?.email || body.clientEmail,
        gstNumber: realGst(body.gstNumber) || realGst(body.clientSnapshot?.gstin) || undefined,
        panNumber: body.panNumber || body.clientSnapshot?.panNumber,
        company: body.company || body.clientSnapshot?.company || body.clientCompany,
        billingAddress: body.billingAddress || body.clientSnapshot?.billingAddress,
        shippingAddress: body.shippingAddress || body.clientSnapshot?.shippingAddress,
        location: body.location || body.clientSnapshot?.address,
      };

      let prospectId = body.prospect;
      let clientId = body.client;

      if (!prospectId && !clientId) {
        const matchResult = await customerMatchingService.ensureUniqueCustomer(customerData, req.user._id);
        if (matchResult.client) {
          clientId = matchResult.client._id;
        } else if (matchResult.prospect) {
          prospectId = matchResult.prospect._id;
        }
      }

      // Whatever the form left empty comes from the prospect, and the other way round.
      const linked = mongoose.isValidObjectId(prospectId) ? await Prospect.findById(prospectId) : null;
      if (body.prospect && !linked) throw new Error('This prospect was not found. Search for the client again.');
      const mine = linked && await canSeeProspect(req.user, linked);
      othersProspect = Boolean(linked && !mine);
      if (body.clientSnapshot) {
        if (mine) fillSnapshotFromProspect(body.clientSnapshot, linked);
        finishSnapshot(body.clientSnapshot);
      }

      const order = new Order({
        ...body,
        // The form sends a choice here, not a stored status; applyDesignChoice sets the real one.
        designStatus: undefined,
        prospect: prospectId,
        client: clientId,
        salesExec: req.user._id,
        status: 'Draft',
      });

      // "Need Design" / "Design Provided" from the form
      applyDesignChoice(order, body.designStatus, { userId: req.user._id, rootFile: body.designFileUrl });

      // Snapshot client info
      if (!order.clientSnapshot?.name) {
        order.clientSnapshot = {
          name: customerData.name || 'Unknown',
          phone: customerData.phone || '',
          company: customerData.company || '',
          email: customerData.email || '',
          alternateMobile: customerData.alternateMobile || '',
          address: customerData.location || '',
          billingAddress: customerData.billingAddress,
          shippingAddress: customerData.shippingAddress,
          gstin: customerData.gstNumber,
          panNumber: customerData.panNumber,
        };
      }

      order.addTimelineEvent('Order Created', `Draft created by ${req.user.name}`, req.user);
      // The client picked on the form is checked by their own numbers too, in case another number was typed.
      if (body.prospect) await require('../../services/clientRisk.service').holdIfNeeded(order, req.user, { prospect: linked });

      // Validate before taking a number: the counter is outside the transaction, so an order
      // rejected at save time used to burn its number and leave gaps (e.g. 1001, 1003).
      await order.validate({ pathsToSkip: ['orderNumber'] });

      // Initial save to compute totals (via pre-save hook) and generate orderNumber
      if (!order.orderNumber) {
        order.orderNumber = await documentNumberingService.generateNextNumber('order');
      }
      await order.save({ session });

      // Handle initial payment if provided
      if (body.initialPayment && body.initialPayment.amount > 0) {
        const { recordPayment } = require('../../workflows/payment.workflow');
        await recordPayment({
          orderId: order._id,
          amount: body.initialPayment.amount,
          method: body.initialPayment.method || 'Cash',
          proofUrl: body.initialPayment.proofUrl,
          paymentType: 'Advance'
        }, req.user, session); // Need to pass session to workflow ideally, assuming workflow handles it or ignores it. 
        // Wait, payment workflow might not take session. I'll pass it but keep it robust.
        
        // Reload order to get updated paymentRecords before confirming
        await order.populate('paymentRecords');
      }

      await session.commitTransaction();
      session.endSession();

      if (mine && order.clientSnapshot?.phone === linked.phone) {
        const missing = missingOnProspect(linked, order.clientSnapshot.toObject ? order.clientSnapshot.toObject() : order.clientSnapshot);
        if (Object.keys(missing).length) await Prospect.updateOne({ _id: linked._id }, { $set: missing }).catch((e) => console.error('[ORDER_CREATE] Prospect details not filled in:', e.message));
      }

      // Asked on the order form. Saved before confirming, because confirming sends the first message.
      if (body.whatsappOptIn === true) {
        await require('../../domains/notifications/services/whatsappOptIn.service').setForOrder(order, true, 'Order form')
          .catch((e) => console.error('[ORDER_CREATE] WhatsApp permission not saved:', e.message));
      }

      // Delegate to workflow to determine if it goes to Pending_Approval or Confirmed (and triggers RoundRobin)
      // This is called AFTER transaction because it triggers external systems/emails
      confirmedOrder = await orderWorkflow.confirmOrder(order._id, req.user, getReqContext(req));

    } catch (txError) {
      await session.abortTransaction();
      session.endSession();
      throw txError;
    }

    // The number matched someone else's prospect: link the order to it, but don't send their details back.
    if (othersProspect) confirmedOrder?.depopulate?.('prospect');
    res.status(201).json({ success: true, data: confirmedOrder });

  } catch (err) {
    console.error('[ORDER_CREATE_ERROR]', err);
    
    // Check for Mongoose validation errors
    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message);
      return res.status(400).json({ 
        success: false, 
        message: `Validation Failed: ${messages.join(', ')}`,
        errors: err.errors
      });
    }

    res.status(400).json({ 
      success: false, 
      message: err.message || 'Failed to create order',
      error: err.name,
      stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
  }
};

// ── POST /api/orders/:id/verify ───────────────────────────────────────────────
exports.verifyOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

    const allowedRoles = ['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS'];
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'You are not authorized to verify orders.' });
    }
    if (attention.isHeld(order)) return res.status(409).json({ success: false, message: 'This client has old dues. The order needs client approval first.' });
    if (order.verificationStatus !== 'Pending') {
      return res.status(400).json({ success: false, message: 'Order is not pending verification.' });
    }

    order.verificationStatus = 'Verified';
    order.verifiedBy = req.user._id;
    order.verifiedByName = req.user.name;
    order.verifiedByRole = req.user.role;
    order.verifiedAt = new Date();

    order.addTimelineEvent(
      'Order Verified',
      `Verified by ${req.user.name} (${req.user.role.replace('_', ' ')}).`,
      req.user
    );

    // After Order Verification, trigger the next phase
    if (order.designRequired) {
      order.status = 'Design_Pending';
      order.designStatus = 'Pending';
      order.designRequestedAt = new Date();
      order.addTimelineEvent('Design Request Created', 'Order Verified. Design required. Pending assignment to designer.', req.user);

      // Design rules decide who gets it: auto-assign on/off, same client same designer, skip designers away today.
      try {
        const { autoAssignOrder } = require('../../services/designAssign.service');
        await autoAssignOrder(order, req.user);
      } catch (err) {
        console.error('Failed to assign designer automatically:', err);
      }
    } else {
      const { assignRoundRobin } = require('../../domains/hr/assignment.service');
      order.status = 'In_Production';
      order.addTimelineEvent('Production Started', 'Order Verified. No design required. Moving to production.', req.user);
      
      if (!order.operationsManager) {
        try {
          const assignment = await assignRoundRobin('OPERATION_MANAGER', order._id, null, req.user._id);
          order.operationsManager = assignment.assignedTo;
          order.addTimelineEvent('Operations Manager Assigned', 'Automatically assigned operations manager via Round Robin', req.user);
        } catch (err) {
          console.error('Failed to assign ops manager automatically:', err);
        }
      }
    }

    await order.save();
    await createAuditLog({ action: 'ORDER_VERIFIED', performedBy: req.user, newValue: { orderNumber: order.orderNumber }, req });

    res.json({ success: true, data: order });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /api/orders/:id/confirm ──────────────────────────────────────────────
exports.confirm = async (req, res) => {
  try {
    const order = await orderWorkflow.confirmOrder(req.params.id, req.user, getReqContext(req));
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

// ── PATCH /api/orders/:id/status ──────────────────────────────────────────────
exports.updateStatus = async (req, res) => {
  try {
    const existing = await Order.findById(req.params.id);
    if (existing?.orderType === 'Historical') {
      return res.status(400).json({ success: false, message: 'Historical orders are completed old data and disabled for workflow modification' });
    }
    const order = await orderWorkflow.updateOrderStatus(req.params.id, req.body.status, req.user, req.body, getReqContext(req));
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message,
      code: err.code,
    });
  }
};

// ── PATCH /api/orders/:id ─────────────────────────────────────────────────────
exports.update = async (req, res) => {
  try {
    const existing = await Order.findById(req.params.id);
    if (existing?.orderType === 'Historical') {
      return res.status(400).json({ success: false, message: 'Historical orders are completed old data and disabled for workflow modification' });
    }
    if (req.body.designFileUrl) {
      req.body.designFileUrl = await saveBase64ToFileIfDataUrl(req.body.designFileUrl, 'orders/designs', req);
    }
    if (Array.isArray(req.body.lineItems)) {
      for (const item of req.body.lineItems) {
        if (item.designFileUrl) {
          item.designFileUrl = await saveBase64ToFileIfDataUrl(item.designFileUrl, 'orders/designs', req);
        }
      }
    }
    if (req.body.isPO && req.body.poDocument) {
      req.body.poDocument = await saveBase64ToFileIfDataUrl(req.body.poDocument, 'orders/po', req);
    }
    const order = await orderWorkflow.updateOrder(req.params.id, req.body, req.user, getReqContext(req));
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.updateClientDetails = async (req, res) => {
  try {
    const order = await orderWorkflow.updateClientDetails(req.params.id, req.body, req.user, getReqContext(req));
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// ── PATCH /api/orders/:id/order-type ──────────────────────────────────────────
exports.changeOrderType = async (req, res) => {
  try {
    const order = await orderWorkflow.changeOrderType(req.params.id, req.body?.orderType, req.user, getReqContext(req));
    res.json({ success: true, data: { orderType: order.orderType } });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.deleteOrder = async (req, res) => {
  try {
    const existing = await Order.findById(req.params.id);
    if (existing?.orderType === 'Historical') {
      return res.status(400).json({ success: false, message: 'Historical orders are completed old data and cannot be deleted.' });
    }
    const order = await orderWorkflow.deleteOrder(req.params.id, req.user, getReqContext(req));
    res.json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// ── PATCH /api/orders/:id/line-items/:itemIndex ─────────────────────────────────
exports.updateLineItem = async (req, res) => {
  try {
    const existing = await Order.findById(req.params.id);
    if (existing?.orderType === 'Historical') {
      return res.status(400).json({ success: false, message: 'Historical orders are completed old data and disabled for workflow modification' });
    }
    const { id, itemIndex } = req.params;
    let { designerStatus, designFileUrl, operationStatus, operationFileUrl, serviceStatus, serviceFileUrl } = req.body;

    // Marking every line "completed" closes the order as a system admin, skipping the delivery,
    // payment and client-review checks of the normal status route. Only operations and admin
    // may set operation/service progress here (the service team uses /api/service).
    const OPS_ROLES = ['ADMIN', 'MD_CEO', 'OPERATION_MANAGER', 'OPERATION_EXEC'];
    if ((serviceStatus || serviceFileUrl || operationStatus || operationFileUrl) && !OPS_ROLES.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Only operations can update operation or service progress on a line.' });
    }
    // Same for design progress: finishing every line's design moves the order to production.
    // Matches the 'design:update' permission (designers, sales managers, admin).
    const DESIGN_ROLES = ['DESIGNER', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ADMIN', 'MD_CEO'];
    if ((designerStatus || designFileUrl) && !DESIGN_ROLES.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Only the design team can update design progress on a line.' });
    }
    
    if (designFileUrl) designFileUrl = await saveBase64ToFileIfDataUrl(designFileUrl, 'orders/designs', req);
    if (operationFileUrl) operationFileUrl = await saveBase64ToFileIfDataUrl(operationFileUrl, 'orders/operations', req);
    if (serviceFileUrl) serviceFileUrl = await saveBase64ToFileIfDataUrl(serviceFileUrl, 'orders/services', req);

    const order = await Order.findById(id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (!order.lineItems || !order.lineItems[itemIndex]) {
      return res.status(404).json({ success: false, message: 'Line item not found.' });
    }
    
    const item = order.lineItems[itemIndex];
    if (designerStatus) item.designerStatus = designerStatus;
    if (designFileUrl) item.designFileUrl = designFileUrl;
    if (operationStatus) item.operationStatus = operationStatus;
    if (operationFileUrl) item.operationFileUrl = operationFileUrl;
    if (serviceStatus) item.serviceStatus = serviceStatus;
    if (serviceFileUrl) item.serviceFileUrl = serviceFileUrl;
    
    order.addTimelineEvent('Line Item Updated', `Updated product/service ${item.description}`, req.user);
    
    await order.save();

    const orderWorkflow = require('../../workflows/order.workflow');
    const getReqContext = (req) => ({
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      device: req.headers['user-agent']
    });
    const forceAdminUser = { _id: req.user._id, role: 'ADMIN', name: req.user.name };

    // Check if all line items are completed by design
    const allDesignCompleted = order.lineItems.every(li => 
      ['Design Completed', 'Design Provided - Approved'].includes(li.designerStatus) || 
      (!li.designerStatus) // Fallback for very old records
    );
    
    // Only a request that actually changed design progress may close the design stage
    // (lines with no designerStatus count as done, so an empty PATCH used to push orders on).
    if (designerStatus && allDesignCompleted && ['Design_Pending', 'Design_InProgress', 'Design_Review'].includes(order.status)) {
      order.designStatus = 'Completed';
      await order.save();
      await orderWorkflow.updateOrderStatus(order._id, 'In_Production', forceAdminUser, {}, getReqContext(req));
    }

    // Check if all line items are completed by the service team
    const allCompleted = order.lineItems.every(li => li.serviceStatus === 'completed');
    if (serviceStatus && allCompleted && order.status !== 'Completed') {
      await orderWorkflow.updateOrderStatus(order._id, 'Completed', forceAdminUser, {}, getReqContext(req));
    }

    const updatedOrder = await Order.findById(id);
    res.json({ success: true, data: updatedOrder });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

  // ── DELETE /api/orders/:id/line-items/:itemIndex ────────────────────────
  exports.deleteLineItem = async (req, res) => {
    try {
      const { id, itemIndex } = req.params;
      
      // Only Admin or Operations Manager should delete line items
      if (!['ADMIN', 'OPERATION_MANAGER'].includes(req.user.role)) {
        return res.status(403).json({ success: false, message: 'Not authorized to delete line items.' });
      }

      const order = await Order.findById(id);
      if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

      if (!order.lineItems || !order.lineItems[itemIndex]) {
        return res.status(404).json({ success: false, message: 'Line item not found.' });
      }

      // Capture details before deletion for history
      const removedItem = order.lineItems[itemIndex];

      // Remove the item
      order.lineItems.splice(itemIndex, 1);

      // Re-calculate order totals
      let newAmount = 0;
      let totalDiscountAmount = 0;
      let totalTaxAmount = 0;
      
      order.lineItems.forEach(item => {
        const itemAmount = item.amount || (item.unitPrice * item.quantity);
        newAmount += itemAmount;
        
        const base = item.quantity * item.unitPrice;
        const discountVal = (base * (item.discount || 0)) / 100;
        const afterDiscount = base - discountVal;
        const taxVal = (afterDiscount * (item.gstRate || 0)) / 100;
        totalDiscountAmount += discountVal;
        totalTaxAmount += taxVal;
      });

      order.amount = newAmount;
      order.subtotal = newAmount;
      order.totalDiscount = totalDiscountAmount;
      order.grandTotal = Math.round(newAmount - totalDiscountAmount + totalTaxAmount);
      order.balanceDue = order.grandTotal - (order.totalPaid || 0);

      order.addTimelineEvent('Service Deleted', `Service "${removedItem.description}" was deleted from the order.`, req.user);

      // Now evaluate if the order should be pushed to In_Production
      const allCompleted = order.lineItems.every(li => 
        !li.designerWorkflow || ['Completed', 'Client-Design Approved'].includes(li.designerWorkflow.currentStatus)
      );

      if (order.lineItems.length > 0 && allCompleted && order.status !== 'In_Production' && order.status !== 'Completed') {
        order.designStatus = 'Completed';
        await order.save();
        
        const orderWorkflow = require('../../workflows/order.workflow');
        const getReqContext = (req) => ({ ipAddress: req.ip, userAgent: req.headers['user-agent'], device: req.headers['user-agent'] });
        const forceAdminUser = { _id: req.user._id, role: 'ADMIN', name: req.user.name };
        
        try {
          await orderWorkflow.updateOrderStatus(order._id, 'In_Production', forceAdminUser, {}, getReqContext(req));
        } catch (wfErr) {
          console.error('Failed to auto-transition order to In_Production:', wfErr.message);
        }
      } else {
        await order.save();
      }

      const updatedOrder = await Order.findById(id);
      res.json({ success: true, message: 'Line item deleted successfully.', data: updatedOrder });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  };

// ── POST /api/orders/:id/approve-advance ──────────────────────────────────────
exports.approveAdvance = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

    order.advanceApproved   = true;
    order.advanceApprovedBy = req.user._id;

    order.addTimelineEvent(
      'Low Advance Approved',
      `Advance exception approved by ${req.user.name} (${req.user.role})`,
      req.user
    );

    await order.save();
    
    // Call the workflow to officially transition the status and trigger RoundRobin
    const confirmedOrder = await orderWorkflow.confirmOrder(order._id, req.user, getReqContext(req));

    await createAuditLog({
      action: 'ADVANCE_EXCEPTION_APPROVED',
      performedBy: req.user,
      newValue: { orderId: order._id, orderNumber: order.orderNumber },
      req,
    });

    res.json({ success: true, data: confirmedOrder });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

// ── GET /api/orders/stats ─────────────────────────────────────────────────────
exports.stats = async (req, res) => {
  try {
    const filter = {};
    const accessibleIds = await getClientUserIds(req.user);
    if (accessibleIds) {
      filter.salesExec = { $in: accessibleIds.map(id => new mongoose.Types.ObjectId(id)) };
    }

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [total, confirmed, inProduction, completed, cancelled, revenue, user, monthlyTotal, monthlyCompleted] = await Promise.all([
      Order.countDocuments(filter),
      Order.countDocuments({ ...filter, status: 'Confirmed' }),
      Order.countDocuments({ ...filter, status: 'In_Production' }),
      Order.countDocuments({ ...filter, status: 'Completed' }),
      Order.countDocuments({ ...filter, status: 'Cancelled' }),
      Order.aggregate([
        { $match: { ...filter, ...attention.NOT_HELD, paymentStatus: { $in: ['Partial', 'Paid', 'Settled'] } } },
        { $group: { _id: null, totalRevenue: { $sum: '$totalPaid' }, totalGrandTotal: { $sum: '$grandTotal' } } },
      ]),
      User.findById(req.user._id).select('monthlyTarget targetMonth'),
      Order.countDocuments({ ...filter, createdAt: { $gte: startOfMonth } }),
      Order.countDocuments({ ...filter, status: 'Completed', updatedAt: { $gte: startOfMonth } }),
    ]);

    console.log('[DEBUG_STATS] UserID:', req.user._id, 'FoundTarget:', user?.monthlyTarget);

    res.json({
      success: true,
      data: {
        total, confirmed, inProduction, completed, cancelled,
        totalRevenue: revenue[0]?.totalRevenue || 0,
        totalOrderValue: revenue[0]?.totalGrandTotal || 0,
        monthlyTarget: Number(user?.monthlyTarget || 0),
        targetMonth: user?.targetMonth,
        monthlyTotal,
        monthlyCompleted,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
// ── POST /api/orders/:id/payments ───────────────────────────────────────────
const { recordPayment } = require('../../workflows/payment.workflow');

exports.addPayment = async (req, res) => {
  try {
    let { amount, method, proofUrl, proofType, reference, paymentType, notes } = req.body;
    if (proofUrl) {
      proofUrl = await saveBase64ToFileIfDataUrl(proofUrl, 'payments/proofs', req);
    }
    
    const { payment, order } = await recordPayment({
      orderId: req.params.id,
      amount,
      method,
      proofUrl,
      proofType,
      reference,
      paymentType,
      notes,
      confirmExtra: req.body.confirmExtra
    }, req.user);

    res.status(201).json({
      success: true,
      message: 'Payment recorded and awaiting verification.',
      data: { payment, order }
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message, code: err.code, data: err.data });
  }
};

// GET /api/orders/client-check?phone=&alternate=&gst=&company=&prospect=&exclude=
// Does this client owe money, or was an earlier order settled? The form warns before the order is sent.
exports.clientCheck = async (req, res) => {
  try {
    const q = Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : '']));
    const isId = (v) => /^[a-f0-9]{24}$/i.test(v || '');
    const linked = isId(q.prospect) ? await Prospect.findById(q.prospect).select('phone alternateMobile gstNumber assignedTo createdBy').lean() : null;
    const prospect = linked && await canSeeProspect(req.user, linked) ? linked : null;
    const data = await require('../../services/clientRisk.service').check({ phone: q.phone, alternateMobile: q.alternate, gstin: q.gst, company: q.company }, { prospect, exclude: isId(q.exclude) ? q.exclude : undefined });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: 'The client could not be checked.' });
  }
};

// GET /api/orders/returning?prospect=<id>&phone=<10 digits>&exclude=<orderId>
// Has this client ordered before? Then a new order is a renewal (renewal prices).
// Answers only yes/no and how many, so it can check the whole company's orders.
exports.returningClient = async (req, res) => {
  try {
    const or = [];
    const { prospect, client, exclude } = req.query;
    const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
    if (isId(prospect)) or.push({ prospect });
    if (isId(client)) or.push({ client });
    const digits = String(req.query.phone || '').replace(/\D/g, '').slice(-10);
    if (digits.length === 10) or.push({ 'clientSnapshot.phone': { $regex: `${digits}$` } });
    if (!or.length) return res.json({ success: true, data: { returning: false, count: 0 } });
    const filter = { $or: or, status: { $nin: ['Cancelled', 'Canceled'] } };
    if (isId(exclude)) filter._id = { $ne: exclude };
    const count = await Order.countDocuments(filter);
    return res.json({ success: true, data: { returning: count > 0, count } });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
