// The audit log says that a private detail was changed, never what it was.
const PRIVATE = new Set([
  'pan', 'panno', 'pannumber', 'pancard', 'pancardnumber',
  'aadhaar', 'aadhaarno', 'aadhaarnumber', 'aadhar', 'aadharno', 'aadharnumber',
  'password', 'newpassword', 'oldpassword', 'currentpassword', 'confirmpassword', 'temppassword',
  'passwordresettoken', 'token', 'accesstoken', 'refreshtoken', 'apikey', 'secret', 'otp',
  'accountnumber', 'accountno', 'bankaccountnumber', 'bankaccount',
  'currentsalary', 'salary', 'alternatephone', 'parentguardianname', 'parentguardiancontact',
  'documents', // links to uploaded ID scans
]);
const HIDDEN = '[hidden]';
const isPrivate = (key) => PRIVATE.has(String(key).split('.').pop().toLowerCase().replace(/[^a-z]/g, ''));
const empty = (v) => v === undefined || v === null || v === '';

/** A copy of any value with private details replaced, however deep they sit. */
function hidePrivate(value, depth = 0) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toObject === 'function') return hidePrivate(value.toObject(), depth);
  if (Array.isArray(value)) return depth > 12 ? HIDDEN : value.map((v) => hidePrivate(v, depth + 1));
  if (value instanceof Map) return hidePrivate(Object.fromEntries(value), depth);
  const proto = Object.getPrototypeOf(value);
  // Dates, ids and the like are kept as they are. Form data has no prototype at all.
  if (proto !== null && proto !== Object.prototype) return value;
  if (depth > 12) return HIDDEN;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, isPrivate(k) && !empty(v) ? HIDDEN : hidePrivate(v, depth + 1)]));
}

/** For reading: entries written before this rule still hold the old values. */
const safeLog = (log) => ({ ...log, previousValue: hidePrivate(log.previousValue), newValue: hidePrivate(log.newValue) });

module.exports = { hidePrivate, safeLog, HIDDEN };
