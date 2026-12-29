/** Company things given to staff. HR gives, takes back and records damage; Accounts settles what is owed. */
const mongoose = require('mongoose');
const CompanyAsset = require('../domains/hr/companyAsset.model');
const User = require('../domains/users/user.model');
const { WORKING } = require('../utils/available');
const { istKey } = require('./payrollCalc');

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const id = (v) => { if (typeof v !== 'string' || !mongoose.isValidObjectId(v)) throw fail('Not found.', 404); return v; };
const money = (v, what, min = 0) => { const n = Math.round(Number(v || 0)); if (typeof v === 'object' || !Number.isFinite(n) || n < min || n > 1e7) throw fail(`Enter ${what}${min ? ' more than zero' : ''}.`); return n; };
const day = (v) => {
  const key = v || istKey(new Date());
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(Date.parse(key)) || key < '2000-01-01') throw fail('Pick a valid date.');
  if (key > istKey(new Date())) throw fail('The date cannot be in the future.');
  return new Date(`${key}T12:00:00+05:30`);
};
const condition = (v) => (CompanyAsset.CONDITIONS.includes(v) ? v : 'Good');
const who = (p) => (p?.name ? { id: String(p._id), name: p.name, role: p.role, status: p.status } : p ? { id: String(p._id || p), name: 'Removed employee' } : null);
const PEOPLE = (path) => ({ path, select: 'name role status', options: { includeDeleted: true } });

const show = (a, full) => ({
  id: String(a._id), type: a.type, name: a.name, serial: a.serial, value: a.value, note: a.note, status: a.status, condition: a.condition, holder: who(a.holder), givenOn: a.givenOn,
  owed: a.charges.filter((c) => c.status === 'DUE').reduce((s, c) => s + c.amount, 0),
  ...(full && {
    history: [...a.history].reverse().map((h) => ({ at: h.at, action: h.action, person: h.person?.name || '', by: h.by?.name || '', condition: h.condition || '', note: h.note || '' })),
    charges: a.charges.map((c) => ({ id: String(c._id), person: who(c.person), amount: c.amount, reason: c.reason || '', status: c.status, at: c.at, note: c.note || '' })),
  }),
});

exports.list = async () => (await CompanyAsset.find().populate(PEOPLE('holder')).sort({ status: 1, type: 1, name: 1 }).limit(5000).lean()).map((a) => show(a));
exports.one = async (assetId) => {
  const a = await CompanyAsset.findById(id(assetId)).populate([PEOPLE('holder'), PEOPLE('history.person'), PEOPLE('history.by'), PEOPLE('charges.person')]).lean();
  if (!a) throw fail('That item was not found.', 404);
  return show(a, true);
};
/** Everything one person has now, and everything they had. */
exports.ofPerson = async (userId) => {
  const rows = await CompanyAsset.find({ $or: [{ holder: userId }, { 'history.person': userId }, { 'charges.person': userId }] }).populate(PEOPLE('holder')).lean();
  const mine = (c) => String(c.person) === String(userId);
  return rows.map((a) => ({
    ...show(a), has: a.status === 'GIVEN' && String(a.holder?._id || a.holder) === String(userId),
    charges: a.charges.filter(mine).map((c) => ({ id: String(c._id), amount: c.amount, reason: c.reason || '', status: c.status, at: c.at, note: c.note || '' })),
    last: a.history.filter(mine).slice(-1).map((h) => ({ at: h.at, action: h.action, condition: h.condition || '', note: h.note || '' }))[0] || null,
  })).sort((a, b) => Number(b.has) - Number(a.has));
};

const save = async (work) => {
  try { return await work(); } catch (e) {
    if (e.code === 11000) throw fail('An item of this type with the same serial number is already in the list.', 409);
    throw e;
  }
};
const fields = (b) => {
  const type = CompanyAsset.TYPES.includes(b?.type) ? b.type : null;
  const name = text(b?.name, 120);
  if (!type) throw fail('Pick what kind of item it is.');
  if (!name) throw fail('Write what the item is, for example "Dell Latitude 3420".');
  return { type, name, serial: text(b.serial, 80).toUpperCase(), value: money(b.value, 'the value'), note: text(b.note) };
};

exports.add = async (body, user) => {
  const doc = await save(() => CompanyAsset.create({ ...fields(body), condition: condition(body.condition), createdBy: user._id, history: [{ at: new Date(), by: user._id, action: 'ADDED', condition: condition(body.condition) }] }));
  if (!body.holder) return { id: String(doc._id) };
  try { return await exports.give(String(doc._id), body, user); } catch (e) { await CompanyAsset.deleteOne({ _id: doc._id }); throw e; }
};
exports.edit = async (assetId, body) => {
  const a = await save(() => CompanyAsset.findByIdAndUpdate(id(assetId), { $set: fields(body) }, { new: true }));
  if (!a) throw fail('That item was not found.', 404);
  return { id: String(a._id) };
};

exports.give = async (assetId, body, user) => {
  if (typeof body?.holder !== 'string' || !mongoose.isValidObjectId(body.holder)) throw fail('Pick who gets it.');
  const p = await User.findById(body.holder).select('name status noticeUntil role').lean();
  if (!p || !WORKING.includes(p.status) || p.role === 'VENDOR') throw fail('Pick someone who works here now.');
  if (p.noticeUntil) throw fail(`${p.name} is leaving, so nothing new can be given to them.`);
  const at = day(body.date);
  const a = await CompanyAsset.findOneAndUpdate({ _id: id(assetId), status: 'IN_STOCK' }, {
    $set: { status: 'GIVEN', holder: p._id, givenOn: at, condition: condition(body.condition) },
    $push: { history: { at, by: user._id, action: 'GIVEN', person: p._id, condition: condition(body.condition), note: text(body.handNote) } },
  }, { new: true });
  if (!a) throw fail('This item is not in stock. Take it back from the person who has it first.', 409);
  return { id: String(a._id), employee: p._id };
};

/** Back in stock, or lost. Damage or loss can be charged to the person who had it. */
exports.takeBack = async (assetId, body, user) => {
  const lost = body?.lost === true;
  const at = day(body?.date);
  const charge = body?.charge ? money(body.charge, 'the amount to charge', 1) : 0;
  const note = text(body?.handNote);
  if ((lost || charge) && !note) throw fail(lost ? 'Write how it was lost.' : 'Write what the charge is for.');
  const cur = await CompanyAsset.findOne({ _id: id(assetId), status: 'GIVEN' }).select('holder condition').lean();
  if (!cur) throw fail('Nobody has this item now. Refresh the page.', 409);
  const state = lost ? cur.condition : condition(body?.condition);
  const a = await CompanyAsset.findOneAndUpdate({ _id: assetId, status: 'GIVEN', holder: cur.holder }, {
    $set: { status: lost ? 'LOST' : 'IN_STOCK', holder: null, givenOn: null, condition: state },
    $push: { history: { at, by: user._id, action: lost ? 'LOST' : 'RETURNED', person: cur.holder, condition: state, note }, ...(charge && { charges: { person: cur.holder, amount: charge, reason: note, at: new Date(), by: user._id } }) },
  }, { new: true });
  if (!a) throw fail('This item just changed. Refresh the page.', 409);
  return { id: String(a._id), employee: cur.holder };
};

/** No longer used, or found again. */
exports.mark = async (assetId, body, user) => {
  const to = { RETIRED: ['IN_STOCK', 'LOST'], IN_STOCK: ['LOST', 'RETIRED'] }[body?.status];
  if (!to) throw fail('Pick what happened to it.');
  const a = await CompanyAsset.findOneAndUpdate({ _id: id(assetId), status: { $in: to } }, { $set: { status: body.status }, $push: { history: { at: new Date(), by: user._id, action: body.status === 'RETIRED' ? 'RETIRED' : 'BACK_IN_STOCK', note: text(body.handNote) } } }, { new: true });
  if (!a) throw fail('Take it back from the person who has it first.', 409);
  return { id: String(a._id) };
};
