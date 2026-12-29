/**
 * Who may open a client. The same rule everywhere: full-access roles reach every client;
 * everyone else only the clients that they or their team look after,
 * and a branch head every client of the people at their branch.
 */
const Order = require('../orders/order.model');
const { getClientUserIds } = require('../../utils/team.helper');

/** Query filter for the client list and for one client: assigned to them, or bought through them. */
async function clientScope(user) {
  const ids = await getClientUserIds(user);
  if (ids === null) return {};
  const orderClients = await Order.distinct('client', {
    isDeleted: { $ne: true },
    client: { $ne: null },
    $or: [{ salesExec: { $in: ids } }, { handledBy: { $in: ids } }, { createdBy: { $in: ids } }],
  });
  return { $or: [{ assignedTo: { $in: ids } }, { _id: { $in: orderClients } }] };
}

/** Guards the phone-number pages (ledger, orders, payments...) with the client history's own rule. */
async function ownClientPhone(req, res, next) {
  try {
    if ((await getClientUserIds(req.user)) === null) return next();
    const { getClientHistory } = require('./clientHistory.service');
    const out = await getClientHistory(req.params.phone, req.user);
    if (out.status !== 200) {
      const message = out.status === 404 ? 'No client on your list has this number.' : out.message;
      return res.status(out.status).json({ success: false, message });
    }
    // Look up exactly the number that was checked.
    req.params.phone = out.data.profile.phone;
    return next();
  } catch (err) { return next(err); }
}

module.exports = { clientScope, ownClientPhone };
