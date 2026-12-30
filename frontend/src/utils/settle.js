/* Words and limits for settlements and client approvals. The server checks the same limits again. */
export const LIMITS = { ACCOUNTS: 5000, BRANCH_HEAD: 25000 };
export const isTop = (user) => ['ADMIN', 'MD_CEO', 'CEO', 'MD'].includes(user?.role);
export const limitOf = (user) => (isTop(user) ? Infinity : LIMITS[user?.role] || 0);
export const FAULTS = [['OURS', 'Our company'], ['CLIENT', 'Client'], ['BOTH', 'Both']];
export const faultName = (f) => FAULTS.find(([k]) => k === f)?.[1] || 'Not recorded';
export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const isHeld = (order) => ['Waiting', 'Rejected'].includes(order?.clientHold?.status);
/** What to tell the person who just entered an order for a client with old dues. */
export const heldMessage = (order) => (order?.clientHold?.status === 'Waiting' ? `Order ${order.orderNumber || ''} was sent for approval, because this client has old dues or an earlier settlement.` : '');

/** "₹12,000 not paid, ₹5,000 settled before (our fault)" */
export const recordLine = (r = {}) => {
  const fault = !r.settled ? '' : r.ours >= r.settled ? ' (our fault)' : r.client >= r.settled ? ' (client’s fault)' : '';
  return [r.overdue > 0 && `${inr(r.overdue)} not paid on older orders`, r.settled > 0 && `${inr(r.settled)} settled before${fault}`].filter(Boolean).join(', ');
};
