/**
 * Strip a request body down to fields a client is allowed to write.
 *
 * Passing req.body straight into create()/findByIdAndUpdate() let callers:
 *   - send Mongo operators ({ "$unset": {...} }, { "$inc": {...} }), which Mongoose applies as-is;
 *   - overwrite server-owned fields (_id, createdBy, timestamps, soft-delete flags, branch).
 *
 * Unknown schema paths are still dropped by Mongoose strict mode; this handles the rest.
 */
const SYSTEM_FIELDS = new Set([
  '_id', 'id', '__v', 'createdAt', 'updatedAt', 'createdBy',
  'isDeleted', 'deletedAt', 'deletedBy', 'branch', // added to every schema by the soft-delete plugin
]);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * @param {object} body          the incoming request body
 * @param {object} [opts]
 * @param {string[]} [opts.deny]   extra top-level fields to drop
 * @param {string[]} [opts.allow]  if given, keep only these top-level fields
 */
module.exports = function safeBody(body, { deny = [], allow } = {}) {
  if (!isPlainObject(body)) return {};
  const denied = new Set(deny);
  const allowed = allow ? new Set(allow) : null;
  const out = {};
  for (const [key, value] of Object.entries(body)) {
    if (key.startsWith('$')) continue; // update operators
    const root = key.split('.')[0];      // 'billingAddress.city' -> 'billingAddress'
    if (SYSTEM_FIELDS.has(root) || denied.has(root)) continue;
    if (allowed && !allowed.has(root)) continue;
    out[key] = value;
  }
  return out;
};
