/**
 * policyResolver.service.js
 * Evaluates notification rules, checks customer preferences/opt-outs, and resolves target channels.
 */

const phoneService = require('../../../utils/phone.service');
const configService = require('../../../core/config/config.service');
const communicationRegistryService = require('./communicationRegistry.service');
const whatsappOptIn = require('./whatsappOptIn.service');

const messageSwitch = require('./messageSwitch.service');

// A payment carries the client inside its order; a vendor message goes to the vendor.
const phoneOf = (p) => p?.vendor?.contactNumber || p?.clientSnapshot?.phone || p?.client?.phone
  || p?.prospect?.phone || p?.order?.clientSnapshot?.phone || p?.phone || null;

const OPT_IN_REASON = 'Recipient has not opted in to WhatsApp messages';

class PolicyResolverService {
  /**
   * Resolves target channels and validates recipient contacts for a domain event,
   * then removes WHATSAPP when the recipient has not opted in.
   * @param {string} eventName
   * @param {Object} payload
   * @returns {Promise<{ allowed: boolean, channels: Array<string>, recipientPhone: string|null, reason?: string, plan?: Object, optInSkipped?: boolean }>}
   */
  async resolve(eventName, payload = {}) {
    const off = await messageSwitch.whyOff(eventName);
    if (off) return { allowed: false, channels: [], recipientPhone: null, reason: off };

    const result = await this._resolveChannels(eventName, payload);
    if (!result.allowed || !result.channels.includes('WHATSAPP')) return result;

    const rawPhone = phoneOf(payload);
    if (await whatsappOptIn.isOptedIn(payload, rawPhone)) return result;

    console.log(`[PolicyResolver] ${eventName}: WhatsApp skipped — ${OPT_IN_REASON}.`);
    const channels = result.channels.filter((c) => c !== 'WHATSAPP');
    const plan = result.plan
      ? { ...result.plan, channels: result.plan.channels.filter((c) => c.channel !== 'WHATSAPP') }
      : result.plan;

    if (!channels.length) {
      return { ...result, allowed: false, channels: [], plan, reason: OPT_IN_REASON, optInSkipped: true };
    }
    return { ...result, channels, plan, optInSkipped: true, reason: OPT_IN_REASON };
  }

  async _resolveChannels(eventName, payload = {}) {
    const rawPhone = phoneOf(payload);

    const normalizedPhone = rawPhone ? phoneService.normalize(rawPhone) : null;

    try {
      // 1. Check Global Feature Flag via Config Service
      const commEnabled = await configService.get('COMMUNICATION_ENABLED', 'true');
      if (commEnabled === 'false') {
        return { allowed: false, channels: [], recipientPhone: normalizedPhone, reason: 'Global communication disabled via feature flag' };
      }

      // 2. Fetch Rule from Communication Registry
      const tenantId = payload?.tenantId || null;
      const branchId = payload?.branchId || null;
      
      const rule = await communicationRegistryService.getRule(eventName, tenantId, branchId);
      
      if (rule) {
        console.log(`[PolicyResolver] Registry rule found for ${eventName}`);
        
        // Build Enterprise Communication Plan
        const planChannels = rule.channels.map((ch, index) => {
          return {
            channel: ch,
            provider: rule.providerPriority && rule.providerPriority[index] ? rule.providerPriority[index] : 'DEFAULT',
            priority: index + 1
          };
        });

        const plan = {
          version: 1,
          event: eventName,
          channels: planChannels,
          branchId,
          tenantId,
          correlationId: payload?.correlationId || null,
          featureFlags: {
            COMMUNICATION_ENABLED: commEnabled
          },
          source: 'registry'
        };

        if (!normalizedPhone) {
          return { allowed: false, channels: [], recipientPhone: null, reason: 'No recipient phone number found in event payload', plan };
        }

        return {
          allowed: true,
          channels: rule.channels, // Flat array preserves backward compatibility
          recipientPhone: normalizedPhone,
          plan // The new enterprise contract injected silently
        };
      }
    } catch (err) {
      console.warn(`[PolicyResolver] Error resolving registry/config for ${eventName}. Falling back to legacy logic.`, err.message);
    }

    // 3. LEGACY FALLBACK LOGIC
    console.log(`[PolicyResolver] Using legacy fallback for ${eventName}`);
    const whatsappEnabled = process.env.ENABLE_WHATSAPP_NOTIFICATIONS !== 'false';
    if (!whatsappEnabled) {
      return { allowed: false, channels: [], recipientPhone: null, reason: 'WhatsApp notifications disabled by environment' };
    }

    if (!normalizedPhone) {
      return { allowed: false, channels: [], recipientPhone: null, reason: 'No recipient phone number found in event payload' };
    }

    const channels = ['WHATSAPP'];

    return {
      allowed: true,
      channels,
      recipientPhone: normalizedPhone
    };
  }
}

module.exports = new PolicyResolverService();
