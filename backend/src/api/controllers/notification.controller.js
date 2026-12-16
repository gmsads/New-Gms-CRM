// In-app notifications: the bell (mine, mark read) and notices sent by managers.
const mongoose = require('mongoose');
const Notification = require('../../domains/hr/notification.model');
const Broadcast = require('../../domains/support/broadcast.model');
const User = require('../../domains/users/user.model');
const { canSendNotices, noticeReach, NOTICE_FULL_ROLES } = require('../../utils/supportScope');

const ACTIVE = { status: { $nin: ['INACTIVE', 'SUSPENDED'] }, role: { $ne: 'VENDOR' } };
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));

// GET /api/notifications?limit=20&unread=1
exports.list = async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const filter = { recipient: req.user._id };
    if (req.query.unread === '1') filter.isRead = false;
    const [items, unread] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(limit).populate('sender', 'name role').lean(),
      Notification.countDocuments({ recipient: req.user._id, isRead: false }),
    ]);
    res.json({ success: true, data: items, unread });
  } catch (e) { next(e); }
};

// PATCH /api/notifications/:id/read
exports.markRead = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid notification.' });
    await Notification.updateOne({ _id: req.params.id, recipient: req.user._id }, { isRead: true, readAt: new Date() });
    res.json({ success: true });
  } catch (e) { next(e); }
};

// PATCH /api/notifications/read-all
exports.markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ recipient: req.user._id, isRead: false }, { isRead: true, readAt: new Date() });
    res.json({ success: true });
  } catch (e) { next(e); }
};

// GET /api/notifications/audience: what this sender can pick from.
exports.audience = async (req, res, next) => {
  try {
    if (!canSendNotices(req.user)) return res.status(403).json({ success: false, message: 'You cannot send notifications.' });
    const reach = await noticeReach(req.user);
    const filter = { ...ACTIVE, _id: { $ne: req.user._id } };
    if (reach) filter._id = { $in: reach.filter(isId) };
    const people = await User.find(filter).select('name role department employeeId').sort({ name: 1 }).lean();
    const roles = [...new Set(people.map((p) => p.role).filter(Boolean))].sort();
    const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
    res.json({ success: true, data: { scope: reach ? 'team' : 'company', people, roles, departments } });
  } catch (e) { next(e); }
};

// POST /api/notifications/send { title, message, priority, audience: { type, values } }
exports.send = async (req, res, next) => {
  try {
    if (!canSendNotices(req.user)) return res.status(403).json({ success: false, message: 'You cannot send notifications.' });
    const title = String(req.body.title || '').trim();
    const message = String(req.body.message || '').trim();
    const priority = req.body.priority === 'Important' ? 'Important' : 'Normal';
    const type = req.body.audience?.type;
    const values = Array.isArray(req.body.audience?.values) ? req.body.audience.values.map(String).slice(0, 500) : [];
    if (!title || title.length > 120) return res.status(400).json({ success: false, message: 'Add a title of up to 120 characters.' });
    if (!message || message.length > 2000) return res.status(400).json({ success: false, message: 'Add a message of up to 2000 characters.' });
    if (!['all', 'roles', 'departments', 'people'].includes(type)) return res.status(400).json({ success: false, message: 'Choose who should get it.' });
    if (type !== 'all' && !values.length) return res.status(400).json({ success: false, message: 'Pick at least one group or person.' });

    const reach = await noticeReach(req.user);
    const filter = { ...ACTIVE, _id: { $ne: req.user._id } };
    if (reach) filter._id = { $in: reach.filter(isId) };
    if (type === 'roles') filter.role = { $in: values, $ne: 'VENDOR' };
    if (type === 'departments') filter.department = { $in: values };
    if (type === 'people') {
      const picked = values.filter(isId);
      filter._id = reach ? { $in: picked.filter((id) => reach.includes(id)) } : { $in: picked, $ne: req.user._id };
    }
    const recipients = await User.find(filter).select('_id').lean();
    if (!recipients.length) return res.status(400).json({ success: false, message: 'Nobody matches that choice.' });

    const label = type === 'all' ? (reach ? 'My team' : 'Everyone') : type === 'people' ? `${recipients.length} ${recipients.length === 1 ? 'person' : 'people'}` : values.map((v) => v.replace(/_/g, ' ')).join(', ');
    const b = await Broadcast.create({ sender: req.user._id, title, message, priority, audience: { type, values, label }, recipientCount: recipients.length });
    await Notification.insertMany(recipients.map((r) => ({
      recipient: r._id,
      sender: req.user._id,
      type: 'System',
      title: priority === 'Important' ? `Important: ${title}` : title,
      message,
      link: '/notifications',
      priority: priority === 'Important' ? 'HIGH' : 'MEDIUM',
    })), { ordered: false });
    res.status(201).json({ success: true, data: { _id: b._id, recipientCount: recipients.length, label } });
  } catch (e) { next(e); }
};

// GET /api/notifications/sent: notices this person sent (everything, for full-reach roles' own list)
exports.sent = async (req, res, next) => {
  try {
    if (!canSendNotices(req.user)) return res.status(403).json({ success: false, message: 'You cannot send notifications.' });
    const filter = ['ADMIN', 'MD_CEO'].includes(req.user.role) && req.query.all === '1' ? {} : { sender: req.user._id };
    const items = await Broadcast.find(filter).sort({ createdAt: -1 }).limit(50).populate('sender', 'name role').lean();
    res.json({ success: true, data: items, scopeAll: NOTICE_FULL_ROLES.includes(req.user.role) });
  } catch (e) { next(e); }
};
