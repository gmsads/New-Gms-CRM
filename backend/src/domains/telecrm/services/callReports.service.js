/**
 * callReports.service.js
 * The call list and the call reports. Every number follows callRules.js, and every query is
 * limited to the people the viewer may see. Days and hours are India time.
 */
const mongoose = require('mongoose');
const LeadCall = require('../models/leadCall.model');
const User = require('../../users/user.model');
const Team = require('../../hr/team.model');
const calls = require('./calls.service');
const { MEASURED, CONNECTED_IF, TALK, ABOUT, tenDigits } = require('./callRules');
const { callScope, limitCalls, seesAll } = require('../../../utils/callScope');

const DAY = 864e5; const TZ = 'Asia/Kolkata';
const no = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const isDay = (v) => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) && !Number.isNaN(Date.parse(v));
const oid = (id) => new mongoose.Types.ObjectId(String(id));

function period(q) {
  let from = isDay(q.from) ? q.from : today(); let to = isDay(q.to) ? q.to : from;
  if (from > to) [from, to] = [to, from];
  const start = new Date(`${from}T00:00:00+05:30`); const end = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + DAY);
  if (end - start > 367 * DAY) throw no('Choose one year or less.');
  return { from, to, start, end };
}
/** The people asked for, never more than the viewer may see. null = everyone. */
async function people(user, person) {
  const ids = await callScope(user);
  if (!person || person === 'all') return ids && ids.map(oid);
  if (!mongoose.isValidObjectId(person) || typeof person !== 'string') throw no('This person was not found.', 404);
  if (ids && !ids.includes(person)) throw no('You can see your own team only.', 403);
  return [oid(person)];
}

const RESULTS = {
  connected: { $expr: CONNECTED_IF },
  notpicked: { direction: { $ne: 'Inbound' }, callStatus: { $in: ['No Answer', 'Busy', 'Switched Off', 'Not Reachable', 'Rejected', 'Wrong Number', 'Voicemail', 'Failed'] } },
  missed: { direction: 'Inbound', callStatus: 'Missed' },
  incoming: { direction: 'Inbound' },
  notplaced: { callStatus: 'Not Placed' },
};

async function list(user, q) {
  const ids = await people(user, q.person);
  const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), 10000); const limit = 25;
  const and = [];
  if (q.tab === 'missed') and.push({ needsCallback: true });
  else { const { start, end } = period(q); and.push({ startTime: { $gte: start, $lt: end } }); }
  if (typeof q.result === 'string' && Object.hasOwn(RESULTS, q.result)) and.push(RESULTS[q.result]);
  const words = typeof q.search === 'string' ? q.search.trim().slice(0, 60) : '';
  if (words) {
    const digits = words.replace(/\D/g, '');
    const text = new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    // A hidden client's name must not be found by searching for it either.
    const named = { $or: [{ contactName: text }, { companyName: text }], ...(!seesAll(user) && { nameHidden: { $ne: true } }) };
    and.push({ $or: [named, { callerName: text }, ...(digits.length >= 4 ? [{ phone10: new RegExp(tenDigits(digits) || digits) }, { calleePhone: new RegExp(tenDigits(digits) || digits) }] : [])] });
  }
  const query = limitCalls(and.length ? { $and: and } : {}, ids);
  const [rows, total] = await Promise.all([
    LeadCall.find(query).sort({ startTime: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('leadId', 'contactPerson companyName').populate('callerId', 'name').populate('offeredTo', 'name').lean(),
    LeadCall.countDocuments(query),
  ]);
  return { calls: rows.map((c) => ({ ...calls.view(c, user), rang: (c.offeredTo || []).map((u) => u.name).filter(Boolean) })), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

const OUT = { $ne: ['$direction', 'Inbound'] };
const MADE_IF = { $and: [OUT, { $ne: ['$callStatus', 'Not Placed'] }] };
const count = (cond) => ({ $sum: { $cond: [cond, 1, 0] } });
const NUMBERS = {
  made: count(MADE_IF), reached: count({ $and: [MADE_IF, CONNECTED_IF] }),
  incoming: count({ $eq: ['$direction', 'Inbound'] }), answered: count({ $and: [{ $eq: ['$direction', 'Inbound'] }, CONNECTED_IF] }), missed: count({ $eq: ['$callStatus', 'Missed'] }),
  notPlaced: count({ $eq: ['$callStatus', 'Not Placed'] }),
  talk: { $sum: TALK }, about: { $sum: ABOUT }, timed: count({ $and: [CONNECTED_IF, { $in: [{ $ifNull: ['$timeSource', ''] }, MEASURED] }] }), longest: { $max: TALK },
};
const EMPTY = { made: 0, reached: 0, incoming: 0, answered: 0, missed: 0, notPlaced: 0, talk: 0, about: 0, timed: 0, longest: 0 };
const tidy = ({ _id, ...n }) => ({ ...EMPTY, ...n, average: n.timed ? Math.round(n.talk / n.timed) : 0 });
const CLIENT = { phone: { $first: '$calleePhone' }, name: { $first: { $cond: ['$nameHidden', '', '$contactName'] } }, company: { $first: { $cond: ['$nameHidden', '', '$companyName'] } }, realName: { $first: '$contactName' }, realCompany: { $first: '$companyName' }, last: { $first: '$startTime' }, lastBy: { $first: '$callerName' }, hidden: { $max: { $ifNull: ['$nameHidden', false] } } };

async function report(user, q) {
  const { from, to, start, end } = period(q);
  const ids = await people(user, q.person);
  const all = seesAll(user);
  const match = limitCalls({ isDeleted: { $ne: true }, startTime: { $gte: start, $lt: end } }, ids);
  const client = (c) => ({ phone: c._id, name: all ? c.realName || '' : c.name || '', company: all ? c.realCompany || '' : c.company || '', hidden: !all && c.hidden, last: c.last, lastBy: c.lastBy || '', calls: c.made + c.incoming, reached: c.reached + c.answered, talk: c.talk, about: c.about, timed: c.timed });
  const [r] = await LeadCall.aggregate([
    { $match: match },
    { $sort: { startTime: -1 } },
    { $facet: {
      totals: [{ $group: { _id: null, ...NUMBERS } }],
      people: [{ $match: { callerId: { $ne: null } } }, { $group: { _id: '$callerId', ...NUMBERS, name: { $first: '$callerName' } } }],
      days: [{ $group: { _id: { $dateToString: { date: '$startTime', format: '%Y-%m-%d', timezone: TZ } }, ...NUMBERS } }, { $sort: { _id: 1 } }],
      hours: [{ $match: { $expr: MADE_IF } }, { $group: { _id: { $hour: { date: '$startTime', timezone: TZ } }, ...NUMBERS } }, { $sort: { _id: 1 } }],
      clients: [{ $match: { phone10: { $type: 'string' } } }, { $group: { _id: '$phone10', ...NUMBERS, ...CLIENT } }, { $sort: { talk: -1, about: -1, made: -1, _id: 1 } }, { $limit: 50 }],
      neverPicked: [{ $match: { phone10: { $type: 'string' } } }, { $group: { _id: '$phone10', ...NUMBERS, ...CLIENT } }, { $match: { reached: 0, answered: 0, made: { $gte: 1 } } }, { $sort: { made: -1, last: -1, _id: 1 } }, { $limit: 100 }],
    } },
  ]).allowDiskUse(true);

  const who = r.people.map((p) => p._id);
  const [users, teams, waiting, reachable] = await Promise.all([
    User.find({ _id: { $in: who } }).select('name role').lean(),
    Team.find({ isActive: true, ...(ids && { $or: [{ manager: { $in: ids } }, { teamLeader: { $in: ids } }] }) }).select('name manager teamLeader members').lean(),
    list(user, { tab: 'missed', person: q.person }),
    // Everyone who may be picked in the filter.
    callScope(user).then((s) => (s && s.length < 2 ? [] : User.find({ ...(s ? { _id: { $in: s } } : { _id: { $in: [] } }) }).select('name role').sort({ name: 1 }).lean())),
  ]);
  const info = new Map(users.map((u) => [String(u._id), u]));
  const rows = r.people.map((p) => ({ id: String(p._id), ...tidy(p), name: info.get(String(p._id))?.name || p.name || 'Former staff', role: info.get(String(p._id))?.role || '' }))
    .sort((a, b) => b.talk - a.talk || b.about - a.about || b.reached - a.reached || b.made - a.made || a.name.localeCompare(b.name));
  const teamRows = teams.map((t) => {
    const members = new Set([t.manager, t.teamLeader, ...(t.members || [])].filter(Boolean).map(String));
    const mine = rows.filter((p) => members.has(p.id));
    const sum = mine.reduce((s, p) => { Object.keys(EMPTY).forEach((k) => { s[k] = k === 'longest' ? Math.max(s[k], p[k]) : s[k] + p[k]; }); return s; }, { ...EMPTY });
    return { id: String(t._id), name: t.name, people: mine.length, ...sum, average: sum.timed ? Math.round(sum.talk / sum.timed) : 0 };
  }).filter((t) => t.people);
  const choose = all ? (await User.find({ _id: { $in: await LeadCall.distinct('callerId', { callerId: { $ne: null } }) } }).select('name role').sort({ name: 1 }).lean()) : reachable;

  return {
    from, to, totals: r.totals[0] ? tidy(r.totals[0]) : { ...EMPTY, average: 0 }, people: rows, teams: teamRows,
    days: r.days.map((d) => ({ day: d._id, ...tidy(d) })), hours: r.hours.map((h) => ({ hour: h._id, ...tidy(h) })),
    clients: r.clients.map(client), neverPicked: r.neverPicked.map(client), waiting: { total: waiting.total, calls: waiting.calls },
    choose: choose.map((u) => ({ id: String(u._id), name: u.name, role: u.role })),
  };
}

module.exports = { list, report };
