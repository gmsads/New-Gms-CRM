// Order types (price lists). A client who has ordered before gets the matching renewal type.
export const BASE_ORDER_TYPES = [
  { key: 'retail', name: 'Retail' },
  { key: 'agent', name: 'Agent / Channel partner' },
  { key: 'corporate', name: 'Corporate' },
];
export const RENEWAL_ORDER_TYPES = [
  { key: 'renewal', name: 'Retail renewal' },
  { key: 'agentRenewal', name: 'Agent renewal' },
  { key: 'corporateRenewal', name: 'Corporate renewal' },
];
export const RENEWAL_OF = { retail: 'renewal', agent: 'agentRenewal', corporate: 'corporateRenewal' };
export const ORDER_TYPES = [...BASE_ORDER_TYPES, ...RENEWAL_ORDER_TYPES];

const find = (key) => ORDER_TYPES.find((t) => t.key.toLowerCase() === String(key || '').trim().toLowerCase());
/** The name to show. Imported orders can hold any words, so those are shown as they are. */
export const orderTypeName = (key) => find(key)?.name || String(key || '');
export const orderTypeKey = (key) => find(key)?.key || '';

/** The price list a client's saved type stands for. */
export const baseTypeOf = (type) => {
  const t = String(type || '').toLowerCase();
  if (t.includes('corporate')) return 'corporate';
  return /agent|channel|partner/.test(t) ? 'agent' : 'retail';
};
