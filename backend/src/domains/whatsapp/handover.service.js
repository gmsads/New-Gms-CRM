/**
 * handover.service.js
 * Passes a chat to a person and tells them with a bell alert.
 */
const Conversation = require('./conversation.model');
const User = require('../users/user.model');
const Notification = require('../hr/notification.model');

const WORKING = ['ACTIVE', 'PROBATION'];
const FOR_CLIENTS = ['ADMIN', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const FOR_VENDORS = ['ADMIN', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];

async function alertTeam(conv, why) {
  try {
    const owner = conv.assignedTo && await User.findOne({ _id: conv.assignedTo, status: { $in: WORKING } }).select('_id').lean();
    const people = owner ? [owner]
      : await User.find({ role: { $in: conv.kind === 'vendor' ? FOR_VENDORS : FOR_CLIENTS }, status: { $in: WORKING } }).select('_id').limit(15).lean();
    await Notification.insertMany(people.map((p) => ({
      recipient: p._id, type: 'System', title: `WhatsApp: ${conv.name || `+${conv.phone}`} needs a reply`.slice(0, 120),
      message: why, link: `/inbox?chat=${conv._id}`,
    })));
  } catch (err) { console.error('[WhatsApp inbox] alert:', err.message); }
}

/** Alerts once per wait: a second message while nobody has replied adds no second alert. */
async function toPerson(convId, why) {
  const before = await Conversation.findOneAndUpdate({ _id: convId },
    { $set: { mode: 'person', personAt: new Date(), needsReply: true, why, replyDueAt: null, replyJob: null, replyTries: 0 } });
  if (before && !before.needsReply) await alertTeam(before, why);
}

module.exports = { toPerson };
