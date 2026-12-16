// Opens the client ledger pop-up from anywhere: openClientLedger({ phone, name, company }).
// ClientLedgerHost (mounted once in Layout) listens for this event.
export const CLIENT_LEDGER_EVENT = 'gms:open-client-ledger';

export function openClientLedger(detail) {
  if (!detail?.phone) return false;
  window.dispatchEvent(new CustomEvent(CLIENT_LEDGER_EVENT, { detail }));
  return true;
}
