/**
 * notificationWebhook.controller.js
 * Secure webhook handler for Meta Cloud API status notifications (Sent -> Delivered -> Read / Failed).
 */

const crypto = require('crypto');
const NotificationMetadata = require('../../domains/notifications/models/notificationMetadata.model');
const CommunicationTimeline = require('../../domains/notifications/models/communicationTimeline.model');
const CommunicationAuditLog = require('../../domains/notifications/models/communicationAuditLog.model');
const { receive, applyStatus } = require('../../domains/whatsapp/receive.service');
const { resolveWebhookSettings } = require('../../domains/notifications/services/whatsappCredentials.service');

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

// ── GET /api/webhooks/whatsapp ────────────────────────────────────────────────
// Meta Webhook Verification. No default token: if WEBHOOK_VERIFY_TOKEN is not set, verification fails.
exports.verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const expectedToken = process.env.WEBHOOK_VERIFY_TOKEN;
  if (!expectedToken) {
    console.warn('[Webhook] WEBHOOK_VERIFY_TOKEN is not set — refusing webhook verification.');
    return res.sendStatus(403);
  }

  if (mode === 'subscribe' && typeof token === 'string' && safeEqual(token, expectedToken)) {
    console.log('[Webhook] ✅ Meta Cloud API webhook verified successfully.');
    return res.status(200).type('text/plain').send(String(challenge || ''));
  }

  console.warn('[Webhook] ❌ Verification failed. Invalid verify token provided.');
  return res.sendStatus(403);
};

// ── POST /api/webhooks/whatsapp ───────────────────────────────────────────────
// Incoming Delivery Status Updates or Inbound Messages.
// Every environment: no app secret configured => request is rejected.
const isValidSignature = (req, secret) => {
  if (!secret) {
    console.warn('[Webhook] No app secret configured (META_APP_SECRET or saved WhatsApp settings) — rejecting webhook.');
    return false;
  }
  const header = req.get('x-hub-signature-256') || '';
  if (!req.rawBody || !header.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
  return safeEqual(header, expected);
};

const saveClientMessages = async (body, ourPhoneId) => {
  if (body?.object !== 'whatsapp_business_account') return;
  for (const value of (body.entry || []).flatMap((e) => e.changes || []).map((c) => c.value)) {
    if (!Array.isArray(value?.messages)) continue;
    // Another number on the same Meta account is not this inbox.
    if (ourPhoneId && String(value.metadata?.phone_number_id) !== String(ourPhoneId)) continue;
    for (const m of value.messages) {
      await receive(m, value.contacts?.find((c) => c.wa_id === m.from)?.profile?.name);
    }
  }
};

exports.handleIncoming = async (req, res) => {
  // Reject forged deliveries: anyone could otherwise mark messages delivered/read/failed.
  const settings = await resolveWebhookSettings();
  if (!isValidSignature(req, settings.appSecret)) {
    console.warn('[Webhook] Rejected WhatsApp webhook with invalid signature.');
    return res.sendStatus(401);
  }
  // Client messages are saved before answering: if that fails, Meta sends them again.
  try {
    await saveClientMessages(req.body, settings.phoneNumberId);
  } catch (err) {
    console.error('[Webhook] Could not save a client message:', err);
    return res.sendStatus(500);
  }
  res.sendStatus(200);

  try {
    const body = req.body;
    if (body.object !== 'whatsapp_business_account') return;

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value;
        if (!value) continue;

        // Process status updates (delivered, read, failed)
        if (Array.isArray(value.statuses)) {
          for (const statusObj of value.statuses) {
            const providerMessageId = statusObj.id;
            const statusStr = statusObj.status; // 'sent', 'delivered', 'read', 'failed'
            const timestamp = statusObj.timestamp ? new Date(parseInt(statusObj.timestamp, 10) * 1000) : new Date();

            const metadata = await NotificationMetadata.findOne({ providerMessageId });
            if (!metadata) { // sent from the inbox, not an automatic message
              await applyStatus(statusObj);
              continue;
            }
            // Meta does not promise the order: a late "delivered" must not undo "read".
            if (metadata.status === 'READ' || (metadata.status === 'DELIVERED' && statusStr === 'sent')) continue;

            const normalizedStatus = statusStr.toUpperCase(); // DELIVERED, READ, FAILED
            const updateFields = { status: normalizedStatus };

            if (normalizedStatus === 'DELIVERED') updateFields.deliveredAt = timestamp;
            if (normalizedStatus === 'READ') updateFields.readAt = timestamp;
            if (normalizedStatus === 'FAILED') {
              updateFields.failedAt = timestamp;
              const errDetails = statusObj.errors?.[0];
              updateFields.errorMessage = errDetails ? `${errDetails.code}: ${errDetails.title}` : 'Delivery failed';
            }

            await NotificationMetadata.findOneAndUpdate({ providerMessageId }, updateFields);

            // Update timeline
            await CommunicationTimeline.findOneAndUpdate(
              { notificationId: metadata.notificationId },
              { 
                status: normalizedStatus,
                ...(normalizedStatus === 'DELIVERED' && { deliveredAt: timestamp }),
                ...(normalizedStatus === 'READ' && { readAt: timestamp })
              }
            );

            // Append Audit Log
            await CommunicationAuditLog.create({
              notificationId: metadata.notificationId,
              correlationId: metadata.correlationId,
              attemptNumber: metadata.retryCount || 1,
              action: 'WEBHOOK_UPDATE',
              providerMessageId,
              compactPayload: { status: normalizedStatus, timestamp: timestamp.toISOString() }
            });

            console.log(`[Webhook] Updated notification ${metadata.notificationId} status to ${normalizedStatus}`);
          }
        }
      }
    }
  } catch (err) {
    console.error('[Webhook] Exception handling incoming webhook payload:', err);
  }
};
