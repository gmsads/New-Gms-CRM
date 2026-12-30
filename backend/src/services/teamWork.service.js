/** Daily work of the IT, digital marketing and video teams: my tasks, and for a team lead the team's. */
const Task = require('../domains/sales/task.model');
const User = require('../domains/users/user.model');
const Notification = require('../domains/hr/notification.model');
const { getLeadUserIds } = require('../utils/team.helper');
const { isTeamLead, titleOf } = require('../domains/hr/positions');

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const DAY = 86400000;
const PRIORITY = ['Low', 'Medium', 'High', 'Urgent'];
const show = (t) => ({ id: t._id, title: t.title, description: t.description || '', status: t.status, priority: t.priority, dueDate: t.dueDate || null, assignedTo: t.assignedTo ? String(t.assignedTo) : null, givenBy: t.createdBy?.name || '', updatedAt: t.updatedAt });

/** Open tasks, and those finished in the last 30 days. A task someone made for themselves without naming anyone is theirs. */
exports.board = async (user) => {
  const lead = isTeamLead(user);
  const ids = lead ? await getLeadUserIds(user) : [String(user._id)];
  const people = lead ? await User.find({ _id: { $in: ids }, status: { $in: ['ACTIVE', 'PROBATION'] }, removedAt: null }).select('name role position profileImage').sort({ name: 1 }).lean() : [];
  const tasks = await Task.find({
    $and: [{ $or: [{ assignedTo: { $in: ids } }, { assignedTo: null, createdBy: user._id }] }, { $or: [{ status: { $ne: 'Done' } }, { updatedAt: { $gte: new Date(Date.now() - 30 * DAY) } }] }],
  }).populate('createdBy', 'name').sort({ dueDate: 1, createdAt: -1 }).limit(1000).lean();
  const mine = tasks.filter((t) => !t.assignedTo || String(t.assignedTo) === String(user._id)).map(show);
  return {
    title: titleOf(user.role, user.position), lead, mine,
    team: people.filter((p) => String(p._id) !== String(user._id)).map((p) => ({ id: p._id, name: p.name, title: titleOf(p.role, p.position), photo: p.profileImage || '', tasks: tasks.filter((t) => String(t.assignedTo) === String(p._id)).map(show) })),
  };
};

exports.add = async (body, user) => {
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 200) : '';
  if (title.length < 3) throw fail('Write what has to be done.');
  const to = body.assignedTo ? String(body.assignedTo) : String(user._id);
  if (to !== String(user._id) && !(isTeamLead(user) && (await getLeadUserIds(user)).includes(to))) throw fail('You can only give tasks to your own team.', 403);
  const due = body.dueDate ? new Date(body.dueDate) : null;
  if (due && Number.isNaN(due.getTime())) throw fail('Choose a valid date.');
  const t = await Task.create({ title, description: typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '', priority: PRIORITY.includes(body.priority) ? body.priority : 'Medium', dueDate: due || undefined, assignedTo: to, createdBy: user._id });
  if (to !== String(user._id)) await Notification.create({ recipient: to, sender: user._id, type: 'System', title: 'New task for you', message: title, link: '/work' }).catch((e) => console.error('[Team work] alert:', e.message));
  return { id: t._id };
};
