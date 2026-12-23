/**
 * templateMapper.service.js
 * Maps a domain event payload to an approved Meta template + variables.
 * Templates live in ../config/whatsappTemplates.config.js (see docs/whatsapp-templates.md).
 */

const { TEMPLATES } = require('../config/whatsappTemplates.config');

// Meta refuses line breaks, tabs and long runs of spaces inside a variable.
const cleanVar = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || '-';

class TemplateMapperService {
  /** @returns {boolean} whether a template exists for this event */
  has(eventName) {
    return Boolean(TEMPLATES[eventName]);
  }

  /**
   * @param {string} eventName
   * @param {Object} payload
   * @returns {{ templateName, templateVersion, category, priority, variables, title, summary, dedupeKey }}
   */
  map(eventName, payload = {}) {
    const t = TEMPLATES[eventName];
    if (!t) {
      throw new Error(`Event "${eventName}" does not have a mapped WhatsApp template configuration.`);
    }
    const variables = t.vars(payload).map(cleanVar);
    const title = t.title(payload);
    return {
      templateName: t.templateName,
      templateVersion: 'v1.0',
      category: t.category,
      priority: t.priority,
      variables,
      title,
      summary: `${title} — sent template ${t.templateName}`,
      // Keyed by template (not event) so e.g. PAYMENT_RECEIVED + PAYMENT_VERIFIED for one payment send once.
      // No business id -> no business-level dedupe (publisher falls back to the event id).
      dedupeKey: t.key(payload) ? `${t.templateName}:${t.key(payload)}` : null,
    };
  }
}

module.exports = new TemplateMapperService();
