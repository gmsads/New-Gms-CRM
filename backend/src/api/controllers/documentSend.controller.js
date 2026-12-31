/**
 * documentSend.controller.js
 * Sends a quotation or invoice to the client by Email, WhatsApp and/or SMS through the
 * channels set up in the Communication Center. Each message carries a secure link where
 * the client can view the document and download it as a PDF (see documentLink.service).
 *
 *   GET  /api/documents/:type/:id/send-info  -> client contacts, ready channels, link, history
 *   POST /api/documents/:type/:id/send       -> { email?, whatsapp?, sms?, note? }
 *   GET  /api/public/documents/:token        -> the document for the client page (no login)
 */

const mongoose = require('mongoose');
const Quotation = require('../../domains/sales/quotations/quotation.model');
const Template = require('../../domains/sales/quotations/template.model');
const Invoice = require('../../domains/sales/invoices/invoice.model');
const Order = require('../../domains/orders/order.model');
const IntegrationRegistry = require('../../domains/integration/models/integrationRegistry.model');
const DocumentSendLog = require('../../domains/notifications/models/documentSendLog.model');
const emailProvider = require('../../domains/notifications/providers/email.provider');
const smsProvider = require('../../domains/notifications/providers/sms.provider');
const whatsAppProvider = require('../../domains/notifications/providers/whatsApp.provider');
const { resolveSmtp, resolveSms } = require('../../domains/notifications/services/channelCredentials.service');
const { decrypt } = require('../../utils/secretBox');
// Executives reach only their own documents; managers their team's (same rule as the quotation list).
const { getManagedUserIds } = require('../../utils/team.helper');
const { linkFor, readToken, LINK_DAYS } = require('../../services/documentLink.service');

const SALES_SCOPED = ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const MANAGEMENT = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD'];
const CAN_SEND = {
  quotation: [...MANAGEMENT, ...SALES_SCOPED],
  invoice: [...MANAGEMENT, 'ACCOUNTS', ...SALES_SCOPED],
};
const PROSPECT_FIELDS = 'name phone email company companyName businessName contactPerson address billingAddress shippingAddress location state placeOfSupply gstin gstNumber panNumber mobile';

const money = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const phoneDigits = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};

const companyProfile = async () => (await Template.findOne({ isDefault: true }).lean()) || {};

// ── Loading a document, in the shape the messages need ────────────────────────
async function loadDoc(type, id) {
  if (!mongoose.isValidObjectId(id)) return null;
  if (type === 'quotation') {
    const q = await Quotation.findById(id).populate('prospect', PROSPECT_FIELDS).lean();
    if (!q) return null;
    const p = q.prospect || {};
    const c = q.clientSnapshot || {};
    return {
      type,
      raw: q,
      ownerId: q.executive,
      number: q.quotationId || q.quotationNumber || String(q._id).slice(-6).toUpperCase(),
      clientName: c.contactPerson || p.contactPerson || p.name || c.name || p.company || 'Customer',
      company: c.company || p.company || '',
      email: c.email || p.email || '',
      phone: c.phone || p.phone || p.mobile || '',
      amount: q.totalAmount,
      extra: q.validUntil ? `Valid until ${dateText(q.validUntil)}` : '',
      blocked: q.requiresApproval && q.status === 'Draft'
        ? 'This quotation is waiting for manager approval. It can be sent once approved.'
        : q.status === 'Rejected' ? 'This quotation was rejected, so it cannot be sent.' : '',
    };
  }
  const inv = await Invoice.findById(id).lean();
  if (!inv) return null;
  const order = inv.order
    ? await Order.findById(inv.order).select('salesExec handledBy totalPaid settledAmount clientSnapshot prospect creditDays orderType orderNumber').populate('prospect', PROSPECT_FIELDS).lean()
    : null;
  const c = inv.customerSnapshot || {};
  const oc = order?.clientSnapshot || {};
  const op = order?.prospect || {};
  const paid = Number(order?.totalPaid || 0);
  const settled = Number(order?.settledAmount || 0);
  const balance = Math.max(0, Number(inv.grandTotal || 0) - paid - settled);
  return {
    type,
    raw: inv,
    order,
    ownerId: order?.salesExec,
    handledBy: order?.handledBy,
    number: inv.invoiceNumber,
    clientName: oc.contactPerson || c.name || op.name || c.company || 'Customer',
    company: c.company || oc.company || op.company || '',
    email: c.email || oc.email || op.email || '',
    phone: c.phone || oc.phone || op.phone || '',
    amount: inv.grandTotal,
    paid,
    balance,
    extra: balance > 0 ? `Balance due ₹${money(balance)}` : settled > 0 ? 'Settled, nothing left to pay. Thank you!' : 'Fully paid. Thank you!',
    blocked: inv.status === 'CANCELLED' ? 'This invoice is cancelled, so it cannot be sent.' : '',
  };
}

async function mayAccess(user, type, doc) {
  if (!CAN_SEND[type].includes(user?.role)) return false;
  if (!SALES_SCOPED.includes(user.role)) return true;
  const ids = await getManagedUserIds(user);
  if (ids === null) return true;
  return [doc.ownerId, doc.handledBy].some((o) => o && ids.includes(String(o)));
}

async function readyChannels() {
  const docs = await IntegrationRegistry.find({ provider: { $in: ['WHATSAPP', 'EMAIL_SMTP', 'SMS'] } }).lean();
  const on = (p) => docs.some((d) => d.provider === p && d.status === 'CONNECTED' && d.isActive);
  return { email: on('EMAIL_SMTP'), whatsapp: on('WHATSAPP'), sms: on('SMS'), whatsappDoc: docs.find((d) => d.provider === 'WHATSAPP') };
}

async function guardDoc(req, res) {
  const type = String(req.params.type || '').toLowerCase();
  if (!['quotation', 'invoice'].includes(type)) {
    res.status(404).json({ success: false, message: 'Only quotations and invoices can be sent.' });
    return null;
  }
  const doc = await loadDoc(type, req.params.id);
  if (!doc) {
    res.status(404).json({ success: false, message: `${type === 'quotation' ? 'Quotation' : 'Invoice'} not found.` });
    return null;
  }
  if (!(await mayAccess(req.user, type, doc))) {
    res.status(403).json({ success: false, message: `You cannot send this ${type}.` });
    return null;
  }
  return doc;
}

const label = (doc) => (doc.type === 'quotation' ? 'Quotation' : 'Invoice');

// ── GET send-info ─────────────────────────────────────────────────────────────
exports.sendInfo = async (req, res) => {
  try {
    const doc = await guardDoc(req, res);
    if (!doc) return;
    const ready = await readyChannels();
    const history = await DocumentSendLog.find({ docType: doc.type, docId: doc.raw._id })
      .sort({ createdAt: -1 }).limit(10).populate('sentBy', 'name').lean();
    res.json({
      success: true,
      data: {
        type: doc.type,
        number: doc.number,
        clientName: doc.clientName,
        company: doc.company,
        email: doc.email,
        phone: doc.phone,
        amount: doc.amount,
        extra: doc.extra,
        blocked: doc.blocked,
        link: linkFor(req, doc.type, doc.raw._id),
        linkDays: LINK_DAYS,
        channels: { email: ready.email, whatsapp: ready.whatsapp, sms: ready.sms },
        history: history.map((h) => ({ channel: h.channel, to: h.sentTo, status: h.status, error: h.error, at: h.createdAt, by: h.sentBy?.name || '' })),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ── Message builders ──────────────────────────────────────────────────────────
function emailFor(doc, link, company, sender, note) {
  const kind = label(doc);
  const amountLine = doc.type === 'quotation'
    ? `Total: ₹${money(doc.amount)}`
    : `Invoice total: ₹${money(doc.amount)}${doc.paid ? ` · Received: ₹${money(doc.paid)}` : ''}`;
  const subject = `${kind} ${doc.number} from ${company.companyName || 'us'}`;
  const text = [
    `Dear ${doc.clientName},`,
    '',
    doc.type === 'quotation' ? 'Thank you for your enquiry. Please find our quotation below.' : 'Thank you for your business. Please find your invoice below.',
    note ? `\n${note}\n` : '',
    `${kind} number: ${doc.number}`,
    amountLine,
    doc.extra,
    '',
    `View and download the ${kind.toLowerCase()} (PDF): ${link}`,
    '',
    'Regards,',
    sender,
    company.companyName || '',
    [company.contactPhone, company.contactEmail].filter(Boolean).join(' · '),
  ].filter((l) => l !== undefined).join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#f4f5fb;font-family:Segoe UI,Arial,sans-serif;color:#1e293b">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e2e8f0">
      ${company.logoUrl && /^https?:/.test(company.logoUrl) ? `<img src="${esc(company.logoUrl)}" alt="${esc(company.companyName)}" style="max-height:48px;margin-bottom:16px">` : `<p style="margin:0 0 16px;font-weight:700;font-size:18px">${esc(company.companyName)}</p>`}
      <p style="margin:0 0 12px">Dear ${esc(doc.clientName)},</p>
      <p style="margin:0 0 16px">${doc.type === 'quotation' ? 'Thank you for your enquiry. Please find our quotation below.' : 'Thank you for your business. Please find your invoice below.'}</p>
      ${note ? `<p style="margin:0 0 16px;padding:12px 14px;background:#f8fafc;border-radius:10px;white-space:pre-line">${esc(note)}</p>` : ''}
      <table style="width:100%;border-collapse:collapse;margin:0 0 20px;font-size:14px">
        <tr><td style="padding:6px 0;color:#64748b">${kind} number</td><td style="padding:6px 0;text-align:right;font-weight:600">${esc(doc.number)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">${doc.type === 'quotation' ? 'Total' : 'Invoice total'}</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:16px">₹${money(doc.amount)}</td></tr>
        ${doc.type === 'invoice' && doc.paid ? `<tr><td style="padding:6px 0;color:#64748b">Received</td><td style="padding:6px 0;text-align:right">₹${money(doc.paid)}</td></tr>` : ''}
        ${doc.extra ? `<tr><td colspan="2" style="padding:6px 0;color:#475569">${esc(doc.extra)}</td></tr>` : ''}
      </table>
      <a href="${esc(link)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">View and download ${kind.toLowerCase()}</a>
      <p style="margin:24px 0 0;font-size:14px">Regards,<br>${esc(sender)}<br>${esc(company.companyName)}</p>
    </div>
    <p style="font-size:12px;color:#94a3b8;text-align:center;margin:14px 0 0">${esc([company.contactPhone, company.contactEmail].filter(Boolean).join(' · '))}</p>
  </div></body></html>`;
  return { subject, text, html };
}

function shortText(doc, link, company) {
  const kind = doc.type === 'quotation' ? 'quotation' : 'invoice';
  return `Dear ${doc.clientName}, your ${kind} ${doc.number} for Rs ${money(doc.amount)} from ${company.companyName || 'us'} is ready. View: ${link}`;
}

function whatsAppText(doc, link, company, sender, note) {
  const kind = label(doc);
  return [
    `*${kind} ${doc.number}* from ${company.companyName || ''}`.trim(),
    '',
    `Dear ${doc.clientName},`,
    doc.type === 'quotation' ? 'Please find our quotation for your requirement.' : 'Please find your invoice.',
    note ? `\n${note}` : '',
    '',
    `*${doc.type === 'quotation' ? 'Total' : 'Invoice total'}: ₹${money(doc.amount)}*`,
    doc.extra,
    '',
    `View and download (PDF): ${link}`,
    '',
    'Regards,',
    sender,
  ].filter((l) => l !== undefined).join('\n');
}

// ── Senders: each returns { ok, to, message, id? } ────────────────────────────
async function viaEmail(to, doc, link, company, sender, note) {
  const smtp = await resolveSmtp();
  const mail = emailFor(doc, link, company, sender, note);
  const r = await emailProvider.send({ to, ...mail }, { smtp });
  return { ok: r.success, message: r.success ? `Email sent to ${to}` : r.error, id: r.messageId };
}

async function viaSms(to, doc, link, company) {
  const sms = await resolveSms();
  if (sms) {
    const tpl = doc.type === 'quotation' ? sms.quotationTemplateId : sms.invoiceTemplateId;
    if (tpl) sms.dltTemplateId = tpl;
  }
  const r = await smsProvider.send({ to, message: shortText(doc, link, company) }, { sms });
  return { ok: r.success, message: r.success ? `SMS sent to ${to}` : r.error, id: r.messageId };
}

async function viaWhatsApp(to, doc, link, company, sender, note, waDoc) {
  const c = waDoc?.config || {};
  const creds = { accessToken: decrypt(c.accessToken), phoneNumberId: c.phoneNumberId };
  const template = doc.type === 'quotation' ? c.quotationTemplate : c.invoiceTemplate;
  const digits = phoneDigits(to);
  // Outside a 24-hour chat window Meta only delivers approved templates.
  // Template body variables: {{1}} client name, {{2}} document number, {{3}} amount, {{4}} link.
  const payload = template
    ? whatsAppProvider.formatPayload({
      recipientPhone: digits,
      templateName: template,
      language: c.templateLanguage || 'en',
      variables: [doc.clientName, doc.number, `₹${money(doc.amount)}`, link],
    })
    : { messaging_product: 'whatsapp', recipient_type: 'individual', to: digits, type: 'text', text: { preview_url: true, body: whatsAppText(doc, link, company, sender, note) } };
  const r = await whatsAppProvider.send(payload, creds);
  let message = r.success ? `WhatsApp sent to ${to}` : r.error;
  if (!r.success && !template && /re-engagement|24 hours|outside the allowed window|131047/i.test(`${r.error} ${JSON.stringify(r.rawResponse || {})}`)) {
    message = 'The client has not messaged you in the last 24 hours, so WhatsApp only allows an approved template. Add a quotation/invoice template name in Communication Center > WhatsApp.';
  }
  return { ok: r.success, message, id: r.messageId };
}

// ── POST send ─────────────────────────────────────────────────────────────────
exports.send = async (req, res) => {
  try {
    const doc = await guardDoc(req, res);
    if (!doc) return;
    if (doc.blocked) return res.status(400).json({ success: false, message: doc.blocked });

    const clean = (v) => (typeof v === 'string' ? v.trim() : '');
    const wanted = { EMAIL: clean(req.body.email), WHATSAPP: clean(req.body.whatsapp), SMS: clean(req.body.sms) };
    const note = clean(req.body.note).slice(0, 1000);
    if (!Object.values(wanted).some(Boolean)) {
      return res.status(400).json({ success: false, message: 'Choose at least one way to send it, with an email address or mobile number.' });
    }

    const ready = await readyChannels();
    const company = await companyProfile();
    const sender = req.user?.name || company.companyName || '';
    const link = linkFor(req, doc.type, doc.raw._id);
    const notReady = { EMAIL: !ready.email, WHATSAPP: !ready.whatsapp, SMS: !ready.sms };
    const names = { EMAIL: 'Email', WHATSAPP: 'WhatsApp', SMS: 'SMS' };

    const results = [];
    for (const [channel, to] of Object.entries(wanted)) {
      if (!to) continue;
      let r;
      if (notReady[channel]) {
        r = { ok: false, message: `${names[channel]} is not set up. An admin can set it up in Communication Center.` };
      } else {
        try {
          if (channel === 'EMAIL') r = await viaEmail(to, doc, link, company, sender, note);
          else if (channel === 'SMS') r = await viaSms(to, doc, link, company);
          else r = await viaWhatsApp(to, doc, link, company, sender, note, ready.whatsappDoc);
        } catch (err) {
          r = { ok: false, message: err.message };
        }
      }
      results.push({ channel, to, ok: Boolean(r.ok), message: r.message });
      await DocumentSendLog.create({
        docType: doc.type, docId: doc.raw._id, docNumber: doc.number, channel, sentTo: to,
        status: r.ok ? 'SENT' : 'FAILED', error: r.ok ? undefined : String(r.message || '').slice(0, 500),
        providerMessageId: r.id, sentBy: req.user?._id,
      }).catch((e) => console.warn('[DocumentSend] log failed:', e.message));
    }

    const anyOk = results.some((r) => r.ok);
    if (anyOk && doc.type === 'quotation' && doc.raw.status === 'Draft') {
      await Quotation.updateOne({ _id: doc.raw._id }, { $set: { status: 'Sent' } });
    }
    const allOk = results.every((r) => r.ok);
    res.status(anyOk ? 200 : 400).json({
      success: anyOk,
      message: allOk ? `${label(doc)} sent.` : anyOk ? 'Sent on some channels. See below.' : 'Nothing was sent. See below.',
      data: { results, link },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ── GET public document (client page, no login) ───────────────────────────────
const INVOICE_TO_VIEW = (inv, order) => {
  const c = inv.customerSnapshot || {};
  const oc = order?.clientSnapshot || {};
  return {
    _id: inv._id,
    invoiceNumber: inv.invoiceNumber,
    invoiceType: inv.invoiceType,
    invoiceDate: inv.invoiceDate,
    creditDays: order?.creditDays,
    orderType: order?.orderType,
    clientSnapshot: {
      company: c.company || oc.company,
      name: c.name || oc.name,
      contactPerson: oc.contactPerson || (c.company ? c.name : ''),
      address: c.address || oc.address,
      phone: c.phone || oc.phone,
      gstin: c.gstin,
      panNumber: c.panNumber,
      state: c.state,
      placeOfSupply: inv.placeOfSupply || c.state,
    },
    lineItems: (inv.lineItems || []).map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unitPrice: li.rate,
      discount: li.discount || 0,
      taxAmount: li.gstAmount || 0,
      amount: li.taxableValue ?? (Number(li.quantity || 0) * Number(li.rate || 0)),
    })),
    subtotal: inv.taxableAmount ?? inv.subtotal,
    totalGST: inv.totalGST,
    grandTotal: inv.grandTotal,
    totalPaid: order?.totalPaid || 0,
    settledAmount: order?.settledAmount || 0,
    status: inv.status,
  };
};

exports.publicDocument = async (req, res) => {
  try {
    const ref = readToken(req.params.token);
    if (!ref) return res.status(404).json({ success: false, message: 'This link is not valid or has expired. Ask us for a new one.' });
    const profile = await companyProfile();
    const safeProfile = { ...profile };
    for (const k of ['_id', '__v', 'createdBy', 'updatedBy', 'isDefault', 'name']) delete safeProfile[k];
    for (const k of profile.hiddenImages || []) safeProfile[k] = ''; // switched off: the client's page does not get it at all

    if (ref.type === 'quotation') {
      const q = await Quotation.findById(ref.id).populate('prospect', PROSPECT_FIELDS).lean();
      if (!q || q.status === 'Rejected' || (q.requiresApproval && q.status === 'Draft')) {
        return res.status(404).json({ success: false, message: 'This quotation is no longer available.' });
      }
      if (q.status === 'Sent') await Quotation.updateOne({ _id: q._id }, { $set: { status: 'Viewed' } });
      const pick = ['_id', 'quotationId', 'quotationNumber', 'quotationDate', 'date', 'createdAt', 'validUntil', 'items', 'subtotal', 'discount', 'tax', 'additionalCharges', 'totalAmount', 'terms', 'notes', 'clientSnapshot', 'templateSnapshot', 'prospect'];
      const view = Object.fromEntries(pick.filter((k) => q[k] !== undefined).map((k) => [k, q[k]]));
      if (view.templateSnapshot) for (const k of Template.PICTURE_FIELDS) delete view.templateSnapshot[k]; // older ones have a copy
      view.status = q.status === 'Sent' ? 'Viewed' : q.status;
      return res.json({ success: true, data: { type: 'quotation', document: view, profile: safeProfile } });
    }

    const inv = await Invoice.findById(ref.id).lean();
    if (!inv || inv.status === 'CANCELLED') return res.status(404).json({ success: false, message: 'This invoice is no longer available.' });
    const order = inv.order ? await Order.findById(inv.order).select('totalPaid settledAmount clientSnapshot creditDays orderType').lean() : null;
    return res.json({ success: true, data: { type: 'invoice', document: INVOICE_TO_VIEW(inv, order), profile: safeProfile } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Could not open this document.' });
  }
};
