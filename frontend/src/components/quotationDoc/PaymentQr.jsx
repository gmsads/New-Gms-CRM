import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** The UPI link a payment app opens when the QR is scanned. */
const upiLink = ({ upiId, payee, amount, note }) => {
  const p = new URLSearchParams({ pa: upiId, pn: payee || '', cu: 'INR' });
  if (Number(amount) > 0) p.set('am', Number(amount).toFixed(2));
  if (note) p.set('tn', String(note).slice(0, 60));
  return `upi://pay?${p.toString()}`;
};

/**
 * Scan-to-pay QR. Shows the uploaded QR picture when there is one; otherwise makes a QR
 * from the UPI ID, with the amount filled in when it is given.
 */
export default function PaymentQr({ imageUrl, upiId, payee, amount, note, size = 110, className = '' }) {
  const [made, setMade] = useState({ key: '', url: '' });
  const key = !imageUrl && upiId ? upiLink({ upiId, payee, amount, note }) : '';

  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    QRCode.toDataURL(key, { margin: 1, width: size * 3, errorCorrectionLevel: 'M' })
      .then((url) => { if (live) setMade({ key, url }); })
      .catch(() => { if (live) setMade({ key, url: '' }); });
    return () => { live = false; };
  }, [key, size]);

  const src = imageUrl || (made.key === key ? made.url : '');
  if (!src) return null;
  return (
    <img src={src} alt={upiId ? `Scan to pay ${upiId}` : 'Scan to pay'} width={size} height={size}
      className={`block object-contain bg-white ${className}`} style={{ width: size, height: size }} />
  );
}
