// Stops sales people from changing or opening records that belong to someone outside their team.
// Management, HR and accounts are unrestricted (getAccessibleUserIds returns null for them);
// managers and team leaders reach their team; a plain executive reaches only their own.
const { isOrderOf } = require('../domains/orders/orderOwner');
const mongoose = require('mongoose');
const { getAccessibleUserIds, getClientUserIds } = require('../utils/team.helper');

const deny = (res, what) => res.status(403).json({ message: `This ${what} belongs to someone outside your team, so you can't open or change it.` });

// Prospects: the person it is assigned to owns it; an unassigned one belongs to whoever created it.
exports.ownProspect = async (req, res, next) => {
  try {
    const ids = await getAccessibleUserIds(req.user);
    if (ids === null) return next();
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid prospect.' });
    const Prospect = require('../domains/sales/prospects/prospect.model');
    const p = await Prospect.findById(req.params.id).select('assignedTo createdBy').lean();
    if (!p) return res.status(404).json({ message: 'Prospect not found.' });
    const owner = p.assignedTo || p.createdBy;
    if (!owner || ids.includes(String(owner)) || (p.createdBy && ids.includes(String(p.createdBy)))) return next();
    return deny(res, 'prospect');
  } catch (err) { return next(err); }
};

// Orders: sales roles are scoped to their own/team orders and a branch head to their branch. Design, production, operations, service
// and accounts work on everyone's orders, so they pass through unchanged.
const SALES_SCOPED = ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'BRANCH_HEAD'];
exports.ownSalesOrder = async (req, res, next) => {
  try {
    if (!SALES_SCOPED.includes(req.user?.role)) return next();
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid order.' });
    const Order = require('../domains/orders/order.model');
    const o = await Order.findById(req.params.id).select('salesExec handledBy').lean();
    if (!o) return res.status(404).json({ message: 'Order not found.' });
    const ids = await getClientUserIds(req.user);
    if (ids === null || (!o.salesExec && req.user.role !== 'BRANCH_HEAD') || isOrderOf(ids, o)) return next();
    return deny(res, 'order');
  } catch (err) { return next(err); }
};
