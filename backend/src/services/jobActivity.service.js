// What people did on production or service jobs in a period, read from each job's own log.
// Own: only this manager's actions. Team: everyone's on that desk. Finished work that has left
// the job lists still counts here.
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');

const LATEST = 6;
// One line of the log -> the count it belongs to.
const DESKS = {
  production: {
    path: 'productionWorkflow',
    keyOf: (l) => ({
      Assignment: 'given', 'QC Passed': 'passed', 'QC Failed': 'redo', 'Handed to service': 'handed', 'Photo added': 'photos', 'Marked Delayed': 'delays',
    }[l.action] || (l.action === 'Status Update' ? { Printing: 'started', 'QC Check': 'sent' }[l.to] : undefined)),
    words: { given: 'Gave out', passed: 'Passed the check', redo: 'Sent back to redo', handed: 'Handed to service', photos: 'Added a photo', delays: 'Marked delayed', started: 'Started printing', sent: 'Sent to check' },
  },
  service: {
    path: 'serviceWorkflow',
    keyOf: (l) => ({
      Transferred: 'given', Scheduled: 'booked', Rescheduled: 'moved', Completed: 'closed', 'Proof Upload': 'photos', 'Marked Delayed': 'delays',
    }[l.action] || (l.action === 'Status Update' ? { 'Installation In Progress': 'started', 'Client Confirmation Pending': 'signoff', 'Service Completed': 'closed' }[l.to] : undefined)),
    words: { given: 'Gave out', booked: 'Booked a visit', moved: 'Moved a visit', closed: 'Closed the job', photos: 'Added a photo', delays: 'Marked delayed', started: 'Started at site', signoff: 'Asked for sign-off' },
  },
};

/**
 * @param {object} user  req.user (the routes allow managers only)
 * @param {string} desk  production | service
 * @param {object} q     { scope: own|team, from, to } ISO dates
 */
exports.getJobActivity = async (user, desk, q = {}, now = new Date()) => {
  const d = DESKS[desk];
  const scope = q.scope === 'team' ? 'team' : 'own';
  const day = (v, fallback) => { const x = v ? new Date(v) : null; return x && !Number.isNaN(x.getTime()) ? x : fallback; };
  const from = day(q.from, new Date(now.getFullYear(), now.getMonth(), 1));
  const to = day(q.to, new Date(now.getTime() + 864e5));
  const log = `lineItems.${d.path}.auditLogs`;
  const wanted = { timestamp: { $gte: from, $lt: to }, ...(scope === 'own' ? { updatedBy: new mongoose.Types.ObjectId(String(user._id)) } : {}) };

  const rows = await Order.aggregate([
    { $match: { orderType: { $ne: 'Historical' }, [log]: { $elemMatch: wanted } } },
    { $project: { orderNumber: 1, clientSnapshot: 1, 'lineItems.description': 1, [log]: 1 } },
    { $unwind: '$lineItems' },
    { $unwind: `$${log}` },
    { $match: Object.fromEntries(Object.entries(wanted).map(([k, v]) => [`${log}.${k}`, v])) },
    {
      $project: {
        orderNumber: 1, job: '$lineItems.description',
        client: { $ifNull: ['$clientSnapshot.company', '$clientSnapshot.name'] },
        action: `$${log}.action`, to: `$${log}.newStatus`, at: `$${log}.timestamp`, by: `$${log}.updatedBy`,
      },
    },
    { $sort: { at: -1 } },
  ]);

  const counts = Object.fromEntries(Object.keys(d.words).map((k) => [k, 0]));
  const latest = [];
  for (const r of rows) {
    const key = d.keyOf(r);
    if (!key) continue;
    counts[key] += 1;
    if (latest.length < LATEST) latest.push({ at: r.at, kind: key, title: `${d.words[key]}: ${r.job || 'job'}`, detail: [r.client, r.orderNumber].filter(Boolean).join(', '), by: r.by });
  }
  const User = require('../domains/users/user.model');
  const people = await User.find({ _id: { $in: latest.map((e) => e.by).filter(Boolean) } }).select('name').lean();
  const names = new Map(people.map((p) => [String(p._id), p.name]));
  return { scope, counts, latest: latest.map(({ by, ...e }) => ({ ...e, who: names.get(String(by)) || '' })) };
};
