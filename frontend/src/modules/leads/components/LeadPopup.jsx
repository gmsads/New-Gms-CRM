import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Phone, MessageCircle, MessageSquare, CalendarClock, ArrowUpRight, Mail, MapPin, Tag,
  Megaphone, UserRound, CalendarDays, Copy, Check, PhoneCall, PhoneMissed, Clock, Bot, Play, StickyNote, Navigation,
} from 'lucide-react';
import leadApi from '../../../services/lead.api';
import useConnected from '../useConnected';
import Recording from '../../calls/Recording';
import { openCall } from '../../calls/openCall';
import { aboutText } from '../../calls/callFormat';

/**
 * LeadPopup — the card that opens when a lead is clicked on My Leads Desk or in Lead Pool Master.
 * Only the actions that are passed in are shown.
 * Shows who the lead is, where it stands, and everything that has happened with it
 * (calls, follow-ups, timeline), with the next actions one tap away.
 * Centred card on desktop, bottom sheet on phones.
 */

const PRIORITY = {
  Urgent: 'bg-stop-500/15 text-stop-100 ring-stop-400/40',
  High: 'bg-gold-500/15 text-gold-100 ring-gold-400/40',
  Medium: 'bg-white/10 text-ink-100 ring-white/20',
  Low: 'bg-white/5 text-paper-300 ring-white/10',
};

const dt = (d, withTime = false) => {
  if (!d) return null;
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return null;
  return x.toLocaleString('en-IN', withTime
    ? { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
};
const secs = (s) => {
  const n = Number(s) || 0;
  if (!n) return null;
  const m = Math.floor(n / 60);
  return m ? `${m}m ${n % 60}s` : `${n}s`;
};
const ago = (d) => {
  if (!d) return null;
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return '1 day';
  return `${days} days`;
};

function Detail({ icon: Icon, label, children }) {
  return (
    <div className="flex gap-3 py-2.5">
      <Icon className="h-4 w-4 mt-0.5 shrink-0 text-paper-400" aria-hidden="true" />
      <div className="min-w-0">
        <div className="text-xs text-paper-500">{label}</div>
        <div className="text-sm text-paper-900 break-words">{children}</div>
      </div>
    </div>
  );
}

function Fact({ label, value, tone = 'text-paper-900' }) {
  return (
    <div className="rounded-xl bg-paper-50 px-3 py-2.5 min-w-0">
      <div className="text-xs text-paper-500">{label}</div>
      <div className={`mt-0.5 text-sm font-semibold truncate ${tone}`}>{value}</div>
    </div>
  );
}

const ICON = { call: PhoneCall, missed: PhoneMissed, followup: CalendarClock, event: Clock };
const DOT = { call: 'bg-go-100 text-go-700', missed: 'bg-stop-50 text-stop-600', followup: 'bg-ink-50 text-ink-700', event: 'bg-paper-100 text-paper-600' };

export default function LeadPopup({
  isOpen, lead, token, userRole, onClose, onCall, onWhatsApp, onRemark, onFollowup, onConvert, onSaveFieldNotes,
}) {
  const [state, setState] = useState({ id: null, data: null, error: '' });
  const [copied, setCopied] = useState(false);
  const [visit, setVisit] = useState({ status: 'Completed', notes: '' });
  const [ai, setAi] = useState({ id: null, asking: false, busy: false, bad: false, text: '' });
  const { aiCalls } = useConnected(isOpen ? token : null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  const leadId = lead?._id;
  useEffect(() => {
    if (!isOpen || !leadId) return undefined;
    let live = true;
    leadApi.getActivity(leadId, token)
      .then((r) => live && setState({ id: leadId, data: r.data, error: '', at: Date.now() }))
      .catch((e) => live && setState({ id: leadId, data: null, error: e.message || 'Could not load activity.' }));
    return () => { live = false; };
  }, [isOpen, leadId, token]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [isOpen]);

  const loaded = state.id === leadId ? state : { data: null, error: '', at: 0 };
  const full = loaded.data?.lead || lead || {};
  const calls = useMemo(() => loaded.data?.calls || [], [loaded.data]);
  const followups = useMemo(() => loaded.data?.followups || [], [loaded.data]);

  const activity = useMemo(() => {
    const rows = [
      ...calls.map((c) => {
        const connected = c.callStatus === 'Connected';
        const timed = connected && ['provider', 'phone'].includes(c.timeSource);
        return {
          kind: connected ? 'call' : 'missed',
          when: c.callStartTime || c.startTime || c.createdAt,
          title: c.direction === 'Inbound' ? (connected ? 'Client called us' : 'Missed call from the client') : c.businessDisposition || c.callStatus || 'Call',
          detail: [timed ? `Talked ${secs(c.durationSeconds)}` : connected && c.timeSource === 'none' && c.aboutSeconds && `Talked ${aboutText(c.aboutSeconds)}`, c.callerName].filter(Boolean).join(' · '),
          note: c.remarks,
          recording: c.hasRecording ? { id: c._id, phone: full.phone, at: c.startTime, recording: 'saved' } : null,
        };
      }),
      ...followups.map((f) => ({
        kind: 'followup',
        when: f.scheduledAt || f.followupDate || f.createdAt,
        title: `${f.type && f.type !== 'Call' ? f.type : 'Follow-up'} ${f.status ? f.status.toLowerCase() : 'scheduled'}`,
        detail: [dt(f.scheduledAt || f.followupDate, true), f.userName].filter(Boolean).join(' · '),
        note: f.remarks,
      })),
      ...(full.timeline || []).map((t) => ({
        kind: 'event', when: t.timestamp, title: t.title || 'Update', detail: t.performedByName ? `By ${t.performedByName}` : '', note: t.description, link: t.link && new Date(t.linkUntil) > new Date(loaded.at || 0) ? t.link : '',
      })),
    ];
    return rows.filter((r) => r.when).sort((a, b) => new Date(b.when) - new Date(a.when));
  }, [calls, followups, full.timeline, full.phone, loaded.at]);

  if (!isOpen || !lead) return null;

  const name = full.contactPerson || full.companyName || full.phone || 'Lead';
  const initial = (name.trim()[0] || 'L').toUpperCase();
  const nextFollow = followups
    .filter((f) => !/complete|done|cancel/i.test(f.status || '') && new Date(f.scheduledAt || f.followupDate) >= new Date((loaded.at || 0) - 86400000))
    .sort((a, b) => new Date(a.scheduledAt || a.followupDate) - new Date(b.scheduledAt || b.followupDate))[0];
  const lastCall = calls[0];
  const isField = userRole === 'FIELD_EXEC';
  const address = [full.address, full.city, full.district, full.state].filter(Boolean).join(', ');

  const copyPhone = async () => {
    try { await navigator.clipboard.writeText(full.phone || ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };

  const aiNow = ai.id === leadId ? ai : { asking: false, busy: false, bad: false, text: '' };
  const callWithAi = async () => {
    setAi({ id: leadId, asking: true, busy: true, bad: false, text: '' });
    try {
      const r = await leadApi.aiCall(leadId, token);
      setAi({ id: leadId, asking: false, busy: false, bad: false, text: r.message || 'The AI is calling now.' });
      leadApi.getActivity(leadId, token).then((x) => setState((s) => (s.id === leadId ? { id: leadId, data: x.data, error: '', at: Date.now() } : s)), () => {});
    } catch (e) { setAi({ id: leadId, asking: false, busy: false, bad: true, text: e.message }); }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="lead-popup-title">
      <div className="absolute inset-0 modal-backdrop motion-safe:animate-in motion-safe:fade-in" onClick={onClose} aria-hidden="true" />

      <div className="relative w-full sm:max-w-4xl max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-200">
        {/* Header */}
        <header className="bg-ink-950 text-white px-5 sm:px-7 pt-5 pb-5">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden" aria-hidden="true" />
          <div className="flex items-start gap-4">
            <span className="h-14 w-14 shrink-0 rounded-2xl bg-white text-ink-950 grid place-items-center text-2xl font-semibold" aria-hidden="true">{initial}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {full.leadNumber && <span className="font-mono text-ink-200">{full.leadNumber}</span>}
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-white ring-1 ring-inset ring-white/20">{full.currentStatus || 'New'}</span>
                <span className={`rounded-full px-2 py-0.5 ring-1 ring-inset ${PRIORITY[full.priority] || PRIORITY.Medium}`}>{full.priority || 'Medium'} priority</span>
              </div>
              <h2 id="lead-popup-title" className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight truncate">{name}</h2>
              <p className="text-sm text-ink-200 truncate">{[full.contactPerson && full.companyName, full.city].filter(Boolean).join(' · ') || ' '}</p>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 rounded-full grid place-items-center text-ink-200 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Actions */}
          <div className="mt-5 grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
            {onCall && <button type="button" onClick={() => onCall(full)} className="col-span-2 sm:col-auto inline-flex items-center justify-center gap-2 rounded-xl bg-go-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-go-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
              <Phone className="h-4 w-4" /> Call<span className="hidden sm:inline tabular-nums">{full.phone}</span>
            </button>}
            {onWhatsApp && <button type="button" onClick={() => onWhatsApp(full)} className="col-span-2 sm:col-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20">
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </button>}
            {onFollowup && <button type="button" onClick={() => onFollowup(full)} className="col-span-2 sm:col-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20">
              <CalendarClock className="h-4 w-4" /> Follow-up
            </button>}
            {onRemark && <button type="button" onClick={() => onRemark(full)} className="col-span-2 sm:col-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20">
              <MessageSquare className="h-4 w-4" /> Remark
            </button>}
            {aiCalls && full.phone && (
              <button type="button" disabled={aiNow.busy || aiNow.asking} onClick={() => setAi({ id: leadId, asking: true, busy: false, bad: false, text: '' })} className="col-span-4 sm:col-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20 disabled:opacity-60">
                <Bot className="h-4 w-4" /> AI call
              </button>
            )}
            {onConvert && full.currentStatus !== 'Converted' && (
              <button type="button" onClick={() => onConvert(full._id)} className="col-span-4 sm:col-auto sm:ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 hover:bg-ink-50">
                Make prospect <ArrowUpRight className="h-4 w-4" />
              </button>
            )}
          </div>
          {aiNow.asking && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-white/10 p-3 text-sm">
              <span className="basis-full">The AI will ring {full.phone} now.</span>
              <button type="button" autoFocus disabled={aiNow.busy} onClick={callWithAi} className="min-h-11 rounded-xl bg-white px-4 font-semibold text-ink-900 hover:bg-ink-50 disabled:opacity-60">{aiNow.busy ? 'Calling…' : 'Call now'}</button>
              <button type="button" disabled={aiNow.busy} onClick={() => setAi({ id: null })} className="min-h-11 rounded-xl px-4 font-medium text-white hover:bg-white/10">Cancel</button>
            </div>
          )}
          {aiNow.text && <p role={aiNow.bad ? 'alert' : 'status'} className={`mt-3 rounded-xl p-3 text-sm ${aiNow.bad ? 'bg-stop-50 text-stop-700' : 'bg-go-50 text-go-800'}`}>{aiNow.text}</p>}
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {/* Who */}
            <section className="px-5 sm:px-7 py-5 md:border-r border-paper-100" aria-label="Contact details">
              <h3 className="text-sm font-semibold text-paper-900">Contact</h3>
              <div className="mt-1 divide-y divide-paper-100">
                <Detail icon={Phone} label="Mobile">
                  <span className="inline-flex items-center gap-2">
                    <a href={`tel:${full.phone}`} onClick={(e) => { e.preventDefault(); if (onCall) onCall(full); else openCall({ phone: full.phone, name }); }} className="font-medium text-ink-700 hover:underline tabular-nums">{full.phone || '—'}</a>
                    {full.phone && (
                      <button type="button" onClick={copyPhone} aria-label="Copy mobile number" className="text-paper-400 hover:text-paper-700">
                        {copied ? <Check className="h-3.5 w-3.5 text-go-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </span>
                  {full.alternatePhone && <div className="text-xs text-paper-500 tabular-nums">Alternate {full.alternatePhone}</div>}
                </Detail>
                {full.email && <Detail icon={Mail} label="Email"><a href={`mailto:${full.email}`} className="text-ink-700 hover:underline">{full.email}</a></Detail>}
                <Detail icon={UserRound} label="Business">{[full.companyName, full.businessCategory].filter(Boolean).join(' · ') || '—'}</Detail>
                <Detail icon={MapPin} label="Location">{address || '—'}</Detail>
                <Detail icon={Tag} label="Source">{full.source || 'Manual'}</Detail>
                {(full.campaign?.name || full.campaignName) && <Detail icon={Megaphone} label="Campaign">{full.campaign?.name || full.campaignName}</Detail>}
                <Detail icon={CalendarDays} label="Assigned">
                  {[full.assignedEmployee?.name, dt(full.assignedDate || full.createdAt)].filter(Boolean).join(' · ') || '—'}
                </Detail>
              </div>
            </section>

            {/* Where it stands + history */}
            <section className="order-first md:order-none px-5 sm:px-7 py-5 space-y-5 bg-paper-50/40" aria-label="Activity">
              <div className="grid grid-cols-2 gap-2">
                <Fact label="Calls" value={loaded.data ? calls.length : '…'} />
                <Fact label="Last call" value={lastCall ? (lastCall.businessDisposition || lastCall.callStatus || 'Called') : 'Not called'} tone={lastCall ? 'text-paper-900' : 'text-gold-700'} />
                <Fact label="Next follow-up" value={nextFollow ? dt(nextFollow.scheduledAt || nextFollow.followupDate, true) : 'None set'} tone={nextFollow ? 'text-ink-700' : 'text-paper-500'} />
                <Fact label="Lead age" value={ago(full.assignedDate || full.createdAt) || '—'} />
              </div>

              {full.lastRemark && (
                <figure className="rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3">
                  <figcaption className="flex items-center gap-1.5 text-xs font-medium text-gold-800"><StickyNote className="h-3.5 w-3.5" /> Latest remark</figcaption>
                  <blockquote className="mt-1 text-sm text-paper-900">{full.lastRemark}</blockquote>
                </figure>
              )}

              {isField && (
                <div className="rounded-2xl border border-ink-100 bg-white p-4 space-y-3">
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold text-paper-900"><Navigation className="h-4 w-4 text-ink-600" /> Field visit</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-2">
                    <select value={visit.status} onChange={(e) => setVisit((v) => ({ ...v, status: e.target.value }))} aria-label="Visit result"
                      className="rounded-xl border border-paper-200 bg-white px-3 py-2 text-sm">
                      {['Completed', 'Rescheduled', 'Customer Unavailable', 'Premises Closed'].map((o) => <option key={o}>{o}</option>)}
                    </select>
                    <input value={visit.notes} onChange={(e) => setVisit((v) => ({ ...v, notes: e.target.value }))} placeholder="What was discussed"
                      className="rounded-xl border border-paper-200 bg-white px-3 py-2 text-sm" aria-label="Visit notes" />
                  </div>
                  <button type="button" onClick={() => { onSaveFieldNotes?.(visit.status, visit.notes); setVisit({ status: 'Completed', notes: '' }); }}
                    className="w-full rounded-xl bg-ink-600 px-4 py-2 text-sm font-semibold text-white hover:bg-ink-700">Save visit</button>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-paper-900">History</h3>
                {loaded.error && <p className="mt-2 text-sm text-stop-700">{loaded.error}</p>}
                {!loaded.data && !loaded.error ? (
                  <div className="mt-3 space-y-3" aria-busy="true">
                    {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-paper-100 motion-safe:animate-pulse" />)}
                  </div>
                ) : activity.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-paper-200 px-4 py-6 text-center text-sm text-paper-500">
                    Nothing yet. Make the first call to start this lead's history.
                  </p>
                ) : (
                  <ol className="mt-3 relative space-y-4 before:absolute before:left-4 before:top-2 before:bottom-2 before:w-px before:bg-paper-200">
                    {activity.map((a, i) => {
                      const Icon = ICON[a.kind];
                      return (
                        <li key={i} className="relative flex gap-3">
                          <span className={`relative z-10 h-8 w-8 shrink-0 rounded-full grid place-items-center ring-4 ring-white ${DOT[a.kind]}`}><Icon className="h-4 w-4" /></span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                              <span className="text-sm font-medium text-paper-900">{a.title}</span>
                              <time className="text-xs text-paper-500 tabular-nums">{dt(a.when, true)}</time>
                            </div>
                            {a.detail && <div className="text-xs text-paper-500">{a.detail}</div>}
                            {a.note && <p className="mt-1 whitespace-pre-line text-sm text-paper-700">{a.note}</p>}
                            {a.recording && <div className="mt-1.5"><Recording call={a.recording} /></div>}
                            {a.link && <a href={a.link} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-700 hover:underline"><Play className="h-4 w-4" /> Listen (link works for a day)</a>}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
