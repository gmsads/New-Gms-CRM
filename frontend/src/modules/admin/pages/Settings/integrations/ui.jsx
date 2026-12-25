// Shared pieces of Settings > Integrations: buttons, fields, the dialog, and the two activity lists.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, RefreshCw, X } from 'lucide-react';
import api from '../../../../../services/api';
import { BRANDS, COLOURS } from './brands';
import { btn, focus, quiet, input, statusOf, when } from './look';

export const Spin = () => <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />;

export function Tile({ item, size = 'h-11 w-11 text-base' }) {
  const b = BRANDS[item.provider] || BRANDS[item.preset];
  const Icon = b?.icon;
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-xl font-semibold text-white ${size}`} style={{ background: item.colour ? COLOURS[item.colour] : b?.colour || COLOURS.blue }}>
      {Icon ? <Icon className="h-5 w-5" /> : (item.title || '?').trim()[0]?.toUpperCase()}
    </span>
  );
}

export function Badge({ item }) {
  const s = statusOf(item);
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.tone}`}><s.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{s.label}</span>;
}

export function CopyBox({ label, value }) {
  const [done, setDone] = useState('');
  const box = useRef(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone('Copied'); }
    catch { box.current?.select(); setDone('Press Ctrl+C'); }
    setTimeout(() => setDone(''), 2000);
  };
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">{label}
        <input ref={box} readOnly value={value} onFocus={(e) => e.target.select()} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono text-xs font-normal text-slate-700" />
      </label>
      <button type="button" onClick={copy} className={`${quiet} w-full sm:w-auto`} aria-label={`Copy ${label.toLowerCase()}`}>
        {done === 'Copied' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}<span aria-live="polite">{done || 'Copy'}</span>
      </button>
    </div>
  );
}

export function Field({ label, hint, secret, saved, ...rest }) {
  return (
    <label className="block min-w-0 text-sm font-medium text-slate-700">{label}
      <input type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'} spellCheck={false} placeholder={saved ? 'Saved. Leave empty to keep it' : ''} {...rest} className={`mt-1 ${input}`} />
      {hint && <span className="mt-1 block text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}

export function Switch({ label, hint, on, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`flex min-h-11 w-full items-center gap-4 rounded-xl py-1.5 text-left ${focus}`}>
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-900">{label}</span>{hint && <span className="block text-xs text-slate-600">{hint}</span>}</span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} /></span>
    </button>
  );
}

export const Section = ({ title, hint, children }) => (
  <section className="space-y-3 border-t border-slate-200 pt-5 first:border-0 first:pt-0">
    <div><h3 className="text-sm font-semibold text-slate-900">{title}</h3>{hint && <p className="mt-0.5 text-sm text-slate-600">{hint}</p>}</div>
    {children}
  </section>
);
export const Steps = ({ list }) => <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">{list.map((s) => <li key={s}>{s}</li>)}</ol>;
export const Tip = ({ children }) => <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{children}</p>;
export const Note = ({ note }) => (note ? <p role={note.bad ? 'alert' : 'status'} className={`break-words rounded-xl p-3 text-sm ${note.bad ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{note.text}</p> : null);

/** The window every integration opens in. dirty: ask before throwing away what was typed. */
export function Dialog({ title, tile, badge, wide, dirty, footer, onClose, children }) {
  const box = useRef(null);
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => { if (dirty && !leaving) setLeaving(true); else onClose(); }, [dirty, leaving, onClose]);

  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; before?.focus?.(); };
  }, []);
  // On the whole page: a pressed button can disappear and take the focus with it.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { leave(); return; }
      if (e.key !== 'Tab') return;
      const all = [...box.current.querySelectorAll('a[href],button:not(:disabled),input,select,summary')].filter((n) => n.offsetParent);
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge || document.activeElement === box.current || !box.current.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0])?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [leave]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && leave()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="integration-title" tabIndex={-1}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-xl outline-none sm:rounded-2xl ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 p-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {tile}
            <div className="min-w-0"><h2 id="integration-title" className="truncate text-lg font-semibold text-slate-900">{title}</h2>{badge && <div className="mt-1">{badge}</div>}</div>
          </div>
          <button type="button" onClick={leave} aria-label="Close" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 ${focus}`}><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:px-6">{children}</div>
        {(footer || leaving) && (
          <footer className="space-y-3 border-t border-slate-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
            {leaving ? (
              <div role="alert" className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 basis-48 text-sm text-slate-700">Close without saving your changes?</span>
                <button type="button" onClick={onClose} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>Close without saving</button><button type="button" onClick={() => setLeaving(false)} className={quiet}>Keep editing</button></div>
            ) : footer}
          </footer>
        )}
      </div>
    </div>
  );
}

const IN = {
  added: ['Added to pool', 'text-emerald-700 bg-emerald-50'], repeat: ['Same person again', 'text-sky-800 bg-sky-50'], test: ['Test', 'text-slate-600 bg-slate-100'],
  check: ['Needs checking', 'text-red-700 bg-red-50'], paused: ['Not added', 'text-amber-800 bg-amber-50'], retry: ['Trying again', 'text-amber-800 bg-amber-50'], new: ['Just arrived', 'text-slate-600 bg-slate-100'],
};
const OUT = {
  sent: ['Sent', 'text-emerald-700 bg-emerald-50'], failed: ['Not delivered', 'text-red-700 bg-red-50'], unsure: ['Not sure', 'text-amber-800 bg-amber-50'], skipped: ['Not sent', 'text-slate-600 bg-slate-100'],
  retry: ['Waiting', 'text-amber-800 bg-amber-50'], new: ['Sending', 'text-slate-600 bg-slate-100'], sending: ['Sending', 'text-slate-600 bg-slate-100'],
};

/** What arrived (sent=false) or what the CRM sent (sent=true). */
export function RecentLog({ provider, token, onRefresh, sent = false, title = sent ? 'Recently sent' : 'Recent enquiries', added }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const kind = sent ? 'sent' : 'log';
  const load = useCallback(async () => {
    try { setRows((await api.get(`/integrations/${kind}/${provider}`, token)).data || []); setError(''); } catch (e) { setError(e.message); }
  }, [kind, provider, token]);
  useEffect(() => { load(); }, [load]);
  const retry = async (id) => {
    setBusy(id);
    try { const r = await api.post(`/integrations/${kind}/${id}/retry`, {}, token); await load(); if (r.problem) setError(r.message); } catch (e) { setError(e.message); }
    setBusy('');
  };
  const id = `recent-${kind}`;
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={id} className="text-sm font-semibold text-slate-900">{title}</h3>
        <button type="button" onClick={() => { load(); onRefresh?.(); }} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-blue-700 hover:underline"><RefreshCw className="h-4 w-4" />Refresh</button>
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      {!rows && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{sent ? 'Nothing has been sent yet.' : 'Nothing has arrived yet.'}</p>}
      {rows?.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((r) => {
            const [label, tone] = (sent ? OUT : IN)[r.status] || ['', ''];
            const body = sent ? r.reply : r.raw;
            return (
              <li key={r.id} className="p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 break-words text-sm font-medium text-slate-900">{(sent ? [r.event, r.about].filter(Boolean).join(': ') : r.name) || 'No name'}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{(r.status === 'added' && added) || label}</span>
                  <span className="text-xs text-slate-500">{when(r.at)}{r.leadNumber ? `, ${r.leadNumber}` : ''}{r.by ? `, by ${r.by}` : ''}</span>
                </div>
                {r.why && <p className="mt-1 break-words text-xs text-slate-600">{r.why}{sent && r.status === 'retry' && r.nextTryAt ? ` Next try ${when(r.nextTryAt)}.` : ''}</p>}
                <div className="flex flex-wrap items-start gap-x-4">
                  {body && (
                    <details className="min-w-0 max-w-full text-xs">
                      <summary className="cursor-pointer py-2 font-medium text-blue-700">{sent ? 'What it answered' : 'What was sent'}</summary>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-2 text-slate-700">{body}</pre>
                    </details>
                  )}
                  {(sent ? ['failed', 'unsure', 'skipped', 'retry'] : ['check', 'paused', 'retry']).includes(r.status) && (
                    <button type="button" disabled={Boolean(busy)} onClick={() => retry(r.id)} className="py-2 text-xs font-medium text-blue-700 hover:underline disabled:opacity-50">{busy === r.id ? 'Trying…' : 'Try again'}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
