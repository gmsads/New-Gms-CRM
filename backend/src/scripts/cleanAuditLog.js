/**
 * One-time clean-up: erases private details (PAN, Aadhaar, passwords, salary, family contacts,
 * links to ID scans) that older versions saved in the audit log. Deploy the backend first, or the
 * old version keeps adding new ones.
 *
 *   node --env-file=backend/.env.production backend/src/scripts/cleanAuditLog.js            only counts, changes nothing
 *   node --env-file=backend/.env.production backend/src/scripts/cleanAuditLog.js --erase    saves a backup, then erases
 *
 * - Only the old and new values of an entry are touched. Who did what, and when, stays.
 * - No value is ever printed.
 * - The backup goes to your home folder, outside the project. It holds the private details, so
 *   delete it once you are happy with the result.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const { hidePrivate, HIDDEN } = require('../utils/hidePrivate');

const { EJSON } = mongoose.mongo.BSON;
const args = process.argv.slice(2);
const FIELDS = ['previousValue', 'newValue'];

/** The masked fields of an entry, or null when there is nothing private in it. */
function masked(entry) {
  const set = {};
  FIELDS.forEach((f) => {
    if (entry[f] === undefined) return;
    const clean = hidePrivate(entry[f]);
    if (EJSON.stringify(clean) !== EJSON.stringify(entry[f])) set[f] = clean;
  });
  return Object.keys(set).length ? set : null;
}

/** Names of the private fields that would be masked, without their values. */
function names(before, after, key = '', out = new Set()) {
  if (before && after && typeof before === 'object' && typeof after === 'object') Object.keys(before).forEach((k) => names(before[k], after[k], Array.isArray(before) ? key : k, out));
  else if (after === HIDDEN && before !== HIDDEN) out.add(key);
  return out;
}

(async () => {
  if (args.some((a) => a !== '--erase')) throw new Error(`Unknown option. Use --erase, or nothing to only count.`);
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing. Use --env-file=backend/.env.production');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const logs = mongoose.connection.db.collection('auditlogs');
  const entries = () => logs.find({}, { projection: { action: 1, createdAt: 1, previousValue: 1, newValue: 1 } });

  const found = [];
  const kinds = new Map();
  let total = 0;
  let newest = null;
  for await (const entry of entries()) {
    total += 1;
    if (entry.createdAt > newest) newest = entry.createdAt;
    const clean = masked(entry);
    if (clean) {
      found.push(entry);
      const seen = new Set(Object.keys(clean).flatMap((f) => [...names(entry[f], clean[f])]));
      seen.forEach((n) => { const k = `${entry.action}: ${n}`; kinds.set(k, (kinds.get(k) || 0) + 1); });
    }
  }
  console.log(`Database "${mongoose.connection.name}" on ${mongoose.connection.host}`);
  console.log(`Newest log entry: ${newest ? newest.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'none'} (India time)`);
  console.log(`${total} log entries, ${found.length} with private details.`);
  [...kinds].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(`  ${k}, ${n}`));
  if (!found.length) { console.log('Nothing to erase.'); return; }
  if (!args.includes('--erase')) { console.log('Nothing was changed. Add --erase to erase them.'); return; }

  const file = path.join(os.homedir(), `gms-log-backup-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`);
  // 'wx' refuses to replace a file; flush makes sure it is on the disk before anything is erased.
  fs.writeFileSync(file, EJSON.stringify(found, { relaxed: false }), { mode: 0o600, flag: 'wx', flush: true });
  console.log(`Backup of those ${found.length} entries: ${file}`);

  let erased = 0;
  for (let i = 0; i < found.length; i += 500) {
    const part = found.slice(i, i + 500).map((e) => ({ updateOne: { filter: { _id: e._id }, update: { $set: masked(e) } } }));
    erased += (await logs.bulkWrite(part, { ordered: false })).modifiedCount;
  }
  let left = 0;
  for await (const entry of entries()) if (masked(entry)) left += 1;
  console.log(`Erased private details from ${erased} entries. Still left: ${left}.`);
  if (left) { console.log('Run it again. If some are always left, the live backend is still the old version.'); process.exitCode = 1; }
  console.log('Check the CRM, then delete the backup file: it holds the private details.');
})()
  .catch((err) => { console.error('Stopped:', err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
