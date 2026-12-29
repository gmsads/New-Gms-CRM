import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleDashed } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { assetUrl, initialsOf } from '../../utils/assetUrl';
import { roleName } from './peopleUtils';

export function Avatar({ name, photo, size = 'h-10 w-10 text-sm' }) {
  const [broken, setBroken] = useState(false);
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-ink-100 font-semibold text-ink-700 ${size}`}>
      {photo && !broken ? <img src={assetUrl(photo)} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : initialsOf(name)}
    </span>
  );
}

export function Person({ p, to, sub }) {
  const body = <><Avatar name={p.name} photo={p.photo || p.profileImage} /><span className="min-w-0"><span className="block break-words font-semibold text-ink-950">{p.name}</span><span className="block text-sm text-paper-600">{sub || roleName(p.role)}</span></span></>;
  return to ? <Link to={to} className="flex min-w-0 items-center gap-3 rounded-xl hover:underline">{body}</Link> : <span className="flex min-w-0 items-center gap-3">{body}</span>;
}

/** A dialog with a form: saves, shows what went wrong, closes when done. `save` throws to stay open. */
export function FormDialog({ title, save, onClose, action, danger, ready = true, size = 'sm', children }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); if (busy) return; setBusy(true); setErr('');
    try { await save(); } catch (x) { setErr(x.message || 'Could not save.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={title} size={size}>
      <form onSubmit={go} className="space-y-4">
        {children}
        <FormError>{err}</FormError>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={`${btnQuiet} h-11`} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy || !ready} className={`${danger ? btnPrimary.replace('bg-ink-600', 'bg-stop-600').replace('hover:bg-ink-700', 'hover:bg-stop-700') : btnPrimary} h-11`}>{busy ? 'Saving…' : action}</button>
        </div>
      </form>
    </Modal>
  );
}

export function StaffSelect({ people, value, onChange, disabled }) {
  return (
    <select required disabled={disabled} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Pick a person</option>
      {people.map((p) => <option key={p._id} value={p._id}>{p.name} ({roleName(p.role)})</option>)}
    </select>
  );
}

export const Panel = ({ title, action, children, className = '' }) => (
  <section className={`min-w-0 rounded-3xl bg-white p-5 ring-1 ring-paper-200 ${className}`}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-lg font-bold text-ink-950">{title}</h2>{action}</div>
    {children}
  </section>
);

/** One line of a checklist: done, or what is still open. */
export const Step = ({ done, title, text }) => (
  <div className="flex min-w-0 items-start gap-2.5">
    <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${done ? 'bg-go-600 text-white' : 'bg-gold-100 text-gold-800'}`}>{done ? <Check className="h-4 w-4" aria-hidden="true" /> : <CircleDashed className="h-4 w-4" aria-hidden="true" />}</span>
    <p className="min-w-0 text-sm"><span className="font-semibold text-ink-950">{title}</span><span className="block break-words text-paper-600">{text}</span></p>
  </div>
);

export const Facts = ({ rows }) => (
  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
    {rows.filter(([, v]) => v !== null).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-sm text-paper-600">{k}</dt><dd className="break-words font-medium text-ink-950">{v || 'Not added'}</dd></div>)}
  </dl>
);

export const Notice = ({ children, tone = 'go' }) => (children ? <p role="status" className={`rounded-2xl px-4 py-3 text-sm ${tone === 'go' ? 'bg-go-50 text-go-800' : 'bg-gold-50 text-gold-900'}`}>{children}</p> : null);
export const Nothing = ({ children }) => <p className="text-sm text-paper-600">{children}</p>;
