/**
 * Creates the first Admin account in an empty production database. Run it once, from a trusted
 * computer, after the backend has started against the database at least once.
 *
 *   MONGO_URI=... node src/scripts/createFirstAdmin.js --name "Full Name" --email you@company.com --phone 9876543210 --out admin-login.txt
 *
 * - Refuses to run if any ADMIN or MD_CEO account already exists.
 * - Generates a random temporary password and writes the login to the --out file (never to the
 *   screen). The admin must set their own password at first login.
 * - Delete the --out file after you have signed in.
 */
const fs = require('fs');
const crypto = require('crypto');
const mongoose = require('mongoose');
// Same global plugin the server registers before loading models (server.js), so the record matches.
mongoose.plugin(require('../core/plugins/softDelete.plugin'));
const User = require('../domains/users/user.model');

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

(async () => {
  const name = arg('name'); const email = arg('email'); const phone = arg('phone'); const out = arg('out');
  if (!process.env.MONGO_URI || !name || !email || !phone || !out) {
    console.error('Needs MONGO_URI and --name, --email, --phone, --out');
    process.exit(2);
  }
  if (fs.existsSync(out)) { console.error(`${out} already exists; pick a new file name.`); process.exit(2); }

  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    const existing = await User.countDocuments({ role: { $in: ['ADMIN', 'MD_CEO'] } });
    if (existing) { console.error(`Not created: the database already has ${existing} admin account(s).`); process.exit(1); }

    // Same shape as HR's temporary passwords: GMS@ + random characters, plus more length.
    const password = `GMS@${crypto.randomBytes(9).toString('base64url')}`;
    const user = await User.create({
      name, email, phone, role: 'ADMIN', department: 'Management',
      status: 'ACTIVE', employmentType: 'FULL_TIME', password, mustChangePassword: true,
    });
    fs.writeFileSync(out, [
      'GMS CRM first admin login (delete this file after signing in)',
      `Login: ${user.email}  (or employee ID ${user.username})`,
      `Temporary password: ${password}`,
      'You will be asked to set your own password at first sign-in.',
      '',
    ].join('\n'), { mode: 0o600 });
    console.log(`Created admin ${user.username} (${user.email}). Login details written to ${out}.`);
  } finally {
    await mongoose.disconnect();
  }
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
