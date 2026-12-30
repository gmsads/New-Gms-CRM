/**
 * Two names on every order: who closed it, and who handles it now.
 *   closer   order.salesExec. Never changes, so the sale keeps counting for them.
 *   handler  order.handledBy, only when it is somebody else. Set by a work handover.
 * A person who left is still named: staff are read with removed ones included.
 */
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const User = require('../domains/users/user.model');
const HandoverItem = require('../domains/hr/handoverItem.model');
const { onLeave } = require('../utils/onLeave');
const { ORDER_CLOSED, orderOpen } = require('./handoverKinds');

const EVERYBODY = { isDeleted: { $in: [true, false, null] } };
const KINDS = ['ORDER', 'PAST_ORDER'];
const str = (v) => (v ? String(v._id || v) : null);
const uniq = (list) => [...new Set(list.filter(Boolean))];
const staff = (filter) => User.find({ ...filter, ...EVERYBODY }).setOptions({ includeDeleted: true });

/** WORKING, AWAY (approved leave today), LEFT, or INACTIVE (suspended). Never says why someone left. */
const stateOf = (u, until) => {
  if (u.isDeleted) return 'LEFT';
  if (u.status === 'SUSPENDED' || (u.status === 'INACTIVE' && u.inactiveReason === 'SUSPENDED')) return 'INACTIVE';
  if (u.status === 'INACTIVE') return 'LEFT';
  return until ? 'AWAY' : 'WORKING';
};
const here = (p) => !!p && (p.state === 'WORKING' || p.state === 'AWAY');

/** Map of user id -> { id, name, role, state, until }. */
async function describe(ids, { phone = false } = {}) {
  const list = uniq(ids.map(str)).filter((id) => mongoose.isValidObjectId(id));
  if (!list.length) return new Map();
  const [people, away] = await Promise.all([
    staff({ _id: { $in: list } }).select('name role status inactiveReason isDeleted phone').lean(),
    onLeave(list),
  ]);
  return new Map(people.map((u) => {
    const until = away.get(String(u._id)) || null;
    const state = stateOf(u, until);
    return [String(u._id), { id: String(u._id), name: u.name, role: u.role, state, until: state === 'AWAY' ? until : null, ...(phone && here({ state }) && { phone: u.phone || '' }) }];
  }));
}

/** Still to be finished or paid: the same rule as `orderOpen` of the handover. */
const isOpen = (o) => !ORDER_CLOSED.includes(o.status) || (o.status === 'Completed' && o.balanceDue > 0);
/** Someone left or was moved, and the manager holding their work has not given it out yet. */
const waitsForPerson = (move) => move?.state === 'WITH_MANAGER' && move.reason !== 'LENT';

/** Map of order id -> { closer, field, handler, contact, since, temporary, needsPerson, assign?, history? }. */
async function peopleOf(orderIds, { phone = false, history = false, assign = false } = {}) {
  const ids = uniq(orderIds.map(str));
  if (!ids.length) return new Map();
  // Read again as plain ids: a populated field is empty when that person's account was removed.
  const orders = await Order.find({ _id: { $in: ids }, ...EVERYBODY }).setOptions({ includeDeleted: true }).select('salesExec handledBy fieldExec status balanceDue').lean();
  const moved = history ? orders : orders.filter((o) => o.handledBy);
  const items = moved.length
    ? await HandoverItem.find({ record: { $in: moved.map((o) => o._id) }, kind: { $in: KINDS } }).sort({ createdAt: 1 }).select('owner client lane record holder state reason log').lean()
    : [];
  const byOrder = new Map();
  items.forEach((i) => byOrder.set(String(i.record), [...(byOrder.get(String(i.record)) || []), i]));
  const people = await describe([
    ...orders.flatMap((o) => [o.salesExec, o.handledBy, o.fieldExec]),
    ...(history ? items.flatMap((i) => i.log.flatMap((l) => [l.from, l.to, l.by])) : []),
  ], { phone });
  const get = (v) => people.get(str(v)) || null;

  return new Map(orders.map((o) => {
    const mine = byOrder.get(String(o._id)) || [];
    const closer = get(o.salesExec);
    const other = o.handledBy && str(o.handledBy) !== str(o.salesExec) ? get(o.handledBy) : null;
    const move = other ? [...mine].reverse().find((i) => str(i.holder) === other.id) : null;
    const now = other || closer;
    return [String(o._id), {
      closer, field: get(o.fieldExec), handler: other,
      contact: here(now) ? now : null,
      since: move?.log?.length ? move.log[move.log.length - 1].at : null,
      temporary: move?.reason === 'LENT' && ['WITH_MANAGER', 'SHARED'].includes(move.state),
      needsPerson: isOpen(o) && !!now && (!here(now) || waitsForPerson(move)),
      // What Work Handover needs to give this client to someone.
      ...(assign && move?.state === 'WITH_MANAGER' && { assign: { owner: str(move.owner), client: move.client, lane: move.lane } }),
      ...(history && {
        history: mine.flatMap((i) => i.log.map((l) => ({ at: l.at, from: get(l.from)?.name || null, to: get(l.to)?.name || null, by: get(l.by)?.name || null })))
          .sort((a, b) => new Date(b.at) - new Date(a.at)),
      }),
    }];
  }));
}

/** Puts `people` on each row. `idOf` finds the order id of a row. */
async function attach(rows, idOf = (r) => r._id, options) {
  const found = await peopleOf(rows.map(idOf), options);
  rows.forEach((r) => { r.people = found.get(str(idOf(r))) || null; });
  return rows;
}

/** Query part for the same orders as `needsPerson`: put it inside $and. */
async function needsPersonFilter() {
  const gone = (await staff({ $or: [{ status: { $in: ['INACTIVE', 'SUSPENDED'] } }, { isDeleted: true }] }).select('_id').lean()).map((u) => u._id);
  // Waiting with a manager, and still held by that same manager.
  const held = new Map();
  (await HandoverItem.find({ state: 'WITH_MANAGER', reason: { $ne: 'LENT' }, kind: { $in: KINDS }, holder: { $ne: null } }).select('record holder').lean())
    .forEach((i) => held.set(String(i.holder), [...(held.get(String(i.holder)) || []), i.record]));
  return { $and: [
    { $or: [
      { handledBy: { $in: gone } },
      { handledBy: null, salesExec: { $in: gone } },
      ...[...held].map(([holder, records]) => ({ handledBy: new mongoose.Types.ObjectId(holder), _id: { $in: records } })),
    ] },
    orderOpen,
  ] };
}

module.exports = { attach, peopleOf, describe, needsPersonFilter };
