// Raise a problem to the right manager, and handle the ones raised to you.
const mongoose = require('mongoose');
const Issue = require('../../domains/support/issue.model');
const Notification = require('../../domains/hr/notification.model');
const { ISSUE_CATEGORIES, routeIssue, inboxFilter, canHandle } = require('../../utils/supportScope');

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const POP = [
  { path: 'raisedBy', select: 'name role department employeeId' },
  { path: 'assignedTo', select: 'name role' },
  { path: 'replies.by', select: 'name role' },
];
const categoryLabel = (k) => ISSUE_CATEGORIES.find((c) => c.key === k)?.label || 'Something else';

async function notify(recipient, sender, title, message, link) {
  if (!recipient || String(recipient) === String(sender)) return;
  try { await Notification.create({ recipient, sender, type: 'System', title, message: message.slice(0, 500), link }); } catch { /* a missed bell alert must not fail the request */ }
}

// GET /api/issues/options: categories and who each would go to for this person.
exports.options = async (req, res, next) => {
  try {
    const out = [];
    for (const c of ISSUE_CATEGORIES) {
      // eslint-disable-next-line no-await-in-loop
      const r = await routeIssue(req.user, c.key);
      out.push({ key: c.key, label: c.label, hint: c.hint, goesTo: r.person ? `${r.team}: ${r.person.name}` : r.team });
    }
    res.json({ success: true, data: { categories: out, priorities: Issue.PRIORITIES } });
  } catch (e) { next(e); }
};

// POST /api/issues { category, subject, description, priority }
exports.create = async (req, res, next) => {
  try {
    const subject = String(req.body.subject || '').trim();
    const description = String(req.body.description || '').trim();
    const category = ISSUE_CATEGORIES.some((c) => c.key === req.body.category) ? req.body.category : 'other';
    const priority = Issue.PRIORITIES.includes(req.body.priority) ? req.body.priority : 'Normal';
    if (!subject || subject.length > 140) return res.status(400).json({ success: false, message: 'Add a short subject (up to 140 characters).' });
    if (!description || description.length > 4000) return res.status(400).json({ success: false, message: 'Describe the problem (up to 4000 characters).' });

    const route = await routeIssue(req.user, category);
    const count = await Issue.estimatedDocumentCount();
    const issue = await Issue.create({
      number: `ISS-${String(count + 1).padStart(4, '0')}`,
      raisedBy: req.user._id, category, subject, description, priority,
      assignedTo: route.assignedTo, assignedRole: route.assignedRole || undefined,
    });
    await notify(route.assignedTo, req.user._id, `${priority === 'Urgent' ? 'Urgent issue' : 'New issue'} from ${req.user.name}`, `${categoryLabel(category)}: ${subject}`, '/issues/inbox');
    const full = await Issue.findById(issue._id).populate(POP).lean();
    res.status(201).json({ success: true, data: full, goesTo: route.person ? `${route.team}: ${route.person.name}` : route.team });
  } catch (e) { next(e); }
};

// GET /api/issues/mine
exports.mine = async (req, res, next) => {
  try {
    const items = await Issue.find({ raisedBy: req.user._id }).sort({ updatedAt: -1 }).limit(100).populate(POP).lean();
    res.json({ success: true, data: items });
  } catch (e) { next(e); }
};

// GET /api/issues/inbox?status=Open
exports.inbox = async (req, res, next) => {
  try {
    // ?category=it narrows both the list and the counts to one kind of issue
    const only = ISSUE_CATEGORIES.some((c) => c.key === req.query.category) ? { category: req.query.category } : {};
    const filter = { ...inboxFilter(req.user), ...only };
    if (Issue.STATUSES.includes(req.query.status)) filter.status = req.query.status;
    else if (req.query.status === 'active') filter.status = { $in: ['Open', 'In progress'] };
    const [items, counts] = await Promise.all([
      Issue.find(filter).sort({ updatedAt: -1 }).limit(200).populate(POP).lean(),
      Issue.aggregate([{ $match: { ...inboxFilter(req.user), ...only } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    res.json({ success: true, data: items, counts: Object.fromEntries(counts.map((c) => [c._id, c.n])) });
  } catch (e) { next(e); }
};

// GET /api/issues/inbox/count: open items waiting on this person (sidebar badge).
exports.inboxCount = async (req, res, next) => {
  try {
    const n = await Issue.countDocuments({ ...inboxFilter(req.user), status: { $in: ['Open', 'In progress'] } });
    res.json({ success: true, data: { open: n } });
  } catch (e) { next(e); }
};

// POST /api/issues/:id/reply { text, status }
exports.reply = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid issue.' });
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, message: 'Issue not found.' });
    const isRaiser = String(issue.raisedBy) === String(req.user._id);
    const handler = canHandle(req.user, issue);
    if (!isRaiser && !handler) return res.status(403).json({ success: false, message: 'This issue is not yours to answer.' });

    const text = String(req.body.text || '').trim().slice(0, 2000);
    let status = Issue.STATUSES.includes(req.body.status) ? req.body.status : undefined;
    // The person who raised it may only close it or reopen it.
    if (isRaiser && !handler && status && !['Closed', 'Open'].includes(status)) status = undefined;
    if (!text && !status) return res.status(400).json({ success: false, message: 'Write a reply or change the status.' });
    if (status === issue.status) status = undefined;

    issue.replies.push({ by: req.user._id, text, status });
    if (status) {
      issue.status = status;
      issue.resolvedAt = ['Resolved', 'Closed'].includes(status) ? new Date() : undefined;
    }
    // Picking up a role-wide issue makes it yours.
    if (handler && !isRaiser && issue.assignedRole && String(issue.assignedTo) !== String(req.user._id)) issue.assignedTo = req.user._id;
    await issue.save();

    const what = status ? `marked ${status.toLowerCase()}` : 'replied';
    if (isRaiser) await notify(issue.assignedTo, req.user._id, `${req.user.name} ${status ? what : 'replied'} on ${issue.number}`, text || issue.subject, '/issues/inbox');
    else await notify(issue.raisedBy, req.user._id, `Your issue ${issue.number} was ${status ? what : 'answered'}`, text || issue.subject, '/issues');

    const full = await Issue.findById(issue._id).populate(POP).lean();
    res.json({ success: true, data: full });
  } catch (e) { next(e); }
};
