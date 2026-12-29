/**
 * Who looks after an order.
 *   salesExec  sold it. Sales credit, targets and incentives always stay with them.
 *   handledBy  looks after it now, set when the seller leaves or is away and the work is handed over.
 * Lists and alerts use both. Reports that count sales use salesExec only.
 */
const mongoose = require('mongoose');
const idOf = (v) => (v ? String(v._id || v) : null);

/** The person to alert or call about this order. */
const contactOf = (order) => order?.handledBy || order?.salesExec || null;
/** Query part: orders sold or looked after by any of these people. Put it inside $and, never over another $or. */
const orderScope = (ids) => {
  const list = ids.map((id) => new mongoose.Types.ObjectId(String(id)));
  return { $or: [{ salesExec: { $in: list } }, { handledBy: { $in: list } }] };
};
const isOrderOf = (ids, order) => {
  const mine = ids.map(String);
  return [order?.salesExec, order?.handledBy].some((v) => v && mine.includes(idOf(v)));
};

module.exports = { contactOf, orderScope, isOrderOf };
