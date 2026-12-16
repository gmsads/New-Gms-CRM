import { useEffect, useState } from 'react';
import { CLIENT_LEDGER_EVENT } from './openClientLedger';
import ClientLedgerModal from './ClientLedgerModal';

/** Mounted once in Layout; shows the client ledger when any page calls openClientLedger(). */
export default function ClientLedgerHost() {
  const [target, setTarget] = useState(null);
  useEffect(() => {
    const onOpen = (e) => setTarget({ ...e.detail, key: Date.now() });
    window.addEventListener(CLIENT_LEDGER_EVENT, onOpen);
    return () => window.removeEventListener(CLIENT_LEDGER_EVENT, onOpen);
  }, []);
  if (!target) return null;
  return <ClientLedgerModal key={target.key} target={target} onClose={() => setTarget(null)} />;
}
