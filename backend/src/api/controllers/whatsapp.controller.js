/**
 * whatsapp.controller.js
 * Delivery log, retry, template list and bulk opt-in for automatic WhatsApp messages.
 */

const NotificationMetadata = require('../../domains/notifications/models/notificationMetadata.model');
const queuePublisher = require('../../domains/notifications/services/queuePublisher.service');
const { TEMPLATES } = require('../../domains/notifications/config/whatsappTemplates.config');
const templateMapper = require('../../domains/notifications/services/templateMapper.service');
const messageSwitch = require('../../domains/notifications/services/messageSwitch.service');
const whatsAppProvider = require('../../domains/notifications/providers/whatsApp.provider');
const { resolveWhatsAppCredentials } = require('../../domains/notifications/services/whatsappCredentials.service');
const phoneService = require('../../utils/phone.service');
const { phoneStillAgreed } = require('../../domains/notifications/services/whatsappOptIn.service');
const Client = require('../../domains/sales/client.model');
const Prospect = require('../../domains/sales/prospects/prospect.model');
const escapeRegex = require('../../utils/escapeRegex');

const STATUSES = ['QUEUED', 'PROCESSING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'DLQ', 'NOT_CONFIGURED', 'SKIPPED'];

// GET /api/whatsapp/logs?status=&search=&template=&from=&to=&page=&limit=
exports.getLogs = async (req, res) => {
  try {
    const { status, search, template, from, to } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));

    const filter = { channel: 'WHATSAPP' };
    if (status && STATUSES.includes(String(status))) filter.status = String(status);
    if (template) filter.templateName = String(template);
    if (search) {
      const digits = String(search).replace(/\D/g, '');
      filter.recipientPhone = new RegExp(escapeRegex(digits || String(search)));
    }
    if (from || to) {
      filter.createdAt = {};
      if (from && !Number.isNaN(Date.parse(from))) filter.createdAt.$gte = new Date(from);
      if (to && !Number.isNaN(Date.parse(to))) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
      if (!Object.keys(filter.createdAt).length) delete filter.createdAt;
    }

    const [items, total, counts] = await Promise.all([
      NotificationMetadata.find(filter)
        .select('notificationId eventName recipientPhone templateName status errorMessage retryCount sentAt deliveredAt readAt failedAt createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      NotificationMetadata.countDocuments(filter),
      NotificationMetadata.aggregate([{ $match: { channel: 'WHATSAPP' } }, { $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);

    res.json({
      success: true,
      data: items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
      counts: Object.fromEntries(counts.map((c) => [c._id, c.n]))
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/whatsapp/logs/:notificationId/retry
exports.retryLog = async (req, res) => {
  try {
    const id = String(req.params.notificationId);
    const old = await NotificationMetadata.findOne({ notificationId: id }).select('eventName recipientPhone').lean();
    if (old && messageSwitch.MESSAGES.some((m) => m.event === old.eventName) && !await phoneStillAgreed(old.eventName, old.recipientPhone)) {
      return res.status(400).json({ success: false, message: 'Not sent. This person is not marked as having agreed to WhatsApp messages.' });
    }
    const result = await queuePublisher.retry(id);
    if (!result.success) return res.status(400).json(result);
    res.json({ success: true, message: 'Message queued again.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/whatsapp/templates — the template names this CRM expects to be approved in Meta
exports.getTemplates = (req, res) => {
  const seen = new Map();
  for (const [eventName, t] of Object.entries(TEMPLATES)) {
    const entry = seen.get(t.templateName) || { templateName: t.templateName, category: t.category, body: t.body, events: [] };
    entry.events.push(eventName);
    seen.set(t.templateName, entry);
  }
  res.json({ success: true, data: [...seen.values()] });
};

// GET /api/whatsapp/messages
exports.getMessages = async (req, res) => {
  try {
    const { templateLanguage } = await resolveWhatsAppCredentials();
    const data = (await messageSwitch.list()).map((m) => {
      const t = TEMPLATES[m.event];
      return { ...m, templateName: t.templateName, category: t.category, body: t.body, examples: templateMapper.map(m.event, t.sample()).variables };
    });
    res.json({ success: true, data, language: templateLanguage });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PATCH /api/whatsapp/messages/:event  { enabled }
exports.setMessage = async (req, res) => {
  try {
    const { event } = req.params;
    if (!messageSwitch.isKnown(event)) return res.status(404).json({ success: false, message: 'That message was not found.' });
    if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ success: false, message: 'Say whether the message is on or off.' });
    await messageSwitch.set(event, req.body.enabled, req.user._id);
    res.json({ success: true, message: req.body.enabled ? 'Switched on.' : 'Switched off.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/whatsapp/messages/:event/test  { to } : the message with made-up details
exports.testMessage = async (req, res) => {
  try {
    const { event } = req.params;
    if (!messageSwitch.isKnown(event)) return res.status(404).json({ success: false, message: 'That message was not found.' });
    const digits = String(req.body?.to || '').replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) return res.status(400).json({ success: false, message: 'Enter a mobile number with 10 digits.' });
    const mapped = templateMapper.map(event, TEMPLATES[event].sample());
    const { templateLanguage } = await resolveWhatsAppCredentials();
    const payload = whatsAppProvider.formatPayload({ recipientPhone: phoneService.normalize(digits), templateName: mapped.templateName, language: templateLanguage, variables: mapped.variables });
    const result = await whatsAppProvider.send(payload);
    if (!result.success) return res.status(400).json({ success: false, message: result.notConfigured ? 'WhatsApp is not connected yet. Add the Meta details first.' : `Meta did not send it: ${result.error}` });
    res.json({ success: true, message: 'Test sent. Check WhatsApp on that phone.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/whatsapp/opt-in  { type: 'client'|'prospect', ids: [...], optIn: true|false }
exports.bulkOptIn = async (req, res) => {
  try {
    const { type, ids, optIn = true } = req.body || {};
    const Model = type === 'client' ? Client : type === 'prospect' ? Prospect : null;
    if (!Model) return res.status(400).json({ success: false, message: "type must be 'client' or 'prospect'." });
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000) {
      return res.status(400).json({ success: false, message: 'Send 1–1000 ids.' });
    }
    const validIds = ids.map(String).filter((id) => /^[a-f0-9]{24}$/i.test(id));
    const want = optIn === true || optIn === 'true';
    // Only touch records whose state changes, so existing opt-in dates are kept.
    const result = await Model.updateMany(
      { _id: { $in: validIds }, whatsappOptIn: want ? { $ne: true } : true },
      want
        ? { $set: { whatsappOptIn: true, whatsappOptInAt: new Date(), whatsappOptInSource: 'manual (bulk)' } }
        : { $set: { whatsappOptIn: false }, $unset: { whatsappOptInAt: 1, whatsappOptInSource: 1 } }
    );
    res.json({ success: true, data: { updated: result.modifiedCount || 0 } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
