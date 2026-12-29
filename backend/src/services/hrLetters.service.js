/**
 * Letters HR gives to staff. The server fills in names, dates and amounts from the records;
 * HR may change the wording. A made letter is kept as it was; a wrong one is cancelled, not edited.
 */
const mongoose = require('mongoose');
const User = require('../domains/users/user.model');
const HRDocument = require('../domains/hr/hrDocument.model');
const SalaryRecord = require('../domains/hr/salaryRecord.model');
const Promotion = require('../domains/hr/promotion.model');
const Template = require('../domains/sales/quotations/template.model');
const Counter = require('../models/counter.model');
const { istKey, monthLabel } = require('./payrollCalc');

const TITLES = {
  OFFER_LETTER: 'Offer letter', APPOINTMENT_LETTER: 'Appointment letter', EXPERIENCE_LETTER: 'Experience letter', RELIEVING_LETTER: 'Relieving letter',
  HIKE_LETTER: 'Salary hike letter', SALARY_CERTIFICATE: 'Salary certificate', PROMOTION_LETTER: 'Promotion letter', TRANSFER_LETTER: 'Transfer letter', WARNING_LETTER: 'Warning letter',
};
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isAdmin = (u) => ['ADMIN', 'MD_CEO'].includes(u.role);
const rs = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const nice = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const UPPER = { HR: 'HR', IT: 'IT', MD: 'MD', CEO: 'CEO', COO: 'COO', SR: 'Senior', EXEC: 'Executive', ADMIN: 'Administrator' };
const jobOf = (role) => String(role || '').split('_').map((w) => UPPER[w] || w[0] + w.slice(1).toLowerCase()).join(' ');
const everyone = { isDeleted: { $in: [true, false, null] } };

const personOf = async (id) => {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) throw fail('Pick a person from the list.');
  const p = await User.findOne({ _id: id, ...everyone }).setOptions({ includeDeleted: true }).select('name role department username status dateOfJoining exitDate noticeUntil').lean();
  if (!p) throw fail('That person was not found.', 404);
  return p;
};

/** Approved raises: each approved salary that is more than the one before it. */
async function raisesOf(id) {
  const list = await SalaryRecord.find({ employee: id, status: 'APPROVED' }).sort({ fromMonth: 1, decidedAt: 1 }).lean();
  // Two approved salaries for the same month: the later decision is the one that counts.
  const months = [...new Map(list.map((s) => [s.fromMonth, s])).values()];
  return { current: months.filter((s) => s.fromMonth <= istKey(new Date()).slice(0, 7)).at(-1) || null, raises: months.slice(1).map((s, i) => ({ id: String(s._id), from: months[i].amount, to: s.amount, month: s.fromMonth })).filter((r) => r.to > r.from).reverse() };
}

/** The facts and first wording of a letter, and what is missing before it can be made. */
async function compose(type, body, user) {
  if (!TITLES[type]) throw fail('Pick a letter.');
  const facts = []; const missing = [];
  if (type === 'OFFER_LETTER') {
    const name = text(body.name, 120); const job = text(body.job, 120);
    if (!name) missing.push('Write the name of the person you are offering the job to.');
    if (!job) missing.push('Write the job title.');
    const pay = Number(body.salary) > 0 && Number(body.salary) <= 1e7 ? Math.round(Number(body.salary)) : 0;
    if (job) facts.push(['Position', job]);
    if (pay) facts.push(['Monthly salary', rs(pay)]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(body.joining || '')) facts.push(['Joining date', nice(`${body.joining}T12:00:00+05:30`)]);
    return { to: { name, job }, facts, missing, subject: `Offer of employment${job ? `: ${job}` : ''}`, paragraphs: [
      `Dear ${name || '…'},`, `We are pleased to offer you the position of ${job || '…'} with {company}. The main terms are given below.`, 'Please confirm that you accept by signing and returning a copy of this letter. Bring your identity documents and past employment papers on your first day.', 'We look forward to working with you.'] };
  }

  const p = await personOf(body.employee);
  if (!isAdmin(user) && String(p._id) === String(user._id)) throw fail('You cannot make a letter for yourself. Ask Admin.', 403);
  const job = jobOf(p.role);
  const joined = p.dateOfJoining; const last = p.exitDate || p.noticeUntil || null; const gone = p.status === 'INACTIVE';
  const to = { id: String(p._id), name: p.name, job, code: p.username || '', department: p.department || '' };
  const need = (ok, words) => { if (!ok) missing.push(words); };
  const joinedWords = 'Add the joining date in their profile first.'; const lastWords = 'Set the last working day in Exit management first.';
  let subject = TITLES[type]; let paragraphs = []; let raise = null; let raises;

  if (type === 'EXPERIENCE_LETTER') {
    need(joined, joinedWords); need(last, lastWords);
    if (last && !gone) missing.push('They are still working. Make this letter after their last working day.');
    subject = 'To whom it may concern';
    paragraphs = [`This is to certify that ${p.name} worked with {company} as ${job}${p.department ? ` in the ${p.department} department` : ''}${joined && last ? `, from ${nice(joined)} to ${nice(last)}` : ''}.`, `During this time ${p.name} carried out the duties of the position with sincerity, and their conduct was good.`, `We thank ${p.name} for the work done with us and wish them success in the future.`];
  } else if (type === 'RELIEVING_LETTER') {
    need(last, lastWords);
    if (last && !gone) missing.push('They are still working. Make this letter after their last working day.');
    paragraphs = [`Dear ${p.name},`, `This confirms that you have been relieved from your duties as ${job} at {company}${last ? `, with ${nice(last)} as your last working day` : ''}.`, 'Your responsibilities have been handed over. Please continue to keep company and client information confidential.', 'We thank you for your service and wish you the very best.'];
  } else if (type === 'HIKE_LETTER') {
    ({ raises } = await raisesOf(p._id));
    raise = body.salaryRecord ? raises.find((r) => r.id === String(body.salaryRecord)) : raises[0];
    need(raise, 'There is no approved raise for this person. Set the new salary in Payroll and have Admin approve it first.');
    if (raise) facts.push(['Current salary (monthly)', rs(raise.from)], ['New salary (monthly)', rs(raise.to)], ['Increase', `${rs(raise.to - raise.from)} (${(((raise.to - raise.from) / raise.from) * 100).toFixed(1).replace(/\.0$/, '')}%)`], ['Starts from', monthLabel(raise.month)]);
    subject = 'Revision of your salary';
    paragraphs = [`Dear ${p.name},`, 'In recognition of your work and contribution, we are pleased to inform you that your salary has been increased. The details are given below.', 'All other terms of your employment stay the same. This information is confidential.', 'We appreciate your effort and look forward to your continued success with {company}.'];
  } else if (type === 'SALARY_CERTIFICATE') {
    const { current } = await raisesOf(p._id);
    need(joined, joinedWords); need(current, 'No approved salary is set for this person in Payroll.');
    if (gone) missing.push('This person has left, so a certificate of their present salary cannot be made.');
    if (current) facts.push(['Monthly salary', rs(current.amount)], ['Yearly salary', rs(current.amount * 12)]);
    subject = 'Salary certificate';
    paragraphs = [`This is to certify that ${p.name} is employed with {company} as ${job}${joined ? ` since ${nice(joined)}` : ''}. The present salary is given below.`, `This certificate is given at the request of ${p.name}.`];
  } else if (type === 'PROMOTION_LETTER') {
    const pr = await Promotion.findOne({ employee: p._id }).sort({ effectiveDate: -1, createdAt: -1 }).lean();
    if (pr) facts.push(['Previous position', jobOf(pr.previousRole)], ['New position', jobOf(pr.newRole)], ['From', nice(pr.effectiveDate)]);
    else missing.push('No promotion is recorded for this person. Promote them under Employees first.');
    subject = 'Your promotion';
    paragraphs = [`Dear ${p.name},`, 'Congratulations. In recognition of your performance, you have been promoted. The details are given below.', 'We are confident that you will do well in your new position.'];
  } else if (type === 'APPOINTMENT_LETTER') {
    need(joined, joinedWords);
    facts.push(['Position', job]); if (p.department) facts.push(['Department', p.department]); if (joined) facts.push(['Joining date', nice(joined)]);
    paragraphs = [`Dear ${p.name},`, 'We are pleased to appoint you at {company}. The details of your appointment are given below.', 'You are expected to follow the rules and policies of the company and to keep its information confidential.', 'We welcome you to the team.'];
  } else if (type === 'TRANSFER_LETTER') {
    paragraphs = [`Dear ${p.name},`, 'This is to inform you that you are being transferred. Your new place of work, the date and the person you report to are: …', 'All other terms of your employment stay the same.'];
  } else {
    paragraphs = [`Dear ${p.name},`, 'This letter is a formal warning about the following: …', 'We expect you to correct this at once. If it happens again, the company may take further action.'];
  }
  return { to, facts, missing, subject, paragraphs, raises, salaryRecord: raise?.id };
}

// Letters carry the company name: never print the placeholder on one.
const needCompany = async () => {
  const t = await Template.findOne({ isDefault: true }).select('companyName').lean();
  return t?.companyName?.trim() && t.companyName.trim() !== 'Your Company Name' ? [] : ['The company name is not filled in. Ask Admin to add it under Invoice Branding, then make the letter.'];
};

exports.draft = async (q, user) => { const d = await compose(String(q.type || ''), q, user); d.missing.push(...await needCompany()); return { type: q.type, title: TITLES[q.type], ...d }; };

const nextNo = async () => {
  const year = istKey(new Date()).slice(0, 4);
  // The model starts counters at 1000; letters start at 1 each year.
  const c = await Counter.findOneAndUpdate({ id: `hrLetter-${year}` }, { $inc: { seq: 1 } }, { new: true, upsert: true, setDefaultsOnInsert: false });
  return `GMS/HR/${year}/${String(c.seq).padStart(4, '0')}`;
};

exports.make = async (body, user) => {
  const type = String(body?.type || '');
  const d = await compose(type, body || {}, user);
  d.missing.push(...await needCompany());
  if (d.missing.length) throw fail(d.missing[0]);
  const paragraphs = (Array.isArray(body.paragraphs) ? body.paragraphs : d.paragraphs).map((t) => text(t, 3000)).filter(Boolean).slice(0, 30);
  if (!paragraphs.length) throw fail('Write the letter.');
  if (paragraphs.some((t) => t.includes('…'))) throw fail('Fill in the part marked "…" before making the letter.');
  const date = body.date || istKey(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw fail('Pick a valid date.');
  if (type === 'HIKE_LETTER' && await HRDocument.exists({ salaryRecord: d.salaryRecord, documentType: type, cancelledAt: null })) throw fail('A letter for this raise was already made. Open it from the list, or cancel it first.', 409);
  const doc = await HRDocument.create({
    ...(d.to.id && { employee: d.to.id }), documentType: type, refNo: await nextNo(), ...(d.salaryRecord && { salaryRecord: d.salaryRecord }), generatedBy: user._id,
    contentData: { date, to: d.to, subject: text(body.subject, 200) || d.subject, paragraphs, facts: d.facts, signer: { name: text(body.signerName, 80) || user.name, job: text(body.signerJob, 80) || jobOf(user.role) } },
  });
  return { ...show(doc.toObject()), by: user.name, employee: doc.employee };
};

const show = (d) => ({
  id: String(d._id), type: d.documentType, title: TITLES[d.documentType] || d.documentType, refNo: d.refNo || '', person: d.contentData?.to?.name || d.employee?.name || d.contentData?.employeeName || '', employeeId: d.employee ? String(d.employee._id || d.employee) : null,
  madeAt: d.createdAt, by: d.generatedBy?.name || '', cancelled: !!d.cancelledAt, cancelNote: d.cancelNote || '', content: d.contentData?.paragraphs ? d.contentData : null,
});
exports.list = async (employee) => {
  const q = employee ? { employee } : {};
  return (await HRDocument.find(q).populate({ path: 'employee', select: 'name', options: { includeDeleted: true } }).populate('generatedBy', 'name').sort({ createdAt: -1 }).limit(2000).lean()).map(show);
};
exports.cancel = async (id, body, user) => {
  const note = text(body?.note, 300);
  if (!note) throw fail('Write why it is cancelled.');
  if (!mongoose.isValidObjectId(id)) throw fail('Not found.', 404);
  const d = await HRDocument.findOneAndUpdate({ _id: id, cancelledAt: null }, { $set: { cancelledAt: new Date(), cancelledBy: user._id, cancelNote: note } }, { new: true });
  if (!d) throw fail('This letter was already cancelled.', 409);
  return { id: String(d._id), employee: d.employee };
};
exports.TITLES = TITLES;
