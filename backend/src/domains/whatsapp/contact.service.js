/**
 * contact.service.js
 * Who a WhatsApp number belongs to in the CRM, and whose chat it is.
 */
const Client = require('../sales/client.model');
const Prospect = require('../sales/prospects/prospect.model');
const Vendor = require('../vendors/vendor.model');
const Order = require('../orders/order.model');
const phoneService = require('../../utils/phone.service');

const tailOf = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
/** The same number, however it was typed in the CRM. */
const samePhone = (crmPhone, waPhone) => phoneService.normalize(crmPhone) === `+${waPhone}`;

/** This number's own orders, newest first. The number on the order must match in full. */
async function ordersOf(waPhone, limit = 5) {
  const tail = tailOf(waPhone);
  if (tail.length !== 10) return [];
  const rows = await Order.find({ 'clientSnapshot.phone': new RegExp(`${tail}$`), status: { $nin: ['Draft', 'Pending_Approval'] }, isDeleted: { $ne: true } })
    .select('orderNumber status salesExec clientSnapshot.phone createdAt').sort({ createdAt: -1 }).limit(limit * 3).lean();
  return rows.filter((o) => samePhone(o.clientSnapshot.phone, waPhone)).slice(0, limit);
}

async function lookup(waPhone) {
  const tail = tailOf(waPhone);
  if (tail.length !== 10) return { kind: 'unknown' };
  const end = new RegExp(`${tail}$`);
  const mine = (rows, field) => rows.find((r) => samePhone(r[field], waPhone));
  const [vendors, clients, prospects] = await Promise.all([
    Vendor.find({ contactNumber: end, isDeleted: { $ne: true } }).select('name contactPerson contactNumber').limit(5).lean(),
    Client.find({ phone: end, isDeleted: { $ne: true } }).select('name company phone assignedTo').sort({ createdAt: -1 }).limit(5).lean(),
    Prospect.find({ phone: end, isDeleted: { $ne: true } }).select('name company phone assignedTo').limit(5).lean(),
  ]);
  const vendor = mine(vendors, 'contactNumber');
  // A vendor asks about work and money, which only a person should answer.
  if (vendor) return { kind: 'vendor', vendor: vendor._id, name: vendor.name };
  const client = mine(clients, 'phone');
  const prospect = mine(prospects, 'phone');
  const who = client || prospect;
  const assignedTo = client?.assignedTo || prospect?.assignedTo || (await ordersOf(waPhone, 1))[0]?.salesExec || null;
  return {
    kind: client ? 'client' : prospect ? 'prospect' : 'unknown',
    client: client?._id, prospect: prospect?._id, assignedTo,
    name: who ? who.company || who.name : undefined,
  };
}

module.exports = { lookup, ordersOf, tailOf, samePhone };
