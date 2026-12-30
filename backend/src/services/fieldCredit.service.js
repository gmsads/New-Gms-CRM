/**
 * Field sales credit.
 *
 * When a field executive goes to a meeting the sales executive booked and marks it
 * "Sale confirmed" themselves, the order for that client is shared: FIELD_SHARE of its
 * value counts towards the field executive's sales target, the rest to the sales
 * executive. The order itself stays the sales executive's.
 *
 * If the order comes in before they mark it, they still get the share when they had already
 * met the client: the meeting was in progress or on follow-up. A meeting they never went to
 * (still scheduled, or the client was away) earns nothing.
 *
 * Linking works in both orders of events: the meeting is closed first and the order
 * raised later (creditForOrder), or the order exists and the meeting is closed after
 * (creditForAppointment).
 */
const mongoose = require('mongoose');

const FIELD_SHARE = 0.5;
// Only look this far back for an order to match a closed meeting.
const MATCH_WINDOW_DAYS = 60;
// Meeting statuses that mean the field executive has already met the client.
const MET = ['IN_PROGRESS', 'FOLLOWUP_REQUIRED'];

const Appointment = () => mongoose.model('Appointment');
const Order = () => mongoose.model('Order');
const User = () => mongoose.model('User');

// The field executive closed their own meeting.
async function closedByFieldExec(appt) {
  if (!appt || appt.status !== 'SALE_CONFIRMED' || !appt.closedBy || !appt.assignedTo) return false;
  if (String(appt.closedBy) !== String(appt.assignedTo)) return false;
  const closer = await User().findById(appt.closedBy).select('role').lean();
  return closer?.role === 'FIELD_EXEC';
}

function applyShare(order, appt) {
  if (order.fieldExec) return false;
  if (order.salesExec && String(order.salesExec) === String(appt.assignedTo)) return false;
  order.fieldExec = appt.assignedTo;
  order.fieldShare = FIELD_SHARE;
  order.fieldAppointment = appt._id;
  return true;
}

/** Called while an order is confirmed. Sets the share on the order; the caller saves it. */
async function creditForOrder(order) {
  try {
    if (!order || order.fieldExec) return;
    const prospectId = order.prospect?._id || order.prospect;
    const phone = order.clientSnapshot?.phone;
    if (!prospectId && !phone) return;
    const who = [prospectId && { prospect: prospectId }, phone && { phone }].filter(Boolean);
    const candidates = await Appointment().find({
      $or: who,
      status: 'SALE_CONFIRMED',
      closedBy: { $ne: null },
      linkedOrderId: { $in: [null, order._id] },
    }).sort({ closedAt: -1 }).limit(5);
    for (const appt of candidates) {
      if (await closedByFieldExec(appt) && applyShare(order, appt)) {
        appt.linkedOrderId = order._id;
        await appt.save();
        return;
      }
    }

    // The order came in first, but the field executive had already met the client.
    const met = await Appointment().find({ $or: who, status: { $in: MET }, assignedTo: { $ne: null } })
      .sort({ updatedAt: -1 }).limit(5);
    for (const appt of met) {
      const fe = await User().findById(appt.assignedTo).select('role').lean();
      if (fe?.role === 'FIELD_EXEC' && applyShare(order, appt)) {
        appt.linkedOrderId = order._id;
        appt.fieldCredited = true;
        await appt.save();
        return;
      }
    }
  } catch (err) {
    console.error('fieldCredit.creditForOrder:', err.message);
  }
}

/** Called after a field executive marks a meeting "Sale confirmed" (or links an order to it). */
async function creditForAppointment(appt) {
  try {
    if (!(await closedByFieldExec(appt))) return;
    let order = appt.linkedOrderId ? await Order().findById(appt.linkedOrderId) : null;
    if (!order) {
      const since = new Date(new Date(appt.date || Date.now()).getTime() - MATCH_WINDOW_DAYS * 86400000);
      const who = [appt.prospect && { prospect: appt.prospect }, appt.phone && { 'clientSnapshot.phone': appt.phone }].filter(Boolean);
      if (!who.length) return;
      order = await Order().findOne({
        $or: who, fieldExec: null, createdAt: { $gte: since }, status: { $nin: ['Cancelled', 'Canceled'] },
      }).sort({ createdAt: -1 });
    }
    if (order && applyShare(order, appt)) {
      await order.save();
      if (String(appt.linkedOrderId || '') !== String(order._id)) {
        await Appointment().updateOne({ _id: appt._id }, { linkedOrderId: order._id });
      }
    }
  } catch (err) {
    console.error('fieldCredit.creditForAppointment:', err.message);
  }
}

/**
 * Mongo expression for one person's credited value of an order: the full value minus the
 * field share for the sales executive, the field share for the field executive.
 */
const creditExpr = (empId) => ({
  $cond: [
    { $eq: ['$fieldExec', empId] },
    { $multiply: [{ $ifNull: ['$grandTotal', 0] }, { $ifNull: ['$fieldShare', 0] }] },
    { $multiply: [{ $ifNull: ['$grandTotal', 0] }, { $subtract: [1, { $ifNull: ['$fieldShare', 0] }] }] },
  ],
});

/** Total sales credit for one person between two dates (orders not cancelled). */
async function creditedSales(empId, from, to) {
  const id = new mongoose.Types.ObjectId(String(empId));
  const match = { $or: [{ salesExec: id }, { fieldExec: id }], status: { $nin: ['Cancelled', 'Canceled'] }, ...require('./orderAttention').NOT_HELD };
  if (from || to) match.createdAt = { ...(from && { $gte: new Date(from) }), ...(to && { $lte: new Date(to) }) };
  const [row] = await Order().aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: creditExpr(id) } } }]);
  return row?.total || 0;
}

module.exports = { FIELD_SHARE, creditForOrder, creditForAppointment, creditedSales, creditExpr };
