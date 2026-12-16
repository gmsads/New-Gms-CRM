import DateInput from '../../../components/ui/DateInput';
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { fieldCls, quickTimes, whenLabel, isPast } from './leadSheetUtils';

/**
 * Shared frame and parts for the lead pop-ups: call outcome, remark and follow-up.
 * Centred card on desktop, bottom sheet on phones; dark header names the lead.
 */
export function LeadSheet({ title, icon: Icon, lead, meta, onClose, onSubmit, footer, children, size = 'max-w-xl', z = 'z-[70]' }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []);

  const name = lead?.contactPerson || lead?.companyName || lead?.phone || 'Lead';
  return (
    <div className={`fixed inset-0 ${z} flex items-end sm:items-center justify-center sm:p-6`} role="dialog" aria-modal="true" aria-labelledby="lead-sheet-title">
      <div className="absolute inset-0 modal-backdrop" onClick={onClose} aria-hidden="true" />
      <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }} className={`relative w-full ${size} max-h-[94vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-200`}>
        <header className="bg-ink-950 text-white px-5 sm:px-6 pt-4 pb-4 shrink-0">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden" aria-hidden="true" />
          <div className="flex items-start gap-3">
            {Icon && <span className="h-10 w-10 shrink-0 rounded-xl bg-white/10 grid place-items-center"><Icon className="h-5 w-5" aria-hidden="true" /></span>}
            <div className="min-w-0 flex-1">
              <h2 id="lead-sheet-title" className="text-lg font-semibold tracking-tight">{title}</h2>
              <p className="text-sm text-ink-200 truncate">
                {name}{lead?.companyName && lead?.contactPerson ? `, ${lead.companyName}` : ''}{lead?.phone ? ` · ${lead.phone}` : ''}
              </p>
            </div>
            {meta}
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 shrink-0 rounded-full grid place-items-center text-ink-200 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50">
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">{children}</div>
        {footer && <footer className="shrink-0 border-t border-paper-100 bg-white px-5 sm:px-6 py-3.5">{footer}</footer>}
      </form>
    </div>
  );
}

export function Section({ label, hint, required, children }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-paper-900">{label}{required && <span className="text-stop-600" aria-hidden="true"> *</span>}</h3>
        {hint && <span className="text-xs text-paper-500">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export function Chips({ options, value, onChange, tone = 'ink', label }) {
  const on = { ink: 'bg-ink-600 text-white border-ink-600', stop: 'bg-stop-600 text-white border-stop-600', go: 'bg-go-600 text-white border-go-600' }[tone];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const val = typeof o === 'string' ? o : o.value;
        const text = typeof o === 'string' ? o : o.label;
        const active = value === val;
        return (
          <button key={val} type="button" role="radio" aria-checked={active} onClick={() => onChange(active ? '' : val)}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40 ${active ? on : 'border-paper-200 bg-white text-paper-700 hover:border-paper-300 hover:bg-paper-50'}`}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** Quick picks plus a date and time box. */
export function WhenPicker({ date, time, onChange, kind = 'followup' }) {
  const picks = quickTimes(kind);
  const past = isPast(date, time);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {picks.map((p) => {
          const active = p.date === date && p.time === time;
          return (
            <button key={p.label} type="button" onClick={() => onChange(p.date, p.time)}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${active ? 'bg-ink-600 text-white border-ink-600' : 'border-paper-200 bg-white text-paper-700 hover:bg-paper-50'}`}>
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-[1fr_8rem] gap-2">
        <DateInput aria-label="Date" value={date} onChange={(e) => onChange(e.target.value, time || '11:00')} className={fieldCls} />
        <input type="time" aria-label="Time" value={time} onChange={(e) => onChange(date, e.target.value)} className={fieldCls} />
      </div>
      {date && (
        <p className={`text-sm ${past ? 'text-stop-700' : 'text-ink-700'}`}>
          {past ? 'That time has already passed.' : whenLabel(date, time)}
        </p>
      )}
    </div>
  );
}

export function SaveBar({ error, onCancel, saving, disabled, label, hint }) {
  return (
    <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-3">
      <div className="min-w-0 flex-1 text-sm" aria-live="polite">
        {error ? <span className="text-stop-700">{error}</span> : <span className="text-paper-500">{hint}</span>}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 sm:flex-none rounded-xl border border-paper-200 px-4 py-2.5 text-sm font-medium text-paper-700 hover:bg-paper-50">Cancel</button>
        <button type="submit" disabled={disabled || saving} className="flex-1 sm:flex-none rounded-xl bg-ink-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-ink-700 disabled:opacity-40 disabled:cursor-not-allowed">
          {saving ? 'Saving…' : label}
        </button>
      </div>
    </div>
  );
}
