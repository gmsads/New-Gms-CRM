// "Send to client": sends a quotation or invoice by Email, WhatsApp and/or SMS through the
// channels set up in Communication Center. The client gets a secure link to view and download it.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { X, Mail, MessageCircle, MessageSquareText, Send, Copy, Check, Loader2, CheckCircle2, AlertTriangle, History } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const CHANNELS = [
  { key: 'email', field: 'email', label: 'Email', icon: Mail, type: 'email', placeholder: 'client@company.com' },
  { key: 'whatsapp', field: 'phone', label: 'WhatsApp', icon: MessageCircle, type: 'tel', placeholder: '98765 43210' },
  { key: 'sms', field: 'phone', label: 'SMS', icon: MessageSquareText, type: 'tel', placeholder: '98765 43210' },
];
const NAMES = { EMAIL: 'Email', WHATSAPP: 'WhatsApp', SMS: 'SMS' };
const money = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function SendDocumentDialog({ type, id, onClose, onSent }) {
  const { user } = useAuth();
  const token = user?.token;
  const isAdmin = ['ADMIN', 'MD_CEO'].includes(user?.role);
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState({ email: false, whatsapp: false, sms: false });
  const [to, setTo] = useState({ email: '', whatsapp: '', sms: '' });
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    api.get(`/documents/${type}/${id}/send-info`, token)
      .then((res) => {
        if (!live) return;
        const d = res.data;
        setInfo(d);
        setTo({ email: d.email || '', whatsapp: d.phone || '', sms: d.phone || '' });
        // Tick every ready channel that already has an address.
        setPicked({ email: d.channels.email && !!d.email, whatsapp: d.channels.whatsapp && !!d.phone, sms: false });
      })
      .catch((err) => live && setLoadError(err.message));
    return () => { live = false; };
  }, [type, id, token]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !sending) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sending]);

  const kind = type === 'quotation' ? 'Quotation' : 'Invoice';
  const chosen = CHANNELS.filter((c) => picked[c.key] && to[c.key].trim());

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    setOutcome(null);
    const body = { note };
    for (const c of chosen) body[c.key] = to[c.key].trim();
    try {
      const res = await api.post(`/documents/${type}/${id}/send`, body, token);
      setOutcome({ ok: true, message: res.message, results: res.data?.results || [] });
      onSent?.();
    } catch (err) {
      setOutcome({ ok: false, message: err.message, results: err.data?.data?.results || [] });
    } finally {
      setSending(false);
      api.get(`/documents/${type}/${id}/send-info`, token).then((res) => setInfo(res.data)).catch(() => {});
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(info.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link:', info.link);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/40 backdrop-blur-sm"
      role="dialog" aria-modal="true" aria-labelledby="send-doc-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !sending) onClose?.(); }}>
      <div className="w-full sm:max-w-lg max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100 px-5 py-4 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 id="send-doc-title" className="text-lg font-bold text-slate-900">Send {kind.toLowerCase()} to client</h2>
            {info && (
              <p className="text-sm text-slate-500 truncate">
                {kind} {info.number} · {info.company || info.clientName} · ₹{money(info.amount)}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} disabled={sending} aria-label="Close" className="h-9 w-9 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center">
            <X className="h-5 w-5" />
          </button>
        </div>

        {loadError ? (
          <p role="alert" className="m-5 rounded-xl bg-red-50 border border-red-100 px-3 py-2.5 text-sm text-red-700">{loadError}</p>
        ) : !info ? (
          <p className="p-10 text-center text-slate-500"><Loader2 className="inline h-5 w-5 animate-spin mr-2" />Loading…</p>
        ) : info.blocked ? (
          <p role="alert" className="m-5 rounded-xl bg-amber-50 border border-amber-100 px-3 py-2.5 text-sm text-amber-800 flex gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> {info.blocked}
          </p>
        ) : (
          <form onSubmit={send} className="p-5 space-y-4">
            <fieldset className="space-y-2.5">
              <legend className="text-[13px] font-semibold text-slate-700 mb-2">Send by</legend>
              {CHANNELS.map((c) => {
                const ready = info.channels[c.key];
                const on = picked[c.key] && ready;
                return (
                  <div key={c.key} className={`rounded-2xl border p-3 transition-colors ${on ? 'border-slate-900 bg-slate-50' : 'border-slate-200'} ${ready ? '' : 'opacity-70'}`}>
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input type="checkbox" checked={on} disabled={!ready}
                        onChange={(e) => setPicked((p) => ({ ...p, [c.key]: e.target.checked }))}
                        className="h-4 w-4 accent-slate-900" />
                      <c.icon className="h-4 w-4 text-slate-600" />
                      <span className="text-sm font-semibold text-slate-800">{c.label}</span>
                      {!ready && (
                        <span className="ml-auto text-xs text-slate-500">
                          Not set up{isAdmin ? <> · <Link to={`/communications/${c.key}`} onClick={onClose} className="text-[#0891B2] hover:underline">Set up</Link></> : ' · ask an admin'}
                        </span>
                      )}
                    </label>
                    {on && (
                      <input type={c.type} required value={to[c.key]} aria-label={`${c.label} ${c.type === 'email' ? 'address' : 'number'}`}
                        onChange={(e) => setTo((t) => ({ ...t, [c.key]: e.target.value }))} placeholder={c.placeholder}
                        className="mt-2.5 w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20" />
                    )}
                  </div>
                );
              })}
            </fieldset>

            {(picked.email || picked.whatsapp) && (
              <div>
                <label htmlFor="send-note" className="block text-[13px] font-semibold text-slate-700 mb-1.5">Personal note (optional)</label>
                <textarea id="send-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. As discussed on call, prices include installation."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20" />
                <p className="mt-1 text-xs text-slate-500">Added to the email and WhatsApp message. SMS stays short.</p>
              </div>
            )}

            <div className="rounded-2xl bg-slate-50 border border-slate-100 px-3 py-2.5">
              <p className="text-xs text-slate-600">The client gets a secure link to view and download the {kind.toLowerCase()} as a PDF. It works for {info.linkDays} days.</p>
              <button type="button" onClick={copyLink} className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0891B2] hover:underline">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Link copied' : 'Copy link'}
              </button>
            </div>

            {outcome && (
              <div role={outcome.ok ? 'status' : 'alert'} className="space-y-1.5">
                <p className={`text-sm font-semibold ${outcome.ok ? 'text-emerald-700' : 'text-red-700'}`}>{outcome.message}</p>
                {outcome.results.map((r) => (
                  <p key={r.channel} className={`flex gap-2 text-sm ${r.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                    {r.ok ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}
                    <span><b>{NAMES[r.channel]}:</b> {r.message}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button type="button" onClick={onClose} disabled={sending} className="h-11 px-4 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100">
                {outcome?.ok ? 'Done' : 'Cancel'}
              </button>
              <button type="submit" disabled={sending || chosen.length === 0}
                className="flex-1 h-11 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-40 inline-flex items-center justify-center gap-2">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {chosen.length ? `Send by ${chosen.map((c) => c.label).join(' + ')}` : 'Choose how to send'}
              </button>
            </div>

            {info.history?.length > 0 && (
              <details className="border-t border-slate-100 pt-3">
                <summary className="text-xs font-semibold text-slate-600 cursor-pointer inline-flex items-center gap-1.5"><History className="h-3.5 w-3.5" /> Sent before ({info.history.length})</summary>
                <ul className="mt-2 space-y-1.5">
                  {info.history.map((h, i) => (
                    <li key={i} className="text-xs text-slate-600">
                      <span className={h.status === 'SENT' ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>{h.status === 'SENT' ? 'Sent' : 'Failed'}</span>
                      {' '}{NAMES[h.channel]} to {h.to} · {new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}{h.by ? ` · ${h.by}` : ''}
                      {h.error && <span className="block text-slate-500">{h.error}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
