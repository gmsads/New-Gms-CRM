/**
 * autoMessages.service.js
 * The automatic order and payment messages sent to a phone. They are stored apart from the chat,
 * but the client replies to them, so both the team and the AI need to see them in the chat.
 */
const NotificationMetadata = require('../notifications/models/notificationMetadata.model');
const { TEMPLATES } = require('../notifications/config/whatsappTemplates.config');
const { MESSAGES } = require('../notifications/services/messageSwitch.service');

const DELIVERED = ['SENT', 'DELIVERED', 'READ'];

async function autoMessages(waPhone, { createdAt, limit, failed = false }) {
  const rows = await NotificationMetadata.find({
    recipientPhone: `+${waPhone}`, channel: 'WHATSAPP', status: { $in: failed ? [...DELIVERED, 'FAILED', 'DLQ'] : DELIVERED }, ...(createdAt && { createdAt }),
  }).select('+jobContext').sort({ createdAt: -1 }).limit(limit).lean();
  return rows.map((n) => {
    const vars = n.jobContext?.payload?.variables || [];
    const body = TEMPLATES[n.eventName]?.body;
    return {
      _id: n.notificationId, by: 'auto', type: 'text', label: MESSAGES.find((m) => m.event === n.eventName)?.label || n.eventName,
      text: body && vars.length ? body.replace(/\{\{(\d+)\}\}/g, (_, i) => vars[i - 1] ?? '') : '',
      status: DELIVERED.includes(n.status) ? n.status.toLowerCase() : 'failed', error: n.errorMessage, at: n.sentAt || n.createdAt,
    };
  });
}

module.exports = { autoMessages };
