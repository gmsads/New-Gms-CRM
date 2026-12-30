// Who may give up a client's balance, or let a client with old dues order again, and up to what amount.
// CEO, MD and Admin have no limit. Above the limit their approval is needed.
const LIMITS = { ACCOUNTS: 5000, BRANCH_HEAD: 25000 };
const isTop = (user) => ['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(user?.role); // CEO and MD sign in as ADMIN
const TOP = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const limitOf = (user) => (isTop(user) ? Infinity : LIMITS[user?.role] || 0);
const FAULTS = { OURS: 'Our company', CLIENT: 'Client', BOTH: 'Both' };
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const r2 = (n) => Math.round(n * 100) / 100;
const fail = (message, status = 400) => Object.assign(new Error(message), { status, statusCode: status });
const textOf = (v, what = 'reason') => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) throw fail(`Write the ${what}.`);
  if (t.length > 500) throw fail(`Keep the ${what} under 500 letters.`);
  return t;
};
module.exports = { LIMITS, TOP, isTop, limitOf, FAULTS, inr, r2, fail, textOf };
