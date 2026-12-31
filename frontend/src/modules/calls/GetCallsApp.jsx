import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { APP_FILE, canPickApp, saveApp, savedApp, useCallsApp } from './phoneApps';

const HIDE = 'gms_calls_app_hidden';
const hidden = () => { try { return Boolean(localStorage.getItem(HIDE)); } catch { return false; } };

/** On Android, once the app file is published: how to install the app that times own-phone calls. `missing`: they picked it, but it is not on this phone. */
export default function GetCallsApp({ missing }) {
  const ready = useCallsApp();
  const [gone, setGone] = useState(hidden);
  const [on, setOn] = useState(() => { if (missing && savedApp() === 'gms') saveApp(''); return savedApp() === 'gms'; });
  if (!canPickApp() || !ready || (!missing && (gone || on))) return null;
  const close = () => { try { localStorage.setItem(HIDE, '1'); } catch { /* private window */ } setGone(true); };
  return (
    <section aria-label="GMS Calls app" className="rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-100">
      <div className="flex items-start gap-3">
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-ink-700" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-ink-950">{missing ? 'The GMS Calls app is not on this phone' : 'Get exact call times'}</h2>
          <p className="mt-1 text-sm text-paper-700">Install the GMS Calls app. It times the calls you start from the CRM and sends the time here. It does not read your other calls.</p>
        </div>
        {!missing && <button type="button" onClick={close} aria-label="Hide" className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-paper-600 hover:bg-ink-100"><X className="h-5 w-5" /></button>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={APP_FILE} download className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink-700 px-4 text-sm font-semibold text-white hover:bg-ink-800"><Download className="h-4 w-4" aria-hidden="true" />Download the app</a>
        <button type="button" onClick={() => { saveApp('gms'); setOn(true); if (missing) window.location.replace('/calls'); }} className="inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold text-ink-800 ring-1 ring-ink-200 hover:bg-white">I installed it, use it for my calls</button>
      </div>
    </section>
  );
}
