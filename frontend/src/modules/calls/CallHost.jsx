import { useCallback, useEffect, useRef, useState } from 'react';
import { Phone, PhoneCall, PhoneOff, SkipForward, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import leadApi from '../../services/lead.api';
import CallOutcomeModal from '../leads/components/CallOutcomeModal';
import { CALL_DONE_EVENT, CALL_EVENT, DIALPAD_EVENT, openCall, tenDigits } from './openCall';
import { clock, showPhone, talkText } from './callFormat';
import Dialpad from './Dialpad';

const KEEP = 'gms_call'; // a reload during a call must not lose it. Ids only, no names or numbers.
const RESULTS = [['Connected', 'Picked up'], ['No Answer', 'Not picked up'], ['Busy', 'Busy'], ['Not Reachable', 'Not reachable'], ['Wrong Number', 'Wrong number']];
const main = 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold';
const keep = (v) => { try { if (v) sessionStorage.setItem(KEEP, JSON.stringify(v)); else sessionStorage.removeItem(KEEP); } catch { /* private window */ } };

function Box({ tone = 'ink', icon: Icon, title, text, onClose, children }) {
  return (
    <section aria-label="Call" className="fixed inset-x-3 bottom-3 z-[72] rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-paper-200 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${tone === 'go' ? 'bg-go-100 text-go-700' : tone === 'stop' ? 'bg-stop-50 text-stop-600' : 'bg-ink-50 text-ink-700'}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1" role="status">
          <p className="break-words text-base font-semibold text-ink-950">{title}</p>
          {text && <p className="mt-0.5 text-sm text-paper-600">{text}</p>}
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-paper-500 hover:bg-paper-100"><X className="h-5 w-5" /></button>}
      </div>
      {children}
    </section>
  );
}

function AfterCall({ call, token, name, onDone }) {
  const [result, setResult] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const own = call.seconds === null; // own phone: nobody measured it, so the person says what happened
  const save = async (e) => {
    e.preventDefault();
    if (own && !result) { setError('Pick what happened.'); return; }
    if (!own && !note.trim()) { onDone(); return; }
    setBusy(true); setError('');
    try { await api.post(`/telecrm/calls/${call.id}/note`, { note, ...(own && { result }) }, token); onDone(); } catch (err) { setError(err.message); setBusy(false); }
  };
  const title = own ? `Did ${name} pick up?` : call.connected ? `Talked ${talkText(call.seconds)} with ${name}` : `${name} did not pick up`;
  return (
    <Box icon={call.connected || own ? PhoneCall : PhoneOff} tone={call.connected ? 'go' : 'ink'} title={title} text={own || call.connected ? '' : call.status} onClose={onDone}>
      <form onSubmit={save} className="mt-3 space-y-3">
        {own && (
          <div role="radiogroup" aria-label="Result" className="flex flex-wrap gap-2">
            {RESULTS.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={result === v} onClick={() => { setResult(v); setError(''); }} className={`min-h-11 rounded-full border px-3.5 text-sm ${result === v ? 'border-ink-600 bg-ink-600 text-white' : 'border-paper-200 text-paper-800 hover:bg-paper-50'}`}>{label}</button>)}
          </div>
        )}
        <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" placeholder="Note about the call (optional)" className="w-full resize-none rounded-xl border border-paper-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-ink-500 sm:text-sm" />
        {error && <p role="alert" className="text-sm text-stop-700">{error}</p>}
        <button type="submit" disabled={busy} className={`${main} w-full bg-ink-700 text-white hover:bg-ink-800 disabled:opacity-60`}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Box>
  );
}

/** Mounted once in Layout. Every Call button in the CRM ends up here. */
export default function CallHost() {
  const { user } = useAuth();
  const token = user?.token;
  const [ready, setReady] = useState(null);
  const [pad, setPad] = useState(false);
  // stage: starting | live | after | failed
  const [now, setNow] = useState(null);
  const [list, setList] = useState(null); // { leads, at }
  const [secs, setSecs] = useState(0);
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

  const begin = useCallback(async ({ phone, name, lead }) => {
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
    // Own phone. The dialer opens, and the CRM keeps the fact that a call was made.
    window.location.href = `tel:${tenDigits(phone) ? `+91${tenDigits(phone)}` : phone}`;
    try {
      const { data } = await leadApi.initiateCall(phone, lead?._id, token);
      setNow({ stage: 'after', phone, name, lead, call: { id: data.callId, seconds: null, connected: false } });
    } catch (e) { fail(e.message); }
  }, [refresh, token]);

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
      setNow({ stage: 'live', phone: r.data.phone, name: r.data.name || r.data.company, lead: l?.data?.lead, call: r.data });
    }).catch(() => keep(null));
  }, [token]);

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
      {now?.stage === 'after' && !now.lead && <AfterCall key={now.call.id} call={now.call} token={token} name={name} onDone={done} />}
      {now?.stage === 'after' && now.lead && (
        <CallOutcomeModal isOpen lead={{ ...now.lead, callId: now.call.id }} measured={now.call.seconds === null ? null : now.call} onClose={done}
          onSave={(d) => leadApi.saveCallDisposition({ ...d, callId: now.call.id }, token).then(done)} />
      )}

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
