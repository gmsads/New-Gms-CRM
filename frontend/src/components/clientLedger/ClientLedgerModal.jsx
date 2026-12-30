import { useEffect, useMemo, useRef, useState } from 'react';
import { dial } from '../../modules/calls/openCall';
import { useNavigate } from 'react-router-dom';
import {
  X, Phone, MessageCircle, ExternalLink, Mail, MapPin, Receipt, Tag, CalendarDays, UserRound, Copy, Check,
  PhoneCall, PhoneMissed, CalendarClock, Handshake, FileText, ShoppingBag, IndianRupee, StickyNote, Sparkles, UserPlus,
} from 'lucide-react';
import ClientRecord from '../common/ClientRecord';
import { PeopleLines } from '../common/OrderPeople';
import { LedgerQuick } from '../../modules/sales/ledger/OrderPanel';
import { stateText } from '../../utils/orderPeople';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

/**
 * ClientLedgerModal — one client's whole story with the company, opened by mobile number:
 * money (ordered, paid, awaiting check, due), contact details, orders, and every touch
 * (calls, remarks, follow-ups, meetings, quotes, orders, payments) newest first.
 */

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const dt = (d, time = false) => {
  if (!d) return '';
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  return x.toLocaleString('en-IN', time ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
};

const KIND = {
  call: { icon: PhoneCall, dot: 'bg-go-100 text-go-700', group: 'calls' },
  missed: { icon: PhoneMissed, dot: 'bg-paper-100 text-paper-500', group: 'calls' },
  remark: { icon: StickyNote, dot: 'bg-gold-50 text-gold-700', group: 'calls' },
  lead: { icon: UserPlus, dot: 'bg-paper-100 text-paper-600', group: 'calls' },
  followup: { icon: CalendarClock, dot: 'bg-ink-50 text-ink-700', group: 'followups' },
  meeting: { icon: Handshake, dot: 'bg-ink-50 text-ink-700', group: 'followups' },
  prospect: { icon: Sparkles, dot: 'bg-ink-50 text-ink-700', group: 'followups' },
  quote: { icon: FileText, dot: 'bg-gold-50 text-gold-700', group: 'money' },
  order: { icon: ShoppingBag, dot: 'bg-ink-100 text-ink-800', group: 'money' },
  payment: { icon: IndianRupee, dot: 'bg-go-100 text-go-700', group: 'money' },
};
const FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'calls', label: 'Calls & remarks' },
  { id: 'followups', label: 'Follow-ups & meetings' },
  { id: 'money', label: 'Quotes, orders & payments' },
];

const ORDER_TONE = (s = '') => (/cancel/i.test(s) ? 'bg-stop-50 text-stop-700' : /complete|deliver|closed/i.test(s) ? 'bg-go-50 text-go-700' : /pending|draft/i.test(s) ? 'bg-gold-50 text-gold-800' : 'bg-ink-50 text-ink-700');

function Figure({ label, value, tone = 'text-paper-900', note }) {
  return (
    <div className="min-w-0 px-4 py-3 sm:px-5">
      <div className="text-xs text-paper-500">{label}</div>
      <div className={`mt-0.5 text-lg sm:text-xl font-semibold tabular-nums tracking-tight truncate ${tone}`}>{value}</div>
      {note && <div className="text-xs text-paper-500 truncate">{note}</div>}
    </div>
  );
}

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

export default function ClientLedgerModal({ target, onClose }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState({ data: null, error: '' });
  const [filter, setFilter] = useState('all');
  const [copied, setCopied] = useState(false);
  const [look, setLook] = useState(null); // an order number was clicked, or the whole ledger PDF
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  const phone = String(target.phone || '').replace(/\D/g, '').slice(-10);

  useEffect(() => {
    let live = true;
    api.get(`/clients/mobile/${phone}/history`, user?.token)
      .then((r) => live && setState({ data: r.data, error: '' }))
      .catch((e) => live && setState({ data: null, error: e.message || 'Could not load this client.' }));
    return () => { live = false; };
  }, [phone, user?.token]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []);

  const d = state.data;
  const p = d?.profile || {};
  const m = d?.money || {};
  const history = useMemo(() => d?.history || [], [d]);
  const shown = useMemo(() => (filter === 'all' ? history : history.filter((h) => KIND[h.kind]?.group === filter)), [history, filter]);
  const upcoming = history.filter((h) => h.upcoming).sort((a, b) => new Date(a.at) - new Date(b.at));

  const name = p.name || target.name || p.company || target.company || phone;
  const company = p.company || target.company;
  const owner = [p.owner, p.ownerInfo?.name === p.owner && stateText(p.ownerInfo).toLowerCase()].filter(Boolean).join(', ');
  const initial = (String(name).trim()[0] || 'C').toUpperCase();
  const full = phone.length === 10 ? `91${phone}` : phone;

  const copy = async () => {
    try { await navigator.clipboard.writeText(phone); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="client-ledger-title">
      <div className="absolute inset-0 modal-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full sm:max-w-5xl max-h-[94vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-200">

        {/* Header */}
        <header className="bg-ink-950 text-white px-5 sm:px-7 pt-5 pb-5 shrink-0">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden" aria-hidden="true" />
          <div className="flex items-start gap-4">
            <span className="h-14 w-14 shrink-0 rounded-2xl bg-white text-ink-950 grid place-items-center text-2xl font-semibold" aria-hidden="true">{initial}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-white/10 px-2 py-0.5 ring-1 ring-inset ring-white/20">Client ledger</span>
                {d && <span className={`rounded-full px-2 py-0.5 ring-1 ring-inset ${p.isClient ? 'bg-go-500/20 text-go-100 ring-go-400/40' : 'bg-white/5 text-ink-100 ring-white/15'}`}>{p.isClient ? 'Customer' : p.stage ? (['Lead', 'Prospect'].includes(p.stage) ? 'Prospect' : `Prospect · ${p.stage}`) : p.leadStatus ? `Lead · ${p.leadStatus}` : 'Contact'}</span>}
                {p.interestLevel && <span className="rounded-full bg-white/5 px-2 py-0.5 text-ink-100 ring-1 ring-inset ring-white/15">{p.interestLevel}</span>}
              </div>
              <h2 id="client-ledger-title" className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight truncate">{name}</h2>
              <p className="text-sm text-ink-200 truncate">{[company !== name && company, p.city, p.owner && `Handled by ${owner}`].filter(Boolean).join(' · ') || ' '}</p>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 rounded-full grid place-items-center text-ink-200 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-5 grid grid-cols-2 sm:flex gap-2">
            <a href={`tel:+91${phone}`} onClick={dial} className="inline-flex items-center justify-center gap-2 rounded-xl bg-go-500 px-4 sm:px-5 py-2.5 text-sm font-semibold text-white hover:bg-go-600">
              <Phone className="h-4 w-4" aria-hidden="true" /> Call
            </a>
            <a href={`https://wa.me/${full}`} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20">
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
            </a>
            {d?.record?.orders > 0 && <button type="button" onClick={() => setLook({ orderId: '' })} className="sm:ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 hover:bg-ink-50"><FileText className="h-4 w-4" aria-hidden="true" /> Ledger PDF</button>}
            <button type="button" onClick={() => { onClose(); navigate(`/clients/mobile/${phone}`); }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/20">
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" /> <span className="hidden sm:inline whitespace-nowrap">Open full page</span><span className="sm:hidden whitespace-nowrap">Full page</span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          {state.error ? (
            <div className="px-6 py-16 text-center">
              <p className="text-base font-semibold text-paper-900">{state.error}</p>
              <p className="mt-1 text-sm text-paper-500">Check the number, or ask your manager if this client belongs to another team.</p>
            </div>
          ) : !d ? (
            <div className="p-6 space-y-3" aria-busy="true">
              <div className="h-20 rounded-2xl bg-paper-100 motion-safe:animate-pulse" />
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 rounded-xl bg-paper-100 motion-safe:animate-pulse" />)}
            </div>
          ) : (
            <>
              {/* Money */}
              <section aria-label="Money" className="flex overflow-x-auto sm:grid sm:grid-cols-5 divide-x divide-paper-100 border-b border-paper-100 bg-paper-50/60 [&>*]:min-w-[9.5rem] sm:[&>*]:min-w-0">
                <Figure label="Total ordered" value={inr(m.ordered)} note={`${m.orders} order${m.orders === 1 ? '' : 's'}`} />
                <Figure label="Paid" value={inr(m.paid)} tone="text-go-700" note="Checked by accounts" />
                <Figure label="Awaiting check" value={inr(m.awaiting)} tone={m.awaiting ? 'text-gold-700' : 'text-paper-400'} note="Uploaded, not yet verified" />
                <Figure label="Still due" value={inr(m.due)} tone={m.due ? 'text-stop-700' : 'text-paper-400'} note={m.settled ? <span className="font-semibold text-settle-700">{inr(m.settled)} settled</span> : undefined} />
                <Figure label="Quoted" value={inr(m.quoted)} tone="text-paper-700" note={`${m.quotations} quotation${m.quotations === 1 ? '' : 's'}`} />
              </section>

              <div className="grid md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
                {/* History (first on phones) */}
                <section className="order-first md:order-last px-5 sm:px-7 py-5 space-y-4" aria-label="History">
                  {upcoming.length > 0 && (
                    <div className="rounded-2xl border border-ink-100 bg-ink-50/60 px-4 py-3">
                      <h3 className="text-sm font-semibold text-ink-900">Coming up</h3>
                      <ul className="mt-1.5 space-y-1">
                        {upcoming.slice(0, 3).map((u, i) => (
                          <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                            <span className="text-paper-900">{u.title.replace(/ · .*/, '')}{u.by ? <span className="text-paper-500"> · {u.by}</span> : null}</span>
                            <time className="text-ink-700 tabular-nums">{dt(u.at, true)}</time>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-paper-900">History</h3>
                    <span className="text-xs text-paper-500">{shown.length} of {history.length}</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Filter history">
                    {FILTERS.map((f) => (
                      <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
                        className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${filter === f.id ? 'border-ink-600 bg-ink-600 text-white' : 'border-paper-200 bg-white text-paper-700 hover:bg-paper-50'}`}>
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {shown.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-paper-200 px-4 py-8 text-center text-sm text-paper-500">Nothing here yet.</p>
                  ) : (
                    <ol className="relative space-y-4 before:absolute before:left-4 before:top-2 before:bottom-2 before:w-px before:bg-paper-200">
                      {shown.map((h, i) => {
                        const k = KIND[h.kind] || KIND.followup;
                        const Icon = k.icon;
                        return (
                          <li key={i} className="relative flex gap-3">
                            <span className={`relative z-10 h-8 w-8 shrink-0 rounded-full grid place-items-center ring-4 ring-white ${k.dot}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                            <div className="min-w-0 flex-1 pt-0.5">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                <span className="text-sm font-medium text-paper-900">
                                  {h.title}
                                  {h.amount ? <span className={`ml-2 tabular-nums ${h.kind === 'payment' ? (h.status === 'Verified' ? 'text-go-700' : h.status === 'Rejected' ? 'text-stop-700 line-through' : 'text-gold-700') : 'text-paper-700'}`}>{inr(h.amount)}</span> : null}
                                </span>
                                <time className="text-xs text-paper-500 tabular-nums">{dt(h.at, true)}</time>
                              </div>
                              {(h.detail || h.by) && <div className="text-xs text-paper-500">{[h.detail, h.by].filter(Boolean).join(' · ')}</div>}
                              {h.note && <p className="mt-1 text-sm text-paper-700">{h.note}</p>}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>

                {/* Who + orders */}
                <aside className="px-5 sm:px-7 py-5 md:border-r border-t md:border-t-0 border-paper-100 space-y-6 bg-white" aria-label="Client details">
                  {d.record?.orders > 0 && <ClientRecord record={d.record} />}
                  <div>
                    <h3 className="text-sm font-semibold text-paper-900">Contact</h3>
                    <div className="mt-1 divide-y divide-paper-100">
                      <Detail icon={Phone} label="Mobile">
                        <span className="inline-flex items-center gap-2">
                          <span className="tabular-nums">{phone}</span>
                          <button type="button" onClick={copy} aria-label="Copy mobile number" className="text-paper-400 hover:text-paper-700">
                            {copied ? <Check className="h-3.5 w-3.5 text-go-600" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        </span>
                        {p.alternatePhone && <div className="text-xs text-paper-500 tabular-nums">Alternate {p.alternatePhone}</div>}
                      </Detail>
                      {p.email && <Detail icon={Mail} label="Email"><a href={`mailto:${p.email}`} className="text-ink-700 hover:underline">{p.email}</a></Detail>}
                      {p.city && <Detail icon={MapPin} label="City">{p.city}</Detail>}
                      {p.gst && <Detail icon={Receipt} label="GST">{p.gst}</Detail>}
                      {p.source && <Detail icon={Tag} label="Came from">{p.source}</Detail>}
                      {p.firstSeen && <Detail icon={CalendarDays} label="First contact">{dt(p.firstSeen)}</Detail>}
                      {p.owner && <Detail icon={UserRound} label="Handled by">{owner}</Detail>}
                      {p.requirement && (
                        <Detail icon={Sparkles} label="Needs">
                          {[p.requirement.service || p.requirement.type, p.requirement.quantity, p.requirement.budget && `budget ${/^\d+$/.test(String(p.requirement.budget)) ? inr(p.requirement.budget) : p.requirement.budget}`, p.requirement.timeline].filter(Boolean).join(' · ') || '—'}
                        </Detail>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-paper-900">Orders</h3>
                    {d.orders.length === 0 ? (
                      <p className="mt-2 text-sm text-paper-500">No orders yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-2">
                        {d.orders.map((o) => (
                          <li key={o._id} className="rounded-xl border border-paper-200 px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <button type="button" onClick={() => setLook({ orderId: String(o._id) })} className="-my-1.5 min-w-0 truncate py-1.5 text-left text-sm font-semibold text-ink-700 underline decoration-ink-200 underline-offset-4 hover:decoration-ink-600">{o.orderNumber || 'Order'}</button>
                              <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs ${ORDER_TONE(o.status)}`}>{String(o.status || '').replace(/_/g, ' ')}</span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-paper-500">
                              <span>{dt(o.date)}</span>
                              <span className="tabular-nums">
                                <span className="text-paper-900">{inr(o.total)}</span>
                                {o.held || /cancel|draft/i.test(o.status) ? <span> · not counted</span> : o.due > 0 ? <span className="text-stop-700"> · {inr(o.due)} due</span> : o.settled > 0 ? <span className="text-settle-700"> · {inr(o.settled)} settled</span> : o.total > 0 ? <span className="text-go-700"> · paid</span> : null}
                              </span>
                            </div>
                            <PeopleLines order={o} className="mt-1 text-xs text-paper-600" />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </div>
      {look && <LedgerQuick phone={phone} orderId={look.orderId} onClose={() => setLook(null)} />}
    </div>
  );
}
