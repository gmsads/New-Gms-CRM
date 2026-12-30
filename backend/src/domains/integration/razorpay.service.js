/**
 * razorpay.service.js
 * Payment links for orders. Money is recorded once per Razorpay payment, through the same steps
 * as a payment typed by hand, whether Razorpay told us or we asked.
 */
const { contactOf } = require('../orders/orderOwner');
const crypto = require('crypto');
const IntegrationRegistry = require('./models/integrationRegistry.model');
const PaymentLink = require('./models/paymentLink.model');
const { cleanPhone, cleanEmail, str } = require('./leadSources');
const { withCode } = require('./crmEvents');
const { call, parse } = require('./outbound');
const { decrypt } = require('../../utils/secretBox');

const API = 'https://api.razorpay.com/v1';
const DAY = 864e5;
const CHECK_EVERY = 30 * 60e3;
const DEFAULTS = { expiryDays: 7, acceptPartial: false, notifySms: false, notifyEmail: false, remind: false, autoVerify: false };
const no = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const isTest = (keyId) => /^rzp_test_/.test(keyId || '');

const find = () => IntegrationRegistry.findOne({ provider: 'RAZORPAY', tenantId: null }).lean();
const options = (doc) => ({ ...DEFAULTS, ...(doc?.config?.options || {}) });
const isReady = (doc) => Boolean(doc?.status === 'CONNECTED' && doc.isActive && doc.config?.keyId && decrypt(doc.config.keySecret));

/** One request to Razorpay. Throws a plain reason; err.reached says whether it may have been acted on. */
async function ask({ keyId, keySecret }, method, path, body) {
  let res;
  try {
    res = await call(`${API}${path}`, { method, headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  } catch (err) { throw Object.assign(no('Could not reach Razorpay. Try again in a minute.', 502), { reached: err.reached }); }
  const data = parse(res.text);
  if (res.status >= 200 && res.status < 300 && data) return data;
  if (res.status === 401) throw no('Razorpay did not accept this Key ID and Key Secret.');
  const said = str(data?.error?.description, 200);
  throw Object.assign(no(said ? `Razorpay says: ${said}` : `Razorpay could not do this (${res.status}).`, 502), { reached: res.status >= 500 });
}
const keysOf = (doc) => ({ keyId: doc.config.keyId, keySecret: decrypt(doc.config.keySecret) });
const checkKeys = (keys) => ask(keys, 'GET', '/payments?count=1');

const view = (l) => ({ id: l._id, amount: l.amount, amountPaid: l.amountPaid, status: l.status, url: l.shortUrl, test: l.test, expiresAt: l.expiresAt, createdAt: l.createdAt, by: l.createdByName, open: Boolean(l.openFor) && l.status !== 'creating' });

async function createLink(order, amountGiven, user) {
  const doc = await find();
  if (!isReady(doc)) throw no('Razorpay is not set up. An admin can add it in Settings, then Integrations.');
  if (order.status === 'Cancelled') throw no('This order is cancelled.', 422);
  const due = Math.round(((order.grandTotal || 0) - (order.totalPaid || 0) - (order.settledAmount || 0)) * 100);
  const paise = Math.round(Number(amountGiven) * 100);
  if (due <= 0) throw no('This order has nothing left to pay.', 422);
  if (!Number.isFinite(paise) || paise < 100) throw no('Enter an amount of ₹1 or more.');
  if (paise > due) throw no(`Only ${rupees(due / 100)} is left to pay on this order.`);

  await PaymentLink.init(); // the unique index is what stops two open links
  const old = await PaymentLink.findOne({ openFor: String(order._id) });
  if (old) {
    const stuck = old.status === 'creating' && Date.now() - old.createdAt > 60e3;
    const over = old.expiresAt && old.expiresAt < new Date();
    if (!stuck && !over) throw no(old.status === 'creating' ? 'A link for this order is being made. Wait a moment.' : `This order already has an open link for ${rupees(old.amount)}. Cancel it to make a new one.`, 409);
    await PaymentLink.updateOne({ _id: old._id }, { $set: { status: stuck ? 'failed' : 'expired' }, $unset: { openFor: 1 } });
  }

  const o = options(doc);
  const keys = keysOf(doc);
  const expiresAt = new Date(Date.now() + o.expiryDays * DAY);
  let link;
  try {
    link = await PaymentLink.create({ order: order._id, openFor: String(order._id), amount: paise / 100, keyId: keys.keyId, test: isTest(keys.keyId), expiresAt, createdBy: user._id, createdByName: user.name });
  } catch (err) { if (err.code === 11000) throw no('A link for this order is being made. Wait a moment.', 409); throw err; }

  const c = order.clientSnapshot || {};
  const phone = withCode(cleanPhone(c.phone)); const email = cleanEmail(c.email);
  const customer = { ...(str(c.name) && { name: str(c.name, 100) }), ...(phone && { contact: phone }), ...(email && { email }) };
  try {
    const made = await ask(keys, 'POST', '/payment_links', {
      amount: paise, currency: 'INR', accept_partial: o.acceptPartial, reference_id: String(link._id),
      description: `Payment for order ${order.orderNumber || ''}`.trim(), expire_by: Math.floor(expiresAt.getTime() / 1000),
      ...(Object.keys(customer).length && { customer }),
      notify: { sms: Boolean(o.notifySms && phone), email: Boolean(o.notifyEmail && email) }, reminder_enable: o.remind,
      notes: { order: str(order.orderNumber, 100) },
    });
    if (!/^plink_\w+$/.test(made.id || '') || !/^https:\/\//.test(made.short_url || '')) throw no('Razorpay answered without a link. Try again.', 502);
    return view(await PaymentLink.findByIdAndUpdate(link._id, { $set: { plinkId: made.id, shortUrl: made.short_url, status: 'created', nextCheckAt: new Date(Date.now() + CHECK_EVERY) } }, { returnDocument: 'after' }).lean());
  } catch (err) {
    await PaymentLink.updateOne({ _id: link._id }, { $set: { status: 'failed' }, $unset: { openFor: 1 } });
    throw err;
  }
}

const listLinks = async (orderId) => (await PaymentLink.find({ order: orderId, status: { $nin: ['failed', 'creating'] } }).sort({ createdAt: -1 }).limit(10).lean()).map(view);

const CLOSED = ['paid', 'expired', 'cancelled'];
async function setStatus(link, status, amountPaid) {
  const closed = CLOSED.includes(status);
  await PaymentLink.updateOne({ _id: link._id, ...(status !== 'paid' && { status: { $ne: 'paid' } }) }, {
    $set: { status, ...(closed && { nextCheckAt: null }) }, ...(amountPaid >= 0 && { $max: { amountPaid } }), ...(closed && { $unset: { openFor: 1 } }),
  });
}

/** Asks Razorpay about one link and records any payment it reports. */
async function refresh(link) {
  const { save, work } = require('./leadIntake.service');
  const doc = await find();
  if (!doc?.config?.keyId || doc.config.keyId !== link.keyId || !link.plinkId) throw no('This link was made with a different Razorpay key, so it cannot be checked here.');
  const now = await ask(keysOf(doc), 'GET', `/payment_links/${link.plinkId}`);
  for (const p of Array.isArray(now.payments) ? now.payments : []) {
    const id = str(p?.payment_id || p?.id, 60);
    if (!id || p.status !== 'captured') continue;
    const row = await save('RAZORPAY', trim({ event: 'checked', link: now, payment: { ...p, id, currency: now.currency } }), { externalId: id });
    if (row) await work(row);
  }
  if (['created', 'partially_paid', ...CLOSED].includes(now.status)) await setStatus(link, now.status, (Number(now.amount_paid) || 0) / 100);
}

async function cancelLink(link) {
  const doc = await find();
  if (!doc?.config?.keyId || doc.config.keyId !== link.keyId) throw no('This link was made with a different Razorpay key. Cancel it in Razorpay.');
  try { await ask(keysOf(doc), 'POST', `/payment_links/${link.plinkId}/cancel`); } catch (err) { await refresh(link).catch(() => {}); throw err; } // perhaps it was just paid
  await setStatus(link, 'cancelled');
}

/** Only what is needed to record the money: no card, bank or contact details are kept. */
const trim = ({ event, link, payment }) => ({
  event,
  link: link && { id: link.id, reference_id: link.reference_id, status: link.status, amount: link.amount, amount_paid: link.amount_paid },
  payment: payment && { id: payment.id, amount: payment.amount, currency: payment.currency, method: payment.method, status: payment.status, created_at: payment.created_at },
});

function signedOk(raw, given, secret) {
  if (!raw || !/^[a-f\d]{64}$/i.test(given || '')) return false;
  return crypto.timingSafeEqual(crypto.createHmac('sha256', secret).update(raw).digest(), Buffer.from(given, 'hex'));
}

/** What to save from a message, or null when it is not about a payment link. */
function readEvent(body) {
  const event = str(body?.event, 60);
  if (!/^payment_link\./.test(event)) return null;
  const link = body.payload?.payment_link?.entity; const payment = body.payload?.payment?.entity;
  if (!link?.id) return null;
  const paid = ['payment_link.paid', 'payment_link.partially_paid'].includes(event);
  if (paid && !payment?.id) return null;
  return { data: trim({ event, link, payment: paid ? payment : null }), externalId: paid ? String(payment.id) : `${event}:${link.id}` };
}

async function tellMoney(title, message, link, extra = []) {
  const User = require('../users/user.model');
  const Notification = require('../hr/notification.model');
  const people = await User.find({ role: { $in: ['ADMIN', 'ACCOUNTS'] }, status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').limit(20).lean();
  const ids = [...new Set([...people.map((p) => p._id), ...extra].map(String))];
  await Notification.insertMany(ids.map((recipient) => ({ recipient, type: 'System', priority: 'HIGH', link, title: title.slice(0, 120), message: message.slice(0, 300) })));
}

/**
 * Records one payment on its order. Safe to run again after any interruption: it looks at what
 * is already there and finishes the rest.
 */
async function record(link, payment, doc) {
  const Payment = require('../payments/payment.model');
  const Order = require('../orders/order.model');
  const { recordPayment, verifyPayment } = require('../../workflows/payment.workflow');
  const amount = Number(payment.amount) / 100;
  let done = await Payment.findOne({ reference: payment.id, order: link.order });
  let fresh = false;
  if (!done) {
    const order = await Order.findById(link.order).select('grandTotal totalPaid').lean();
    const left = order ? (order.grandTotal || 0) - (order.totalPaid || 0) : 0;
    done = (await recordPayment({
      orderId: String(link.order), amount, method: 'Razorpay', reference: payment.id, proofUrl: link.shortUrl || 'https://dashboard.razorpay.com/app/paymentlinks', proofType: 'Receipt',
      paymentType: !order?.totalPaid && amount < left ? 'Advance' : amount >= left ? 'Final' : 'Partial', confirmExtra: true, notes: `Paid online (${str(payment.method, 30) || 'Razorpay'})`,
    }, { _id: link.createdBy, name: 'Razorpay', role: 'SYSTEM' })).payment;
    fresh = true;
  } else {
    // An earlier try stopped half way: the payment exists but the order does not show it yet.
    const order = await Order.findById(link.order);
    const rec = order?.paymentRecords.find((r) => String(r.paymentId) === String(done._id));
    if (order && !rec) { order.paymentRecords.push({ amount: done.amount, method: done.method, proofUrl: done.proofUrl, receivedAt: done.collectedAt, receivedBy: done.collectedBy, paymentId: done._id, status: 'Pending' }); await order.save(); }
    if (done.status === 'Verified' && (!rec || rec.status === 'Pending')) { await Payment.updateOne({ _id: done._id }, { $set: { status: 'Pending' } }); done.status = 'Pending'; }
  }
  const o = options(doc);
  let verified = done.status === 'Verified';
  if (o.autoVerify && o.autoVerifyBy && done.status === 'Pending') {
    await verifyPayment(done._id, { _id: o.autoVerifyBy, name: 'Razorpay', role: 'ADMIN' });
    verified = true;
    const order = await Order.findById(link.order).select('orderNumber').lean();
    await require('../../guards/audit.helper').createAuditLog({ action: 'PAYMENT_AUTO_VERIFIED', performedBy: { _id: o.autoVerifyBy }, newValue: { orderNumber: order?.orderNumber, paymentNumber: done.paymentNumber, amount } });
  }
  return { fresh, verified, amount };
}

/** One saved message from Razorpay. Called by leadIntake.work. */
async function handle(row, data, doc) {
  const Order = require('../orders/order.model');
  const ref = str(data.link?.reference_id, 40);
  const link = /^[a-f\d]{24}$/i.test(ref) ? await PaymentLink.findById(ref).lean() : null;
  if (!link || (link.plinkId && link.plinkId !== data.link.id)) return { status: 'paused', why: 'This link was not made in the CRM.' };
  if (!link.plinkId) await PaymentLink.updateOne({ _id: link._id }, { $set: { plinkId: data.link.id } });
  const order = await Order.findById(link.order).select('orderNumber salesExec handledBy').lean();
  const number = order?.orderNumber || 'a deleted order';

  if (!data.payment) {
    await setStatus(link, data.event === 'payment_link.cancelled' ? 'cancelled' : 'expired');
    return { status: 'added', name: number, why: data.event === 'payment_link.cancelled' ? 'Link cancelled.' : 'Link expired without payment.' };
  }
  const amount = Number(data.payment.amount) / 100;
  const name = `${rupees(amount)} for ${number}`;
  const after = data.link.status === 'paid' || data.event === 'payment_link.paid' ? 'paid' : 'partially_paid';
  const paidSoFar = (Number(data.link.amount_paid) || 0) / 100;
  if (data.payment.status !== 'captured' || data.payment.currency !== 'INR' || !(amount > 0)) return { status: 'check', name, why: 'Razorpay sent a payment that is not finished or not in rupees.', told: true };
  if (link.test) { await setStatus(link, after, paidSoFar); return { status: 'test', name, why: 'Test payment. No real money, so it was not added to the order.' }; }

  try {
    const r = await record(link, data.payment, doc);
    await setStatus(link, after, paidSoFar);
    if (r.fresh) await tellMoney(`${rupees(amount)} received online`, `For order ${number}. ${r.verified ? 'Confirmed automatically.' : 'Please verify it.'}`, r.verified ? '/orders' : '/payments', [link.createdBy, contactOf(order)].filter(Boolean)).catch((e) => console.error('[Razorpay] alert:', e.message));
    return { status: 'added', name, why: r.verified ? 'Added to the order and confirmed.' : 'Added to the order. Waiting for someone to verify it.' };
  } catch (err) {
    if (!(err.statusCode >= 400 && err.statusCode < 500) || err.statusCode === 409) throw err; // try again later
    await setStatus(link, after, paidSoFar);
    await tellMoney('Online payment needs checking', `${name} (${data.payment.id}) was paid but could not be added: ${err.message}`, '/settings/integrations').catch(() => {});
    return { status: 'check', name, why: `The money was paid, but the order did not accept it: ${err.message}`, told: true };
  }
}

/** Looks at open links now and then, so a payment is found even if Razorpay's message never came. */
async function checkOpen() {
  if (!isReady(await find())) return;
  for (let i = 0; i < 20; i += 1) {
    const link = await PaymentLink.findOneAndUpdate({ nextCheckAt: { $ne: null, $lte: new Date() } }, { $set: { nextCheckAt: new Date(Date.now() + CHECK_EVERY) } }, { sort: { nextCheckAt: 1 }, returnDocument: 'after' }).lean();
    if (!link) return;
    try { await refresh(link); } catch (err) { console.error('[Razorpay] check:', err.message); }
    // Long past its end and still not settled: stop asking.
    if (link.expiresAt && Date.now() - link.expiresAt > 2 * DAY) await setStatus(link, 'expired');
  }
}

module.exports = { DEFAULTS, find, options, isReady, isTest, checkKeys, createLink, listLinks, cancelLink, refresh, view, signedOk, readEvent, handle, checkOpen };
