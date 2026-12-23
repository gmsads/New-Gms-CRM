// Small pieces shared by the vendor and vehicle screens.
import { useEffect, useRef } from 'react';
import { X, Clock3, Check, Ban } from 'lucide-react';

const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
export const primary = `${btn} bg-ink-700 text-white hover:bg-ink-800`;
export const quiet = `${btn} bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50`;
export const danger = `${btn} bg-white text-stop-700 ring-1 ring-stop-200 hover:bg-stop-50`;
// 16px on phones so the page does not zoom when a field is tapped
export const field = 'h-11 w-full min-w-0 rounded-xl border border-paper-200 bg-white px-3 text-base sm:text-sm text-ink-950 placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100 disabled:bg-paper-50';

export function Field({ label, required, hint, className = '', children }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block text-sm font-medium text-ink-900">{label}{required && <span className="text-stop-600"> *</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-paper-600">{hint}</span>}
    </label>
  );
}

const APPROVAL = {
  Pending: { label: 'Waiting for approval', Icon: Clock3, tone: 'bg-gold-50 text-gold-800 ring-gold-200' },
  Approved: { label: 'Approved', Icon: Check, tone: 'bg-go-50 text-go-800 ring-go-200' },
  Rejected: { label: 'Rejected', Icon: Ban, tone: 'bg-stop-50 text-stop-700 ring-stop-200' },
};
export function ApprovalPill({ status }) {
  const s = APPROVAL[status] || APPROVAL.Approved;
  return <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${s.tone}`}><s.Icon className="h-3.5 w-3.5" aria-hidden="true" />{s.label}</span>;
}

export function Facts({ rows }) {
  if (!rows.length) return null;
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-paper-600">{k}</dt><dd className="break-words text-ink-950">{v}</dd></div>)}
    </dl>
  );
}

export function Chips({ items }) {
  if (!items?.length) return null;
  return <ul className="flex flex-wrap gap-1.5">{items.map((x) => <li key={x} className="rounded-lg bg-paper-100 px-2 py-1 text-xs text-ink-800">{x}</li>)}</ul>;
}

/** Side panel on large screens, full screen on phones. `dirty` asks before throwing work away. */
export function Panel({ title, dirty, onClose, footer, children }) {
  const box = useRef(null);
  const close = () => { if (!dirty || window.confirm('Close without saving? What you typed will be lost.')) onClose(); };
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    const was = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { latest.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const f = [...box.current.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box.current)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; was?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-ink-950/40">
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="flex h-full w-full flex-col bg-white shadow-2xl outline-none sm:max-w-xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-paper-200 px-4 py-2 sm:px-6">
          <h2 className="truncate text-lg font-semibold text-ink-950">{title}</h2>
          <button type="button" onClick={close} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-paper-600 hover:bg-paper-100"><X className="h-5 w-5" aria-hidden="true" /></button>
        </header>
        {children}
        {footer}
      </div>
    </div>
  );
}

export function FormFooter({ error, saving, label, note }) {
  return (
    <footer className="shrink-0 border-t border-paper-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
      {error ? <p role="alert" className="mb-2 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p> : note && <p className="mb-2 text-xs text-paper-600">{note}</p>}
      <button type="submit" disabled={saving} className={`${primary} w-full`}>{saving ? 'Saving…' : label}</button>
    </footer>
  );
}
