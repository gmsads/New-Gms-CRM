import { useCallback, useEffect, useRef, useState } from 'react';
import { Phone, PhoneCall, PhoneOff, SkipForward } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import leadApi from '../../services/lead.api';
import { CALL_DONE_EVENT, CALL_EVENT, DIALPAD_EVENT, openCall, tenDigits } from './openCall';
import { clock, showPhone } from './callFormat';
import AfterCall from './AfterCall';
import { Box, main } from './CallBox';
import Dialpad from './Dialpad';
import { APPS, canPickApp, newRef, openPhone, saveApp, savedApp, useCallsApp } from './phoneApps';
import { away, sinceTap, startAway, stopAway, watchAway } from './awayTime';

const KEEP = 'gms_call'; // a reload during a call must not lose it. Ids only, no names or numbers.
const keep = (v) => { try { if (v) sessionStorage.setItem(KEEP, JSON.stringify(v)); else sessionStorage.removeItem(KEEP); } catch { /* private window */ } };

/** Mounted once in Layout. Every Call button in the CRM ends up here. */
export default function CallHost() {
  const { user } = useAuth();
  const token = user?.token;
  const [ready, setReady] = useState(null);
  const [pad, setPad] = useState(false);
  // stage: starting | choose | live | unsaved | after | failed
  const [now, setNow] = useState(null);
  const [list, setList] = useState(null); // { leads, at }
  const [always, setAlways] = useState(false); // use the same calling app from now on
  const [secs, setSecs] = useState(0);
  const appReady = useCallsApp();
  const busy = useRef(false); // a call is going on, or its result is not saved yet

  const refresh = useCallback(() => api.get('/telecrm/calls/ready', token).then((r) => {
    setReady(r.data);
    window.dispatchEvent(new CustomEvent('gms:calls-waiting', { detail: r.data.waiting }));
    return r.data;
  }), [token]);

  useEffect(() => {
    if (!token) return undefined;
    refresh().catch(() => {});
    const t = setInterval(() => { if (document.visibilityState === 'visible') refresh().catch(() => {}); }, 120000);
    return () => clearInterval(t);
  }, [token, refresh]);

  // Own phone: its call screen opens, and the CRM keeps the fact that a call was made.
  // `again`: the phone was opened before, only the saving failed.
  const callOwnPhone = useCallback(async ({ phone, name, lead, ref = newRef() }, app, again = false) => {
    busy.current = true;
    if (!again) { startAway(); openPhone(tenDigits(phone) || phone, app, ref); }
    setNow({ stage: 'starting', phone, name, lead }); // a second tap must not log a second call
    try {
      const { data } = await leadApi.initiateCall(phone, lead?._id, token, { ref, ago: sinceTap() });
      keep({ id: data.callId, lead: lead?._id, own: true });
      setNow({ stage: 'after', own: true, phone, name, lead, call: { id: data.callId, seconds: null, connected: false } });
    } catch (e) { setNow({ stage: 'unsaved', phone, name, lead, ref, error: e.message }); }
  }, [token]);

  const begin = useCallback(async ({ phone, name, lead }) => {
    // Phones only let a page open the calling app right after a tap, so do not wait for the server here.
    if (canPickApp() && savedApp() && ready && !ready.company) { await callOwnPhone({ phone, name, lead }, savedApp()); return; }
    busy.current = true;
    setNow({ stage: 'starting', phone, name, lead });
    const fail = (error) => { busy.current = false; setNow({ stage: 'failed', phone, name, lead, error }); };
    let info;
    try { info = await refresh(); } catch (e) { fail(e.message); return; }
    if (info.company && tenDigits(phone)) {
      try {
        const { data } = await api.post('/telecrm/calls/start', { phone }, token);
        keep({ id: data.id, lead: lead?._id });
        setSecs(0);
        setNow({ stage: 'live', phone, name: name || data.name || data.company, lead, call: data });
        return;
      } catch (e) {
        if (e.code !== 'NOT_CONNECTED') { fail(e.message); return; }
      }
    }
    // Nothing is called yet, so dialling another number may still replace this one.
    if (canPickApp()) { busy.current = false; setNow({ stage: 'choose', phone, name, lead }); return; }
    await callOwnPhone({ phone, name, lead });
  }, [ready, refresh, token, callOwnPhone]);

  // Taking calls from every screen
  useEffect(() => {
    if (!token) return undefined;
    const onCall = (e) => {
      e.preventDefault();
      const { list: leads, ...call } = e.detail;
      if (busy.current) { setNow((n) => (n ? { ...n, wait: true } : n)); return; }
      if (leads) { setNow(null); setList(leads.length ? { leads, at: 0 } : null); return; }
      begin(call);
    };
    const onPad = () => setPad(true);
    window.addEventListener(CALL_EVENT, onCall);
    window.addEventListener(DIALPAD_EVENT, onPad);
    return () => { window.removeEventListener(CALL_EVENT, onCall); window.removeEventListener(DIALPAD_EVENT, onPad); };
  }, [token, begin]);

  // After a reload, pick up the call that was going on
  useEffect(() => {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEEP) || 'null'); } catch { /* nothing kept */ }
    if (!token || !saved?.id) return;
    Promise.all([api.get(`/telecrm/calls/${saved.id}`, token), saved.lead ? leadApi.getActivity(saved.lead, token).catch(() => null) : null]).then(([r, l]) => {
      if (busy.current) return;
      busy.current = true;
      setNow({ stage: saved.own ? 'after' : 'live', own: saved.own, phone: r.data.phone, name: r.data.name || r.data.company, lead: l?.data?.lead, call: r.data });
    }).catch(() => keep(null));
  }, [token]);

  // Own phone: when the person comes back, keep how long they were away. The server marks it as a guess.
  const ownId = now?.stage === 'after' && now.own ? now.call.id : null;
  useEffect(() => {
    if (!ownId) return undefined;
    let sent = false;
    return watchAway(() => {
      const t = away();
      if (!t || sent) return;
      sent = true;
      api.post(`/telecrm/calls/${ownId}/about`, t, token).then(() => stopAway(), (e) => { if (!e.status || e.status >= 500) sent = false; });
    });
  }, [ownId, token]);

  // How is the call going?
  const liveId = now?.stage === 'live' ? now.call.id : null;
  useEffect(() => {
    if (!liveId) return undefined;
    let on = true; let timer;
    const look = async () => {
      let gap = document.visibilityState === 'visible' ? 2000 : 6000;
      try {
        const { data } = await api.get(`/telecrm/calls/${liveId}`, token);
        if (!on) return;
        if (!data.live) {
          keep(null);
          const failed = data.status === 'Not Placed' || (data.status === 'Dialled' && data.problem);
          if (failed) busy.current = false;
          setNow((n) => ({ ...n, stage: failed ? 'failed' : 'after', error: data.problem || 'The call did not start.', call: data }));
          window.dispatchEvent(new Event(CALL_DONE_EVENT));
          return;
        }
        setNow((n) => (n?.call ? { ...n, call: data } : n));
      } catch { gap = 5000; }
      if (on) timer = setTimeout(look, gap);
    };
    timer = setTimeout(look, 1500);
    return () => { on = false; clearTimeout(timer); };
  }, [liveId, token]);

  const talking = now?.stage === 'live' && now.call.talking;
  useEffect(() => {
    if (!talking) return undefined;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [talking]);

  const done = () => {
    busy.current = false; keep(null); setNow(null);
    window.dispatchEvent(new Event(CALL_DONE_EVENT));
    setList((l) => (l && l.at + 1 < l.leads.length ? { ...l, at: l.at + 1 } : null));
    refresh().catch(() => {});
  };
  const name = now?.name || showPhone(tenDigits(now?.phone) || now?.phone);
  const wait = now?.wait && <p role="alert" className="mt-3 rounded-xl bg-gold-50 p-3 text-sm text-gold-900">Finish this call first, then call the next client.</p>;
  const next = list?.leads[list.at];

  return (
    <>
      {pad && <Dialpad token={token} ready={ready} onClose={() => setPad(false)} />}

      {now?.stage === 'starting' && <Box icon={Phone} title={`Calling ${name}`} text="Getting ready…" />}
      {now?.stage === 'choose' && (
        <Box icon={Phone} title={`Call ${name}`} text="Call with" onClose={() => setNow(null)}>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(APPS).filter(([app]) => app !== 'gms' || (appReady && tenDigits(now.phone))).map(([app, label]) => <button key={app} type="button" onClick={() => { if (always) saveApp(app); callOwnPhone(now, app); }} className={`${main} text-white ${app === 'phone' ? 'bg-go-600 hover:bg-go-700' : 'bg-ink-600 hover:bg-ink-700'}`}>{label}</button>)}
          </div>
          <label className="mt-2 flex min-h-11 items-center gap-3 text-sm text-ink-900"><input type="checkbox" className="h-5 w-5 accent-ink-600" checked={always} onChange={(e) => setAlways(e.target.checked)} />Always use the one I pick</label>
          <p className="text-sm text-paper-600">Press Call on the next screen. After the call, come back here to save the result.</p>
        </Box>
      )}
      {now?.stage === 'live' && (
        <Box icon={PhoneCall} tone="go" title={talking ? `Talking to ${name}` : `Pick up your phone to talk to ${name}`}
          text={talking ? <>About <span className="tabular-nums">{clock(secs)}</span>{ready?.recorded ? ', being recorded' : ''}</> : 'Your phone rings first. When you pick up, the client is called.'}>
          {wait}
        </Box>
      )}
      {now?.stage === 'failed' && (
        <Box icon={PhoneOff} tone="stop" title={`Could not call ${name}`} text={now.error} onClose={() => setNow(null)}>
          <div className="mt-3 flex gap-2"><button type="button" onClick={() => openCall({ phone: now.phone, name: now.name, lead: now.lead })} className={`${main} bg-go-600 text-white hover:bg-go-700`}><Phone className="h-4 w-4" aria-hidden="true" />Call again</button></div>
        </Box>
      )}
      {now?.stage === 'unsaved' && (
        <Box icon={PhoneOff} tone="stop" title={`The call to ${name} is not saved yet`} text={now.error} onClose={() => { busy.current = false; setNow(null); }}>
          {wait}
          <div className="mt-3 flex gap-2"><button type="button" onClick={() => callOwnPhone(now, '', true)} className={`${main} bg-ink-700 text-white hover:bg-ink-800`}>Try again</button></div>
        </Box>
      )}
      {now?.stage === 'after' && <AfterCall wait={wait} key={now.call.id} call={now.call} lead={now.lead} phone={tenDigits(now.phone) || now.phone} token={token} name={name} onDone={done} />}

      {!now && next && (
        <Box icon={Phone} title={next.companyName || next.contactPerson || next.phone} text={`${next.contactPerson && next.companyName ? `${next.contactPerson}, ` : ''}${next.phone}. Client ${list.at + 1} of ${list.leads.length}.`} onClose={() => setList(null)}>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => openCall({ phone: next.phone, name: next.contactPerson || next.companyName, lead: next })} className={`${main} bg-go-600 text-white hover:bg-go-700`}><Phone className="h-4 w-4" aria-hidden="true" />Call</button>
            <button type="button" onClick={() => setList((l) => (l.at + 1 < l.leads.length ? { ...l, at: l.at + 1 } : null))} className={`${main} text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50`}><SkipForward className="h-4 w-4" aria-hidden="true" />Skip</button>
          </div>
        </Box>
      )}
    </>
  );
}
