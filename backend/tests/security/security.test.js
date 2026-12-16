/**
 * Security regression tests (SECURITY_AUDIT_REPORT.md).
 *
 * Runs against a LOCAL TEST API only, with the seeded @test.local users.
 *   API_BASE       default http://localhost:5050/api
 *   TEST_PASSWORD  password of the seeded test users (never printed)
 *
 * Run:  node --test tests/security/
 * No extra dependencies: node:test + global fetch (Node 18+).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const API = process.env.API_BASE || 'http://localhost:5050/api';
const ORIGIN = API.replace(/\/api$/, '');
const PASS = process.env.TEST_PASSWORD;
if (!PASS) throw new Error('Set TEST_PASSWORD to the seeded test users\' password.');
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(API + '/')) throw new Error('API_BASE must be a local test server.');

const tokens = {};
const ids = {};
const req = async (method, url, who, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (who) headers.Authorization = `Bearer ${tokens[who]}`;
  const res = await fetch(API + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await res.json(); } catch { /* not json */ }
  return { status: res.status, data, headers: res.headers };
};
const login = async (who, email = `${who}@test.local`, password = PASS) => {
  const r = await req('POST', '/auth/login', null, { login: email, password });
  assert.equal(r.status, 200, `login ${email}: ${r.data?.message}`);
  tokens[who] = r.data.token;
  ids[who] = r.data._id;
  return r.data;
};

const orderBody = (extra = {}) => ({
  clientSnapshot: { name: 'Sec Test Client', phone: `98${String(Date.now()).slice(-8)}`, company: 'Sec Test Co' },
  lineItems: [{ description: 'Flex banner', quantity: 1, unitPrice: 10000, gstRate: 18 }],
  ...extra,
});

test.before(async () => {
  for (const who of ['admin', 'exec', 'ravi', 'hr', 'manager']) await login(who);
});

// ── Unit: request sanitizer ───────────────────────────────────────────────────
test('sanitizer strips Mongo operators and prototype keys, keeps normal and dotted fields', () => {
  const { sanitize } = require('../../src/api/middlewares/sanitize');
  const input = JSON.parse('{"a":1,"$where":"x","b":{"$ne":null,"c":2},"__proto__":{"p":1},"constructor":{"prototype":{"q":1}},"list":[{"$gt":""},{"ok":1}],"addr.city":"Pune","x.__proto__.y":1,"z.$set":1}');
  const out = sanitize(input);
  assert.deepEqual(out, { a: 1, b: { c: 2 }, list: [{}, { ok: 1 }], 'addr.city': 'Pune' });
  assert.equal({}.p, undefined);
});

test('multipart bodies are sanitized after multer parses them', async () => {
  const { withSanitizer } = require('../../src/core/middlewares/upload.middleware');
  const fakeMulter = withSanitizer({
    any: () => (req, res, cb) => { req.body = { email: { $ne: null }, name: 'ok', 'a.__proto__.b': 1 }; cb(); },
    single() {}, array() {}, fields() {}, none() {},
  });
  const req = {};
  await new Promise((resolve) => fakeMulter.any()(req, {}, resolve));
  assert.deepEqual(req.body, { email: {}, name: 'ok' });
});

test('login rejects non-string credentials with 400 (no operator injection)', async () => {
  const r = await req('POST', '/auth/login', null, { login: { $gt: '' }, password: { $gt: '' } });
  assert.equal(r.status, 400);
});

// ── Orders: mass assignment / fake payment ────────────────────────────────────
let execOrderId;
test('order create ignores client-sent payment, approval and ownership fields', async () => {
  const r = await req('POST', '/orders', 'exec', orderBody({
    paymentRecords: [{ amount: 11800, method: 'Cash', status: 'Verified' }],
    totalPaid: 11800, paymentStatus: 'Paid', advanceApproved: true, verificationStatus: 'Verified',
    orderNumber: 'ORD-HACKED-1', salesExec: ids.ravi, fieldExec: ids.ravi, fieldShare: 1,
  }));
  assert.equal(r.status, 201, r.data?.message);
  const o = r.data.data;
  execOrderId = o._id;
  assert.equal(o.totalPaid, 0);
  assert.equal(o.paymentStatus, 'Unpaid');
  assert.notEqual(o.advanceApproved, true);
  assert.notEqual(o.orderNumber, 'ORD-HACKED-1');
  assert.equal(String(o.salesExec?._id || o.salesExec), ids.exec);
  assert.ok(!o.fieldExec);
  assert.equal((o.paymentRecords || []).filter((p) => p.status === 'Verified').length, 0);
});

test('order edit cannot change status, owner or payment records', async () => {
  const before = (await req('GET', `/orders/${execOrderId}`, 'admin')).data.data;
  const r = await req('PATCH', `/orders/${execOrderId}`, 'exec', {
    status: 'Completed', salesExec: ids.ravi, totalPaid: 99999, advanceApproved: true,
    paymentRecords: [{ amount: 11800, method: 'Cash', status: 'Verified' }],
    'paymentRecords.0.status': 'Verified', notes: 'edited by sec test',
  });
  assert.ok(execOrderId, 'order from the previous test');
  assert.equal(r.status, 200, r.data?.message);
  const after = (await req('GET', `/orders/${execOrderId}`, 'admin')).data.data;
  assert.equal(after.status, before.status);
  assert.equal(String(after.salesExec?._id || after.salesExec), ids.exec);
  assert.equal(after.totalPaid, 0);
  assert.notEqual(after.advanceApproved, true);
  assert.equal(after.notes, 'edited by sec test'); // the edit itself was applied
});

test('line items cannot be force-completed by roles outside operations or design', async () => {
  assert.ok(execOrderId);
  const before = (await req('GET', `/orders/${execOrderId}`, 'admin')).data.data;
  assert.equal((await req('PATCH', `/orders/${execOrderId}/line-items/0`, 'exec', { designerStatus: 'Design Completed' })).status, 403);
  const empty = await req('PATCH', `/orders/${execOrderId}/line-items/0`, 'exec', {});
  assert.equal(empty.status, 200);
  assert.equal((await req('GET', `/orders/${execOrderId}`, 'admin')).data.data.status, before.status);
  const r = await req('PATCH', `/orders/${execOrderId}/line-items/0`, 'hr', { serviceStatus: 'completed' });
  assert.equal(r.status, 403);
  const after = (await req('GET', `/orders/${execOrderId}`, 'admin')).data.data;
  assert.notEqual(after.status, 'Completed');
});

// ── Payments ──────────────────────────────────────────────────────────────────
test('payments: amount must be a positive number', async () => {
  assert.ok(execOrderId);
  for (const amount of [-500, 0, 'abc']) {
    const r = await req('POST', `/orders/${execOrderId}/payments`, 'exec', { amount, method: 'Cash', proofUrl: '/uploads/payments/proofs/x.png' });
    assert.equal(r.status, 400, `amount ${amount} -> ${r.status}`);
  }
});

test('payments: proof link must be http(s) or an uploaded file, never javascript:', async () => {
  const r = await req('POST', `/orders/${execOrderId}/payments`, 'exec', { amount: 100, method: 'Cash', proofUrl: 'javascript:alert(document.domain)' });
  assert.equal(r.status, 400);
});

let execPaymentId;
test('payments: exec can record on own order; another exec cannot record on it or read it', async () => {
  const ok = await req('POST', '/payments', 'exec', { orderId: execOrderId, amount: 6000, method: 'Cash', proofUrl: '/uploads/payments/proofs/x.png' });
  assert.equal(ok.status, 201, ok.data?.message);
  execPaymentId = ok.data.data.payment._id;
  const other = await req('POST', '/payments', 'ravi', { orderId: execOrderId, amount: 6000, method: 'Cash', proofUrl: '/uploads/payments/proofs/x.png' });
  assert.equal(other.status, 403);
  const read = await req('GET', `/payments/${execPaymentId}`, 'ravi');
  assert.equal(read.status, 403);
  const own = await req('GET', `/payments/${execPaymentId}`, 'exec');
  assert.equal(own.status, 200);
});

test('payments: a payment can be verified only once (no double count)', async () => {
  const [a, b] = await Promise.all([
    req('POST', `/payments/${execPaymentId}/verify`, 'manager'),
    req('POST', `/payments/${execPaymentId}/verify`, 'admin'),
  ]);
  assert.deepEqual([a.status, b.status].filter((s) => s === 200).length, 1, `${a.status}/${b.status}`);
});

// ── HR cannot take over CEO / MD accounts ─────────────────────────────────────
let ceoId;
test('HR cannot reset, suspend or edit a CEO account', async () => {
  const phone = `97${String(Date.now()).slice(-8)}`;
  const c = await req('POST', '/employees', 'admin', { name: 'Sec Test CEO', email: `ceo.${Date.now()}@test.local`, phone, role: 'CEO', department: 'Management' });
  assert.equal(c.status, 201, c.data?.message);
  ceoId = c.data.employee._id;
  assert.equal((await req('POST', `/employees/${ceoId}/reset-password`, 'hr')).status, 403);
  assert.equal((await req('POST', `/auth/reset-password/${ceoId}`, 'hr')).status, 403);
  assert.equal((await req('PUT', `/employees/${ceoId}/status`, 'hr', { status: 'SUSPENDED' })).status, 403);
  assert.equal((await req('PUT', `/employees/${ceoId}`, 'hr', { email: 'hr-owned@test.local' })).status, 403);
  // Admin can still manage it
  assert.equal((await req('PUT', `/employees/${ceoId}/status`, 'admin', { status: 'ACTIVE' })).status, 200);
});

test('HR cannot promote itself or anyone to ADMIN/CEO', async () => {
  const self = await req('POST', `/employees/${ids.hr}/promote`, 'hr', { newRole: 'ADMIN', reason: 'sec test' });
  assert.equal(self.status, 403);
  const other = await req('POST', `/employees/${ids.ravi}/promote`, 'hr', { newRole: 'CEO', reason: 'sec test' });
  assert.equal(other.status, 403);
  const me = await req('GET', '/auth/me', 'hr');
  assert.equal(me.data.role, 'HR');
});

test('HR can still reset an ordinary employee password', async () => {
  const phone = `96${String(Date.now()).slice(-8)}`;
  const c = await req('POST', '/employees', 'hr', { name: 'Sec Test Exec', email: `exec.${Date.now()}@test.local`, phone, role: 'SALES_EXEC', department: 'Sales' });
  assert.equal(c.status, 201, c.data?.message);
  assert.notEqual(c.data.loginCredentials.password, 'GMS@1234', 'new accounts get a random temporary password');
  const reset = await req('POST', `/employees/${c.data.employee._id}/reset-password`, 'hr');
  assert.equal(reset.status, 200);
  const temp = reset.data.tempPassword;
  assert.ok(temp && temp !== 'GMS@1234');
  // The first-login flow: sign in with the temporary password, then set your own.
  const first = await login('newhire', c.data.employee.email, temp);
  assert.equal(first.mustChangePassword, true);
  // H6: until the person sets their own password, the server refuses everything but /auth/me and change-password.
  for (const [method, url] of [['GET', '/orders'], ['GET', '/prospects'], ['POST', '/attendance/me/check-in'], ['GET', '/notifications'], ['GET', '/employees']]) {
    const blocked = await req(method, url, 'newhire', method === 'POST' ? {} : undefined);
    assert.equal(blocked.status, 403, `${method} ${url} must be refused while the password is temporary`);
    assert.equal(blocked.data?.code, 'PASSWORD_CHANGE_REQUIRED');
  }
  assert.equal((await req('GET', '/auth/me', 'newhire')).status, 200, 'can still read own profile');
  const weak = await req('POST', '/auth/change-password', 'newhire', { currentPassword: temp, newPassword: 'short' });
  assert.equal(weak.status, 400);
  const ok = await req('POST', '/auth/change-password', 'newhire', { currentPassword: temp, newPassword: 'Sec-Test-Pass-2026' });
  assert.equal(ok.status, 200, ok.data?.message);
  // The fresh token from the change works everywhere.
  tokens.newhire = ok.data.token;
  assert.equal((await req('GET', '/orders', 'newhire')).status, 200, 'normal access once the password is changed');
});

// ── Bulk order import (H5): Admin and Accounts only ──────────────────────────
test('bulk order import is limited to Admin and Accounts', async () => {
  await login('accounts');
  const row = [{ 'Client Name': 'Sec Bulk Client', 'Mobile Number': `93${String(Date.now()).slice(-8)}`, 'Order Value': 1000 }];
  for (const who of ['exec', 'manager', 'hr']) {
    const r = await req('POST', '/orders/bulk', who, row);
    assert.equal(r.status, 403, `${who} must not bulk-import orders`);
  }
  for (const who of ['admin', 'accounts']) {
    const r = await req('POST', '/orders/bulk', who, []);
    assert.notEqual(r.status, 403, `${who} may bulk-import orders`);
    assert.ok(r.status < 500, `${who}: ${r.status} ${r.data?.message}`);
  }
});

// ── Location history (timeline) ───────────────────────────────────────────────
test('timeline: an exec sees only their own day, a manager/admin can see others', async () => {
  assert.equal((await req('GET', `/timeline/employee/${ids.exec}/daily`, 'exec')).status, 200);
  assert.equal((await req('GET', `/timeline/employee/${ids.ravi}/daily`, 'exec')).status, 403);
  assert.equal((await req('GET', `/timeline/employee/${ids.ravi}/daily`, 'admin')).status, 200);
});

// ── Telephony webhook (public route) ──────────────────────────────────────────
test('telephony webhook needs the shared secret when TELEPHONY_WEBHOOK_SECRET is set', { skip: !process.env.TELEPHONY_WEBHOOK_SECRET && 'TELEPHONY_WEBHOOK_SECRET not set for this run' }, async () => {
  const url = `${API}/telecrm/webhook/EXOTEL`;
  const body = JSON.stringify({ CallSid: 'sec-test-none', Status: 'completed', To: 'x' });
  const post = (headers = {}, q = '') => fetch(url + q, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  assert.equal((await post()).status, 401);
  assert.equal((await post({ 'X-Webhook-Secret': 'wrong' })).status, 401);
  assert.ok([200, 202].includes((await post({ 'X-Webhook-Secret': process.env.TELEPHONY_WEBHOOK_SECRET })).status));
  assert.ok([200, 202].includes((await post({}, `?token=${encodeURIComponent(process.env.TELEPHONY_WEBHOOK_SECRET)}`)).status));
});

// ── Uploaded files ────────────────────────────────────────────────────────────
test('uploaded SVG/HTML files are served with a sandboxing CSP', async () => {
  const dir = path.join(__dirname, '../../public/uploads/others');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `sec-test-${Date.now()}.svg`);
  fs.writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  try {
    const res = await fetch(`${ORIGIN}/uploads/others/${path.basename(file)}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  } finally { fs.unlinkSync(file); }
});

// ── Earlier fixes still hold (AUDIT_REPORT.md S4, S12) ────────────────────────
test('regression: /auth/setup does not disclose admin credentials', async () => {
  const r = await req('GET', '/auth/setup');
  assert.equal(r.status, 409);
  assert.ok(!JSON.stringify(r.data).includes('password'));
});

test('regression: no token or a forged token is rejected', async () => {
  assert.equal((await req('GET', '/auth/me')).status, 401);
  const forged = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEifQ.c2lnbmF0dXJl';
  const r = await fetch(API + '/auth/me', { headers: { Authorization: `Bearer ${forged}` } });
  assert.equal(r.status, 401);
});
