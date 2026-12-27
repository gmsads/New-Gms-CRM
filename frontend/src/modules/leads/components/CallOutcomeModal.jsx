import { useState } from 'react';
import {
  PhoneCall, Flame, FileText, Handshake, PhoneForwarded, ThumbsDown,
  PhoneMissed, PhoneOff, Ban, SignalLow, UserX, Timer,
} from 'lucide-react';
import { talkText } from '../../calls/callFormat';
import { LeadSheet, Section, Chips, WhenPicker, SaveBar } from './LeadSheet';
import { NEEDS, LOST_REASONS, WHEN_NEEDED, fieldCls, isPast } from './leadSheetUtils';

/**
 * CallOutcomeModal: opens after a call. The executive picks what happened, and only the
 * fields that outcome needs appear: what the client wants, when to follow up, or why they said no.
 */

const PICKED_UP = [
  { id: 'Interested', label: 'Interested', icon: Flame, note: 'Wants to go ahead' },
  { id: 'Quotation', label: 'Wants a quote', icon: FileText, note: 'Send prices' },
  { id: 'Meeting', label: 'Meeting / visit', icon: Handshake, note: 'Meet in person' },
  { id: 'Call Back', label: 'Call back later', icon: PhoneForwarded, note: 'Busy right now' },
  { id: 'Not Interested', label: 'Not interested', icon: ThumbsDown, note: 'Said no' },
];
const NO_PICKUP = [
  { id: 'No Answer', label: 'No answer', icon: PhoneMissed },
  { id: 'Busy', label: 'Busy', icon: Ban },
  { id: 'Switched Off', label: 'Switched off', icon: PhoneOff },
  { id: 'Not Reachable', label: 'Not reachable', icon: SignalLow },
  { id: 'Wrong Number', label: 'Wrong number', icon: UserX },
];
const CONNECTED = new Set(PICKED_UP.map((o) => o.id));
const WANTS_WORK = new Set(['Interested', 'Quotation', 'Meeting']);
const NEEDS_FOLLOWUP = new Set(['Interested', 'Quotation', 'Meeting', 'Call Back']);

const FOLLOW_LABEL = {
  Interested: ['Next follow-up', 'When will you call them next?'],
  Quotation: ['Follow up on the quote', 'Send the quote, then check back on'],
  Meeting: ['Meeting on', 'When are you meeting them?'],
  'Call Back': ['Call back on', 'When did they ask you to call?'],
};
const NOTE_HINT = {
  Interested: 'What did they say? Size, design, anything important…',
  Quotation: 'What should the quote include?',
  Meeting: 'Where are you meeting, and what to bring?',
  'Call Back': 'Why later? Anything to remember?',
  'Not Interested': 'Anything else they said (optional detail)…',
};

function Tile({ o, tone, outcome, pick }) {
  const active = outcome === o.id;
  const ring = o.id === 'Not Interested' ? 'border-stop-500 bg-stop-50 text-stop-800 ring-1 ring-stop-500'
  : tone === 'go' ? 'border-go-500 bg-go-50 text-go-800 ring-1 ring-go-500' : 'border-paper-500 bg-paper-100 text-paper-900 ring-1 ring-paper-500';
  return (
    <button type="button" role="radio" aria-checked={active} onClick={() => pick(o.id)}
      className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40 ${active ? ring : 'border-paper-200 bg-white text-paper-800 hover:bg-paper-50'}`}>
      <o.icon className={`h-4 w-4 shrink-0 ${active ? '' : 'text-paper-400'}`} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-tight">{o.label}</span>
        {o.note && <span className="block text-xs text-paper-500 leading-tight">{o.note}</span>}
      </span>
    </button>
  );
}


/** measured: { connected, seconds, status } when the calling company timed the call; null for a call from the person's own phone. */
export default function CallOutcomeModal({ isOpen, lead, measured = null, onClose, onSave }) {
  if (!isOpen || !lead) return null;
  return <CallOutcomeForm key={lead._id + (lead.callId || '')} lead={lead} measured={measured} onClose={onClose} onSave={onSave} />;
}

function CallOutcomeForm({ lead, measured, onClose, onSave }) {
  const [outcome, setOutcome] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState({ date: '', time: '' });
  const [need, setNeed] = useState(lead.requirement?.type || '');
  const [req, setReq] = useState({ quantity: lead.requirement?.quantity || '', location: lead.requirement?.location || lead.city || '', budget: lead.requirement?.budget || '', timeline: lead.requirement?.timeline || '', hasDesign: Boolean(lead.requirement?.hasDesign) });
  const [level, setLevel] = useState(lead.interestLevel || 'Warm');
  const [lostReason, setLostReason] = useState('');
  const [makeProspect, setMakeProspect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const connected = CONNECTED.has(outcome);
  const wantsWork = WANTS_WORK.has(outcome);
  const needsFollow = NEEDS_FOLLOWUP.has(outcome);

  const missing = !outcome ? 'Pick what happened on the call.'
    : connected && !note.trim() ? 'Add a short note about the call.'
    : needsFollow && !when.date ? 'Set when to follow up.'
    : when.date && isPast(when.date, when.time) ? 'The follow-up time has already passed.'
    : outcome === 'Not Interested' && !lostReason ? 'Pick why they are not interested.'
    : '';

  const pick = (id) => {
    setOutcome(id); setError('');
    if (id === 'Not Interested' || !NEEDS_FOLLOWUP.has(id)) setWhen({ date: '', time: '' });
    if (id === 'Interested') setLevel((l) => l || 'Warm');
  };

  const submit = async () => {
    if (missing) { setError(missing); return; }
    setSaving(true); setError('');
    const label = [...PICKED_UP, ...NO_PICKUP].find((o) => o.id === outcome)?.label || outcome;
    try {
      await onSave({
        leadId: lead._id,
        callId: lead.callId,
        outcome,
        callStatus: connected ? 'Connected' : outcome === 'No Answer' ? 'No Answer' : outcome,
        businessDisposition: label,
        remarks: note.trim() || (connected ? '' : `${label}`),
        followupDate: when.date || '',
        followupTime: when.time || '',
        interestLevel: wantsWork ? level : undefined,
        interested: wantsWork,
        needMeeting: outcome === 'Meeting',
        needQuotation: outcome === 'Quotation',
        requirement: wantsWork ? { type: need, ...req } : undefined,
        lostReason: outcome === 'Not Interested' ? lostReason : undefined,
        convertToProspect: wantsWork && makeProspect,
      });
    } catch (e) {
      setError(e.message || 'Could not save. Try again.');
      setSaving(false);
    }
  };

  return (
    <LeadSheet
      title="How did the call go?"
      icon={PhoneCall}
      lead={lead}
      onClose={onClose}
      onSubmit={submit}
      size="max-w-2xl"
      meta={measured?.connected && (
        <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs text-ink-100 tabular-nums" title="Talk time">
          <Timer className="h-3.5 w-3.5" aria-hidden="true" /> {talkText(measured.seconds)}
        </span>
      )}
      footer={<SaveBar error={error} onCancel={onClose} saving={saving} disabled={!outcome} label="Save outcome" hint={outcome ? missing || 'Ready to save.' : 'Pick what happened first.'} />}
    >
      {(!measured || measured.connected) && <Section label="They picked up">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="They picked up">
          {PICKED_UP.map((o) => <Tile key={o.id} o={o} tone="go" outcome={outcome} pick={pick} />)}
        </div>
      </Section>}
      <Section label={measured?.connected ? 'Or' : "They didn't pick up"} hint={measured && !measured.connected && measured.status !== 'No Answer' ? measured.status : ''}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="They didn't pick up">
          {NO_PICKUP.filter((o) => !measured?.connected || o.id === 'Wrong Number').map((o) => <Tile key={o.id} o={o} tone="paper" outcome={outcome} pick={pick} />)}
        </div>
      </Section>

      {wantsWork && (
        <div className="rounded-2xl border border-paper-200 bg-paper-50/60 p-4 space-y-4">
          <Section label="What do they need?">
            <Chips label="What do they need" options={NEEDS} value={need} onChange={setNeed} />
          </Section>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs text-paper-600">Quantity / size</span>
              <input value={req.quantity} maxLength={60} onChange={(e) => setReq({ ...req, quantity: e.target.value })} placeholder="e.g. 4 boards, 10×6 ft" className={`${fieldCls} mt-1`} />
            </label>
            <label className="block">
              <span className="text-xs text-paper-600">Location</span>
              <input value={req.location} maxLength={120} onChange={(e) => setReq({ ...req, location: e.target.value })} placeholder="Where it goes up" className={`${fieldCls} mt-1`} />
            </label>
            <label className="block">
              <span className="text-xs text-paper-600">Budget (₹)</span>
              <input value={req.budget} maxLength={60} inputMode="numeric" onChange={(e) => setReq({ ...req, budget: e.target.value })} placeholder="Approx." className={`${fieldCls} mt-1`} />
            </label>
          </div>
          <Section label="When do they need it?">
            <Chips label="When do they need it" options={WHEN_NEEDED} value={req.timeline} onChange={(v) => setReq({ ...req, timeline: v })} />
          </Section>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
            <div>
              <span className="block text-xs text-paper-600 mb-1.5">How keen are they?</span>
              <div className="inline-flex rounded-xl border border-paper-200 bg-white p-0.5" role="radiogroup" aria-label="How keen are they">
                {[['Hot', 'Hot', 'bg-stop-600'], ['Warm', 'Warm', 'bg-gold-500'], ['Cold', 'Cold', 'bg-ink-500']].map(([v, l, bg]) => (
                  <button key={v} type="button" role="radio" aria-checked={level === v} onClick={() => setLevel(v)}
                    className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${level === v ? `${bg} text-white` : 'text-paper-600 hover:bg-paper-50'}`}>{l}</button>
                ))}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-paper-700 cursor-pointer select-none">
              <input type="checkbox" checked={req.hasDesign} onChange={(e) => setReq({ ...req, hasDesign: e.target.checked })} className="h-4 w-4 rounded border-paper-300 text-ink-600" />
              They already have a design
            </label>
          </div>
        </div>
      )}

      {outcome === 'Not Interested' && (
        <Section label="Why not?" required>
          <Chips label="Why not" options={LOST_REASONS} value={lostReason} onChange={setLostReason} tone="stop" />
        </Section>
      )}

      {needsFollow && (
        <Section label={FOLLOW_LABEL[outcome][0]} hint={FOLLOW_LABEL[outcome][1]} required>
          <WhenPicker date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
        </Section>
      )}

      {outcome && !connected && outcome !== 'Wrong Number' && (
        <Section label="Try again" hint="Optional">
          <WhenPicker kind="retry" date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
        </Section>
      )}

      {outcome && (
        <Section label="Note" required={connected} hint={connected ? '' : 'Optional'}>
          <textarea rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)}
            placeholder={NOTE_HINT[outcome] || 'Anything to remember for next time…'} className={`${fieldCls} resize-none`} />
        </Section>
      )}

      {wantsWork && (
        <label className="flex items-start gap-3 rounded-2xl border border-go-200 bg-go-50 px-4 py-3 cursor-pointer">
          <input type="checkbox" checked={makeProspect} onChange={(e) => setMakeProspect(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-go-300 text-go-600" />
          <span>
            <span className="block text-sm font-medium text-go-900">Move to Prospects now</span>
            <span className="block text-xs text-go-800">Their needs and budget go with them.</span>
          </span>
        </label>
      )}
    </LeadSheet>
  );
}
