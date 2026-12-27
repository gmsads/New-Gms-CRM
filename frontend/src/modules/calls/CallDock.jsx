import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Grip, History, PhoneMissed } from 'lucide-react';
import { openDialpad } from './openCall';
import { useTouchScreen } from './phoneApps';

const side = 'relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium text-paper-700 active:bg-paper-100';

/** Always at the bottom on phones and tablets, never on a desktop. It takes its own space, so it covers nothing. */
export default function CallDock() {
  const show = useTouchScreen();
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const on = (e) => setWaiting(e.detail);
    window.addEventListener('gms:calls-waiting', on);
    return () => window.removeEventListener('gms:calls-waiting', on);
  }, []);
  // Bars that other screens fix to the bottom sit above the dock.
  useEffect(() => {
    document.documentElement.style.setProperty('--dock', show ? '4rem' : '0px');
    return () => document.documentElement.style.removeProperty('--dock');
  }, [show]);
  if (!show) return null;
  return (
    <nav aria-label="Calling" className="flex h-16 shrink-0 items-center gap-2 border-t border-paper-200 bg-white px-3 print:hidden">
      <NavLink to="/calls" end className={side}><History className="h-5 w-5" aria-hidden="true" />Calls</NavLink>
      <button type="button" onClick={openDialpad} className="flex h-12 flex-[1.6] items-center justify-center gap-2 rounded-2xl bg-go-600 text-base font-semibold text-white active:bg-go-700"><Grip className="h-5 w-5" aria-hidden="true" />Dialpad</button>
      <NavLink to="/calls?tab=missed" aria-label={waiting ? `${waiting} missed calls to return` : 'Missed calls'} className={side}>
        <PhoneMissed className="h-5 w-5" aria-hidden="true" />Missed
        {waiting > 0 && <span aria-hidden="true" className="absolute left-1/2 top-0 ml-1.5 min-w-[18px] rounded-full bg-stop-600 px-1 text-center text-[11px] font-bold leading-[18px] text-white">{waiting > 99 ? '99+' : waiting}</span>}
      </NavLink>
    </nav>
  );
}
