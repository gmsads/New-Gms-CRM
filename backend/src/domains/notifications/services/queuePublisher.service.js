/**
 * queuePublisher.service.js
 * Responsible for publishing notification dispatch jobs into communicationQueue with priority and retry policies.
 */

const crypto = require('crypto');
const NotificationMetadata = require('../models/notificationMetadata.model');

const PRIORITY_MAP = {
  CRITICAL: 1,
  HIGH:     2,
  MEDIUM:   3,
  LOW:      4
};

// A message with one of these statuses blocks a second send with the same idempotency key.
// FAILED / DLQ / SKIPPED / NOT_CONFIGURED do not block: the next event may try again.
const BLOCKING_STATUSES = ['PENDING', 'QUEUED', 'PROCESSING', 'SENT', 'DELIVERED', 'READ'];

const newNotificationId = () => `NOTIF-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

const buildIdempotencyKey = (eventName, payload, eventId) => {
  const phone = String(payload?.recipientPhone || '').replace(/\D/g, '');
  const base = payload?.dedupeKey || `${eventName}:event:${eventId || crypto.randomUUID()}`;
  return crypto.createHash('sha256').update(`${base}|${phone}|${payload?.templateName || ''}`).digest('hex');
};

class QueuePublisherService {
  /**
   * Enqueues notification job or dispatches fallback worker if Redis queue is disabled.
   * @param {Object} jobData
   * @returns {Promise<Object>}
   */
  async publish(jobData) {
    const {
      eventId,
      correlationId,
      eventName,
      channel = 'WHATSAPP',
      provider = 'META_CLOUD_API',
      payload,
      title,
      summary,
      customerId,
      orderId,
      paymentId,
      tenantId
    } = jobData;

    // Generate deterministic Idempotency Hash (eventId + recipient + template)
    const hashString = `${eventId}_${payload.recipientPhone}_${payload.templateName}`;
    const notificationHash = crypto.createHash('sha256').update(hashString).digest('hex');
    const idempotencyKey = buildIdempotencyKey(eventName, payload, eventId);

    // 1. Check Idempotency: same event delivery, or same business event to the same phone already sent/in flight
    const existing = await NotificationMetadata.findOne({
      $or: [
        { eventId, recipientPhone: payload.recipientPhone, templateName: payload.templateName },
        { correlationId, eventName, recipientPhone: payload.recipientPhone },
        { idempotencyKey, status: { $in: BLOCKING_STATUSES } }
      ]
    });

    if (existing) {
      console.log(`[QueuePublisher] Duplicate notification detected for event ${eventName} (Corr: ${correlationId}, EventID: ${eventId}). Ignored.`);
      return { duplicate: true, notificationId: existing.notificationId };
    }

    const notificationId = newNotificationId();
    const jobContext = { eventId, correlationId, eventName, channel, provider, payload, title, summary, customerId, orderId, paymentId, tenantId };

    // 2. Create Metadata Record in QUEUED status
    await NotificationMetadata.create({
      notificationId,
      correlationId,
      eventId,
      notificationHash,
      idempotencyKey,
      jobContext,
      eventName,
      channel,
      provider,
      category: payload.category || 'UTILITY',
      priority: payload.priority || 'MEDIUM',
      recipientPhone: payload.recipientPhone,
      templateName: payload.templateName,
      templateVersion: payload.templateVersion,
      language: payload.language || 'en_US',
      status: 'QUEUED',
      tenantId
    });

    await this._enqueue(notificationId, jobContext, payload.priority, notificationId);
    return { success: true, notificationId, status: 'QUEUED' };
  }

  async _enqueue(notificationId, jobContext, priority, jobId) {
    const { communicationQueue } = require('../../../services/queues/communicationQueue');
    await communicationQueue.add('dispatchNotification', { notificationId, ...jobContext }, {
      priority: PRIORITY_MAP[priority || 'MEDIUM'] || 3,
      jobId
    });
  }

  /**
   * Re-sends a FAILED / DLQ / NOT_CONFIGURED message (Retry button).
   * @returns {Promise<{ success: boolean, message?: string }>}
   */
  async retry(notificationId) {
    const meta = await NotificationMetadata.findOne({ notificationId }).select('+jobContext');
    if (!meta) return { success: false, message: 'Message not found.' };
    if (!['FAILED', 'DLQ', 'NOT_CONFIGURED'].includes(meta.status)) {
      return { success: false, message: `Only failed messages can be retried (current status: ${meta.status}).` };
    }
    if (!meta.jobContext?.payload) {
      return { success: false, message: 'This message was logged before retry support existed and cannot be re-sent.' };
    }
    // Don't re-send if the same business message already went out in the meantime.
    if (meta.idempotencyKey) {
      const sent = await NotificationMetadata.findOne({
        idempotencyKey: meta.idempotencyKey,
        notificationId: { $ne: notificationId },
        status: { $in: BLOCKING_STATUSES }
      }).lean();
      if (sent) return { success: false, message: 'This message was already sent by a later attempt.' };
    }
    meta.status = 'QUEUED';
    meta.errorMessage = '';
    meta.failedAt = undefined;
    await meta.save();
    await this._enqueue(notificationId, meta.jobContext, meta.priority, `${notificationId}-retry-${Date.now()}`);
    return { success: true };
  }

  /** Logs a message that was not sent because the recipient has not opted in. */
  async recordSkipped({ eventId, correlationId, eventName, payload, reason, tenantId }) {
    if (!payload?.recipientPhone) return null;
    const idempotencyKey = buildIdempotencyKey(eventName, payload, eventId);
    const already = await NotificationMetadata.findOne({ idempotencyKey, status: 'SKIPPED' }).lean();
    if (already) return already.notificationId;
    const notificationId = newNotificationId();
    await NotificationMetadata.create({
      notificationId,
      correlationId,
      eventId,
      idempotencyKey,
      eventName,
      channel: 'WHATSAPP',
      category: payload.category || 'UTILITY',
      priority: payload.priority || 'MEDIUM',
      recipientPhone: payload.recipientPhone,
      templateName: payload.templateName,
      status: 'SKIPPED',
      errorMessage: reason,
      tenantId
    });
    return notificationId;
  }
}

module.exports = new QueuePublisherService();
