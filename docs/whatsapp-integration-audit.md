# WhatsApp Integration Audit — GMS CRM vs Krishna-Hospital

Date: 2026-12-13 · Audit only, no code changed.
Reference = `Krishna-Hospital-main.zip` (paths below start at `backend/src/...` or `frontend/src/...` inside that zip).

## Short answer

The CRM has **about 25–30%** of what Krishna-Hospital has.

- **What exists:** an automatic "send a template message when an order is created, a payment is verified or a delivery date changes" pipeline (event bus → queue → Meta Cloud API), plus a webhook that records delivered/read/failed ticks.
- **What's missing:** a settings screen that really saves the API keys, a chat inbox (receiving and replying), bulk campaigns, a template manager, sending PDFs, opt-in tracking, a delivery log screen with retry, and the AI auto-reply / flow builder.
- Every other "WhatsApp" button in the CRM just opens `wa.me` on the staff member's own phone. It doesn't use the API.

## Feature-by-feature

| # | Feature | Krishna-Hospital | GMS CRM | Status |
|---|---|---|---|---|
| 1 | Meta Cloud API send client | `modules/marketing/whatsapp.adapter.js` (text, template, interactive buttons, image/doc/audio/video, reply-to, 15 s timeout, list of errors not worth retrying) | `backend/src/domains/notifications/providers/whatsApp.provider.js` (**template only**, no timeout) | Partly |
| 2 | Credentials / env keys | `config/whatsapp.config.js` (`WHATSAPP_ACCESS_TOKEN`, `_PHONE_NUMBER_ID`, `_APP_SECRET`, `_VERIFY_TOKEN`, `_WABA_ID`, `_DEFAULT_COUNTRY_CODE`, templates) | `backend/.env.example:34-57,82` (`META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID`, `META_APP_SECRET`, `META_WABA_ID`, `WEBHOOK_VERIFY_TOKEN`, `META_API_VERSION`, `ENABLE_WHATSAPP_NOTIFICATIONS`) | Fully (env only) |
| 3 | Admin settings screen: save keys, mask them, test connection | `whatsapp.controller.js:116-167` (get/save config, masked), `adapter.testConnection` (`:362`), `components/common/WhatsAppAdminControlPanel.jsx` | `frontend/.../Settings/Integrations.jsx:37-39,91-103,301-325` has the form, **but the backend ignores the values** (`integration.controller.js:82-101`). No test-connection button. | Missing (UI only) |
| 4 | Webhook verify (GET `hub.challenge`) | `whatsapp.controller.js:66-80` (constant-time compare) | `api/controllers/notificationWebhook.controller.js:13-27` (plain `===`) | Fully |
| 5 | Webhook signature check (X-Hub-Signature-256) | `whatsapp.controller.js:56-63, 83-94` | `notificationWebhook.controller.js:31-49` + raw body in `app.js:38-39` | Fully |
| 6 | Delivery status updates (sent/delivered/read/failed) | `whatsapp.processor.js:30` → `WhatsAppMessageLog` | `notificationWebhook.controller.js:63-110` → `NotificationMetadata`, `CommunicationTimeline`, `CommunicationAuditLog` | Fully |
| 7 | Inbound messages (receive customer replies) | `whatsapp.processor.js`, `whatsapp.inbound.js` (normalises text/button/media), `whatsapp.dedup.js` (dedup by message id), mark-as-read, media download | Webhook ignores `value.messages`. Only `statuses` are handled. | Missing |
| 8 | Live chat inbox + manual reply + AI/human mode | `controller` `getConversations`/`getConversationMessages`/`sendManualReply`/`updateChatMode` (`:624-788`), `chat.model.js` (`WhatsAppChatState`), `pages/WhatsAppInboxPage.jsx` | None. `/communications/whatsapp` route is a `ComingSoon` page (`frontend/src/App.jsx:260`, `Sidebar.jsx:246`) | Missing |
| 9 | Automatic transactional messages on business events | `whatsapp.notification.service.js` (OP confirmation, lab report ready), triggered from `op-records/op-record.service.js:116` | `core/events/eventBus.service.js` → `services/workers/eventBusWorker.js` → `communicationWorker.js`. Published for `ORDER_CREATED` (`workflows/order.workflow.js:189`), `PAYMENT_VERIFIED` (`workflows/payment.workflow.js:155`), `DELIVERY_DATE_UPDATED` (`services/workflows/orderWorkflow.service.js:101`) | Partly (3 events) |
| 10 | Event → template mapping | Template names stored in settings (`marketing.model.js:24-30`) | `domains/notifications/services/templateMapper.service.js` (3 events hard-coded: `order_created_confirmation`, `order_payment_received`, `order_delivery_date_updated`). Rules in `seeders/registrySeed.js:5-17` list 13 events. | Partly |
| 11 | Send PDF documents (invoice/quote/report) | `whatsapp.pdf.service.js`, `adapter.uploadMedia` (`:285`), template document header (`:151-163`), routes `send-lab-report`/`send-op-receipt` | Not available. Quotation/invoice "Send via WhatsApp" opens `wa.me` / `api.whatsapp.com` with text only (`InvoiceManagementList.jsx:126-168`, `QuotationManagementList.jsx:110`, `DocumentPreviews.jsx:161-167`, `pages/SalesExec/components/QuotationBuilder.jsx:296`) | Missing |
| 12 | Queue, retry, backoff, dead-letter | `whatsapp.queue.js` (Mongo outbox, survives restart, backoff), `whatsapp.retry.js`, worker started in `server.js:11` | `services/queues/communicationQueue.js` (BullMQ if Redis, else in-memory fallback with exponential backoff; DLQ status in `communicationWorker.js:133-141`), started `server.js:45-54` | Fully (in-memory fallback loses jobs on restart) |
| 13 | Message / delivery log + retry screen | `controller` `getWhatsAppDeliveryLogs`/`retryWhatsAppLog`/`getWhatsAppQueueStatus` (`:910-984`), shown in `WhatsAppAdminControlPanel.jsx` | Data is stored (`NotificationMetadata`, `CommunicationAuditLog`), but no API route or screen shows it | Partly (data only) |
| 14 | Duplicate-send guard (idempotency) | `idempotencyKey` in `chat.model.js:23`, checked in `notification.service.js:78-83` | None. A retried event can send twice. | Missing |
| 15 | Opt-in / consent | `whatsappConsent`, `whatsappConsentAt`, `whatsappConsentSource` on records (`op-record.service.js:83-86`, `laboratory.service.js:161-163`); auto-send blocked without consent (`notification.service.js:65-69`) | None. `policyResolver.service.js:3` says it checks opt-outs but the code (`:17-97`) doesn't. No consent field on prospect/client/order. | Missing |
| 16 | Test mode (only send to allowed numbers) | `marketing.model.js:20-23` | Dev-only "simulated" send when no token (`whatsApp.provider.js:20-24, 77-86`) | Partly |
| 17 | Bulk broadcast campaigns | `broadcastCampaign` (`controller:206`), `WhatsAppCampaign` model, `pages/MarketingPage.jsx`; rate limit 20/min (`whatsapp.routes.js:44-60`) | Only env keys `WHATSAPP_BROADCAST_*` (`.env.example:55-57`). No code uses them. | Missing |
| 18 | Template manager (create on Meta, sync approved list) | `flow.controller.js:163-336` (`createMetaTemplate`, `syncMetaTemplates`), `WhatsAppMetaTemplate` model, `pages/WhatsAppTemplatesPage.jsx` | Only local wa.me text snippets: `frontend/src/modules/sales/data/constants.js:11`, `pages/SalesExec/data/mockData.js:18` | Missing |
| 19 | Chatbot flow builder | `flow.processor.js`, `flow.model.js`, `pages/WhatsAppFlowBuilderPage.jsx` | None | Missing |
| 20 | AI auto-reply | `whatsapp.ai.js` (OpenAI, uses DB context), `WhatsAppAIConfig` | None | Missing |
| 21 | Click-to-chat (`wa.me`) buttons | — | Many: `leads/pages/MyLeads.jsx:318-321`, `design/pages/MyWork.jsx:320`, `operations/pages/OperationsDashboard.jsx:484`, `sales/components/ProspectTable.jsx:331,478`, `sales/components/BrochureSystem.jsx:88`, `sales/hooks/useSalesFlows.js:102`, `clientLedger/ClientLedgerModal.jsx:139`, etc. | CRM only |
| 22 | Rate limiting on send endpoints | `whatsapp.routes.js:44-60` | Brochure send has 50/day cap (`brochure.controller.js:132-142`); no API send endpoint exists to limit | n/a |
| 23 | Tests | `backend/tests/whatsapp.integration.test.js` | `domains/notifications/tests/*.test.js` (registry, planner, policy) — none for provider or webhook | Partly |

## Broken or half-wired in the CRM

1. **Settings form throws the keys away.** `Integrations.jsx:99` posts phone ID / token / secret, but `integration.controller.js:82-101` only sets `status: 'CONNECTED'`. The UI then shows "Connected" even though nothing is configured.
2. **Integrations are wiped on every server start.** `integration.controller.js:3-11` runs `IntegrationRegistry.deleteMany({})` 2 seconds after load.
3. **Per-tenant credentials never used.** `communicationWorker.js:54` passes `{ tenantId }` as the provider config, so `whatsApp.provider.js:17-18` always falls back to env vars.
4. **10 of 13 seeded events fail.** `registrySeed.js` has rules for `ORDER_APPROVED`, `DESIGN_APPROVED`, `PRODUCTION_*`, `SERVICE_*`, `LEAD_*`, `CUSTOMER_CREATED`. `templateMapper.service.js:126` throws for anything except the 3 mapped events. Most of them are never published anyway.
5. **Templates must exist in Meta.** `order_created_confirmation` (5 vars), `order_payment_received` (7 vars), `order_delivery_date_updated` (5 vars) must be approved in Meta with exactly these variable counts. Nothing in the repo creates or checks them.
6. **Fake "sent" in dev.** With no token and `NODE_ENV` not production, every send "succeeds" with a `wamid.SIMULATED_…` id (`whatsApp.provider.js:22-24, 77-86`). Easy to mistake for real delivery.
7. **Brochure "send" only pretends.** `brochure.controller.js:161-179` logs history and returns "sent via WhatsApp" without calling any API. The frontend then opens `wa.me` (`BrochureSystem.jsx:88`).
8. **Wrong webhook URL in the UI.** The Integrations modal shows `https://api.chathub.com/webhooks/...` (`Integrations.jsx:363`), not this server's `/api/webhooks/whatsapp`.
9. **WhatsApp menu page is a placeholder.** `App.jsx:260`.
10. **Phone not cleaned (minor).** `pages/SalesExec/components/ProspectTable.jsx:367` uses `/\\D/g` (double backslash), so it doesn't strip non-digits. Also, `wa.me` links that drop the country code only work when the stored number already has `91`. `MyLeads.jsx:318-321` adds it; most other links don't.
11. **Unused env keys.** `WHATSAPP_BROADCAST_*` are in `.env.example` but nothing reads them.

## Security notes

> **Update 2026-12-13:** all items below have been fixed (signature always required, no default verify token, admin-only integration changes, AES-256-GCM encrypted secrets via `INTEGRATION_ENCRYPTION_KEY`, real save + no start-up wipe, opt-in check before automatic sends, no fake "sent" in dev). The notes below describe the state before the fix.

- **Webhook signature:** done right (HMAC-SHA256 on raw body, `timingSafeEqual`, `notificationWebhook.controller.js:31-42`). But when `META_APP_SECRET` is empty, it accepts unsigned posts in any non-production env (`:33-35`). That's fine locally, risky on a staging box reachable from the internet.
- **Verify token:** falls back to the hard-coded `'gms_whatsapp_secret_token'` (`:18`) and uses `===` (not constant-time). Krishna-Hospital has the same hard-coded-default weakness (`whatsapp.config.js:5`).
- **Token storage:** today the token lives only in `.env`, which is the safest option. If the Integrations form gets fixed, `IntegrationRegistry.config` is a plain `Mixed` field (`integrationRegistry.model.js:45-48`). Tokens would be stored unencrypted and could be returned by `GET /api/integrations`. Encrypt the token and secret, and only ever return them masked. (Krishna-Hospital masks on read, `controller:131-134`, but also stores them plain.)
- **Who can change settings:** `/api/integrations` only needs a login (`integration.routes.js:6`), not an admin role. Any logged-in user can toggle or "connect" integrations. Krishna-Hospital restricts this to Admin.
- **Opt-in:** the CRM has none. Meta's policy requires opt-in before business-initiated messages. Right now every order/payment event messages the client's phone automatically.
- **Logging:** phone numbers and template names are written to console logs (`whatsApp.provider.js:79`, `communicationWorker.js:31,95`). That's acceptable, but worth knowing.

## What's needed to match the reference (in priority order)

1. **Make the settings real:** save phone ID / token / app secret / WABA ID (encrypted, masked on read, admin-only), add a "Test connection" button, show the correct webhook URL, remove the start-up wipe. Pass the stored config to the provider instead of `{ tenantId }`.
2. **Opt-in tracking:** add a `whatsappConsent` (+ date, source) field to client/prospect/order, and have `policyResolver` skip auto-sends without it. Add a test-mode allow-list.
3. **Templates:** create and get approval for the 3 Meta templates the mapper already uses. Then either map the other seeded events or remove them from the seed.
4. **Idempotency:** add a per-event key so a retried event doesn't send twice. Use a Redis/Mongo-backed queue in production so jobs survive restarts.
5. **Send documents:** upload quotation/invoice PDFs to Meta (`/{phone-id}/media`) and send them as a template document header or a document message. That would replace the `wa.me` text links for quotes and invoices.
6. **Delivery log screen:** an API route plus a page over `NotificationMetadata` / `CommunicationAuditLog` with filters and a Retry button, put on the `/communications/whatsapp` page.
7. **Inbound + inbox:** handle `value.messages` in the webhook (dedup by message id, mark as read), store messages, and build a conversation list with manual reply. Note the 24-hour free-text window rule.
8. **Template manager:** sync the approved template list from Meta. Creating templates from the CRM is optional.
9. **Bulk campaigns:** audience picker, rate limit, campaign history. Use the existing `WHATSAPP_BROADCAST_*` keys.
10. **Optional:** AI auto-reply and flow builder. These are big and not needed for a signage agency's core workflow.

Items 1–4 are mostly small fixes on top of code that already exists. Items 5–10 are new features.
