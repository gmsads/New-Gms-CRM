import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { normalizePhone } from '../../utils/normalization';
import { openClientLedger } from '../clientLedger/openClientLedger';

/**
 * Client name that opens the client ledger pop-up. Ctrl/Cmd-click (or middle-click)
 * still opens the full Client 360 page, since the link keeps its address.
 */
const ClientNameLink = ({ clientId, phone, clientName, company, className }) => {
  const safeClientId = typeof clientId === 'object' && clientId !== null ? clientId._id : clientId;
  const normalizedPhone = normalizePhone(phone);

  const destination = normalizedPhone
    ? `/clients/mobile/${normalizedPhone}`
    : `/clients/${safeClientId}`;

  const isMissing = !normalizedPhone && !safeClientId;

  const onClick = (e) => {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (normalizedPhone && openClientLedger({ phone: normalizedPhone, name: clientName, company })) e.preventDefault();
  };

  // No phone or ID means there is no client page to open: show the name as plain text, not a dead link.
  if (isMissing) {
    return <span className={clsx('font-medium', className)} title="No phone number saved for this client">{clientName || 'Unknown Client'}</span>;
  }

  return (
    <Link
      to={destination}
      className={clsx(
        // Extra vertical padding (cancelled by negative margin) gives a finger-sized tap area without moving the text.
        "inline-block py-1.5 -my-1.5 font-medium text-blue-600 hover:text-blue-800 hover:underline transition-colors cursor-pointer",
        className
      )}
      onClick={onClick}
      title="Open client ledger"
    >
      {clientName || 'Unknown Client'}
    </Link>
  );
};

export default ClientNameLink;
