// Client groups the owner reads orders by. orderType is free text from the order form and
// imports (retail, corporate, renewal, corporateRenewal, agent, agentRenewal, ...), so the
// groups are matched by words. The dashboard and the orders list share these rules.
const AGENT = /agent/i;
const CHANNEL = /channel|partner/i;
const RENEWAL = /renewal/i;
const CORPORATE = /corporate/i;

const GROUPS = ['retail', 'corporate', 'renewal', 'agent', 'channel'];

/** Group key for an orderType string (used to label grouped rows). */
const groupOf = (type) => {
  const t = String(type || '');
  if (AGENT.test(t)) return 'agent';
  if (CHANNEL.test(t)) return 'channel';
  if (RENEWAL.test(t)) return 'renewal';
  if (CORPORATE.test(t)) return 'corporate';
  return 'retail';
};

/** Mongo conditions (to push into $and) selecting orders of one group. */
const groupConditions = (group) => {
  switch (group) {
    case 'agent': return [{ orderType: AGENT }];
    case 'channel': return [{ orderType: CHANNEL }, { orderType: { $not: AGENT } }];
    case 'renewal': return [{ orderType: RENEWAL }, { orderType: { $not: AGENT } }, { orderType: { $not: CHANNEL } }];
    case 'corporate': return [{ orderType: CORPORATE }, { orderType: { $not: /agent|channel|partner|renewal/i } }];
    case 'retail': return [{ orderType: { $not: /agent|channel|partner|renewal|corporate/i } }];
    default: return null;
  }
};

module.exports = { GROUPS, groupOf, groupConditions };
