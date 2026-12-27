import { useEffect, useState } from 'react';
import { PhoneCall, PhoneOff } from 'lucide-react';
import api from '../../services/api';
import leadApi from '../../services/lead.api';
import CallOutcomeModal from '../leads/components/CallOutcomeModal';
import { WhenPicker } from '../leads/components/LeadSheet';
import { talkText } from './callFormat';
import { Box, main } from './CallBox';
import NewLeadForm from './NewLeadForm';

const SHORT = [['Connected', 'Picked up'], ['No Answer', 'Not picked up'], ['Busy', 'Busy'], ['Not Reachable', 'Not reachable'], ['Wrong Number', 'Wrong number']];
const PICKED = [['Interested', 'Interested'], ['Quotation', 'Wants a quote'], ['Meeting', 'Meeting / visit'], ['Call Back', 'Call back later'], ['Not Interested', 'Not interested']];
const MISSED = [['No Answer', 'No answer'], ['Busy', 'Busy'], ['Switched Off', 'Switched off'], ['Not Reachable', 'Not reachable']];
const WRONG = [['Wrong Number', 'Wrong number']];

function Result({ call, token, name, sales, followUp, wait, onDone }) {
  const [result, setResult] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState({ date: '', time: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const own = call.seconds === null; // own phone: nobody measured it, so the person says what happened
  const groups = !sales ? (own ? [['', SHORT]] : []) : own ? [['They picked up', PICKED], ['They didn’t', [...MISSED, ...WRONG]]] : call.connected ? [['', [...PICKED, ...WRONG]]] : [['', [...MISSED, ...WRONG]]];
  const askWhen = sales && followUp && result && !['Not Interested', 'Wrong Number'].includes(result);
  const save = async (e) => {
    e.preventDefault();
    if (groups.length && !result) { setError('Pick what happened.'); return; }
    if (!groups.length && !note.trim()) { onDone(); return; }
    setBusy(true); setError('');
    const body = !sales ? { note, ...(own && { result }) } : { note, outcome: result, ...(askWhen && when.date && { followupDate: when.date, followupTime: when.time }) };
    try { await api.post(`/telecrm/calls/${call.id}/note`, body, token); onDone(); } catch (err) { setError(err.message); setBusy(false); }
  };
  const title = own ? `How did the call with ${name} go?` : call.connected ? `Talked ${talkText(call.seconds)} with ${name}` : `${name} did not pick up`;
  return (
    <Box icon={call.connected || own ? PhoneCall : PhoneOff} tone={call.connected ? 'go' : 'ink'} title={title} text={own || call.connected ? '' : call.status} onClose={onDone}>
      {wait}
      <form onSubmit={save} className="mt-3 space-y-3">
        {groups.length > 0 && (
          <div role="radiogroup" aria-label="Result" className="space-y-2">
            {groups.map(([head, list]) => (
              <div key={head || 'all'}>
                {head && <p className="mb-1.5 text-xs font-medium text-paper-600">{head}</p>}
                <div className="flex flex-wrap gap-2">
                  {list.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={result === v} onClick={() => { setResult(v); setError(''); }} className={`min-h-11 rounded-full border px-3.5 text-sm ${result === v ? 'border-ink-600 bg-ink-600 text-white' : 'border-paper-200 text-paper-800 hover:bg-paper-50'}`}>{label}</button>)}
                </div>
              </div>
            ))}
          </div>
        )}
        {askWhen && <div><p className="mb-1.5 text-xs font-medium text-paper-600">Next follow-up (optional)</p><WhenPicker date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} /></div>}
        <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" placeholder="Note about the call (optional)" className="w-full resize-none rounded-xl border border-paper-200 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-ink-500 sm:text-sm" />
        {error && <p role="alert" className="text-sm text-stop-700">{error}</p>}
        {/* Stays in sight when the answers are longer than the screen */}
        <div className="sticky -bottom-4 -mx-4 !-mb-4 bg-white px-4 pb-4 pt-2"><button type="submit" disabled={busy} className={`${main} w-full bg-ink-700 text-white hover:bg-ink-800 disabled:opacity-60`}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Box>
  );
}

/** Asks the right thing after a call: a new number is saved as a lead first; a known one only needs its result. */
export default function AfterCall({ call, lead: given, phone, name, token, wait, onDone }) {
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [plan, setPlan] = useState(given ? { ask: 'lead', lead: given } : null);
  useEffect(() => {
    if (plan) return undefined;
    let on = true;
    api.get(`/telecrm/calls/${call.id}/after`, token).then((r) => { if (on) setPlan(r.data); }, (e) => { if (!on) return; if (e.status === 404) setPlan({ ask: 'short' }); else setFailed(true); });
    return () => { on = false; };
  }, [plan, call.id, token, tries]);

  // The network often drops while the phone's own call screen is open. Ask again when the person is back.
  const again = () => { setFailed(false); setTries((n) => n + 1); };
  useEffect(() => {
    if (!failed) return undefined;
    const back = () => { if (document.visibilityState === 'visible') again(); };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back); };
  }, [failed]);

  if (!plan && failed) {
    return (
      <Box icon={PhoneOff} tone="stop" title={name} text="No connection. The call result is not saved yet." onClose={onDone}>
        {wait}
        <button type="button" onClick={again} className={`${main} mt-3 w-full bg-ink-700 text-white hover:bg-ink-800`}>Try again</button>
      </Box>
    );
  }
  if (!plan) return <Box icon={PhoneCall} title={name} text="One moment…" />;
  // Added by someone else meanwhile: plan is asked for again, and it is a known number now.
  if (plan.ask === 'new') return <NewLeadForm call={call} phone={phone} token={token} onSaved={(lead) => setPlan(lead ? { ask: 'lead', lead } : null)} onSkip={() => setPlan({ ask: 'client' })} />;
  if (plan.ask === 'lead') {
    return (
      <CallOutcomeModal isOpen lead={{ ...plan.lead, callId: call.id }} measured={call.seconds === null ? null : call} onClose={onDone}
        onSave={(d) => leadApi.saveCallDisposition({ ...d, callId: call.id }, token).then(onDone)} />
    );
  }
  return <Result call={call} token={token} name={name} sales={plan.ask === 'client'} followUp={plan.followUp} wait={wait} onDone={onDone} />;
}
