import { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import { openDialpad } from './openCall';

/** In the page header. The red number is how many missed calls wait for a call back. */
export default function DialpadButton() {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const on = (e) => setWaiting(e.detail);
    window.addEventListener('gms:calls-waiting', on);
    return () => window.removeEventListener('gms:calls-waiting', on);
  }, []);
  return (
    <button type="button" onClick={openDialpad} aria-label={waiting ? `Dialpad, ${waiting} missed calls to return` : 'Dialpad'} title="Dialpad" className="relative grid h-11 w-11 place-items-center rounded-full text-ink-700 hover:bg-muted/50">
      <Phone className="h-5 w-5" aria-hidden="true" />
      {waiting > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-stop-600 px-1 text-center text-[11px] font-bold leading-[18px] text-white" aria-hidden="true">{waiting > 99 ? '99+' : waiting}</span>}
    </button>
  );
}
