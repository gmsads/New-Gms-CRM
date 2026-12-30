import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Delete, Phone, X } from 'lucide-react';
import api from '../../services/api';
import { openCall, tenDigits } from './openCall';
import { APPS, canPickApp, saveApp, savedApp } from './phoneApps';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', 'back'];

export default function Dialpad({ token, ready, onClose }) {
  const [number, setNumber] = useState('');
  const [found, setFound] = useState(null);
  const [app, setApp] = useState(savedApp);
  const field = useRef(null);
  const ten = tenDigits(number);
  const who = found?.phone === ten ? found : null;

  useEffect(() => {
    // On a phone the big keys are used, so the keyboard should not cover them.
    if (window.matchMedia('(hover: hover)').matches) field.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!ten) return undefined;
    let live = true;
    api.get(`/telecrm/calls/lookup?phone=${ten}`, token).then((r) => { if (live) setFound(r.data); }, () => {});
    return () => { live = false; };
  }, [ten, token]);

  const press = (k) => setNumber((n) => (k === 'back' ? n.slice(0, -1) : `${n}${k}`.slice(0, 16)));
  const call = (e) => { e.preventDefault(); if (!ten) return; openCall({ phone: ten, name: who?.name || who?.company }); onClose(); };
  const line = !number ? 'Type or paste any Indian number' : !ten ? 'Enter all 10 digits' : !who ? ' '
    : who.hidden ? 'Already in the CRM, with another team' : who.known ? `${who.name || who.company}${who.company && who.company !== who.name && who.name ? `, ${who.company}` : ''} (${who.kind.toLowerCase()})` : who.insider ? `One of our ${who.insider === 'staff' ? 'staff' : 'vendors'}` : 'New number, not in the CRM';

  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="dialpad-title">
      <div className="absolute inset-0 modal-backdrop" onClick={onClose} aria-hidden="true" />
      <form onSubmit={call} className="relative max-h-[96dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-w-sm sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 id="dialpad-title" className="text-lg font-semibold text-ink-950">Dialpad</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full text-paper-500 hover:bg-paper-100"><X className="h-5 w-5" /></button>
        </div>
        <input ref={field} type="tel" inputMode="tel" autoComplete="off" aria-label="Phone number" value={number} onChange={(e) => setNumber(e.target.value.replace(/[^\d+\s()-]/g, '').slice(0, 20))}
          className="mt-2 h-14 w-full rounded-xl border-0 bg-paper-50 px-3 text-center text-2xl font-semibold tabular-nums tracking-wide text-ink-950 focus:outline-none focus:ring-2 focus:ring-ink-500" />
        <p role="status" className="mt-2 min-h-5 truncate text-center text-sm text-paper-600">{line}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete last digit' : k}
              className="grid h-14 place-items-center rounded-2xl bg-paper-50 text-xl font-semibold text-ink-950 hover:bg-paper-100 active:bg-paper-200">{k === 'back' ? <Delete className="h-5 w-5" aria-hidden="true" /> : k}</button>
          ))}
        </div>
        <button type="submit" disabled={!ten} className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-go-600 text-base font-semibold text-white hover:bg-go-700 disabled:opacity-40"><Phone className="h-5 w-5" aria-hidden="true" /> Call</button>
        <p className="mt-3 text-center text-xs text-paper-600">{ready?.company ? 'Your phone rings first, then the client is called from the company number.' : canPickApp() && app ? `Calls from your own phone with ${APPS[app]}.` : canPickApp() ? 'Calls from your own phone. You choose Phone or Truecaller next.' : 'Company number is not connected yet. This calls from your own phone.'}</p>
        {!ready?.company && canPickApp() && app && <button type="button" onClick={() => { saveApp(''); setApp(''); }} className="mx-auto flex min-h-11 items-center px-3 text-sm font-semibold text-ink-700 underline">Ask me each time</button>}
        <div className="mt-2 flex justify-center gap-2 text-sm font-semibold text-ink-700">
          <Link to="/calls" onClick={onClose} className="inline-flex min-h-11 items-center px-3 hover:underline">All calls</Link>
          <Link to="/calls?tab=missed" onClick={onClose} className="inline-flex min-h-11 items-center px-3 hover:underline">Missed calls{ready?.waiting ? ` (${ready.waiting})` : ''}</Link>
        </div>
      </form>
    </div>
  );
}
