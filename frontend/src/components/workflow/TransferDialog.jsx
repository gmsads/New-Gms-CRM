// Give a job to someone on the team: tap a name and it is theirs.
import { useEffect, useRef, useState } from 'react';
import { X, ArrowRightLeft, Check, AlertTriangle, UserRound, Loader2 } from 'lucide-react';

/**
 * @param {object}   job       { description, orderNumber }
 * @param {object[]} people    [{ _id, name, jobs }] jobs = how many they have now
 * @param {string}   currentId who has it now
 * @param {string}   none      what to say when the team is empty
 * @param {(person) => Promise<void>} onPick  rejects with a message when it could not be saved
 */
export default function TransferDialog({ job, client, people, currentId = '', none, onPick, onClose }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const box = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    box.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); closeRef.current(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, []);

  const pick = async (p) => {
    setBusy(p._id); setError('');
    try { await onPick(p); closeRef.current(); } catch (e) { setError(e.message || 'Could not transfer. Try again.'); setBusy(''); }
  };
  // Least busy first, so work spreads out.
  const list = [...(people || [])].sort((a, b) => (a.jobs || 0) - (b.jobs || 0) || a.name.localeCompare(b.name));

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink-950/50 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="transfer-title" className="flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl outline-none sm:max-w-md sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            <h2 id="transfer-title" className="text-lg font-bold text-ink-950">Transfer to</h2>
            <p className="truncate text-sm text-paper-600">{job.description}</p>
            <p className="truncate text-xs text-paper-500">{[client, job.orderNumber].filter(Boolean).join(', ')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-paper-500 hover:bg-paper-100"><X className="h-5 w-5" /></button>
        </div>
        {error && <p role="alert" className="mx-5 mb-3 flex items-start gap-2 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}</p>}
        {list.length === 0 ? (
          <p className="flex items-start gap-2 px-5 pb-6 text-sm text-paper-600"><UserRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{none}</p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-paper-100 overflow-y-auto border-t border-paper-100 pb-[env(safe-area-inset-bottom)]">
            {list.map((p) => {
              const has = p._id === currentId;
              return (
                <li key={p._id}>
                  <button type="button" disabled={!!busy || has} onClick={() => pick(p)} className="flex min-h-[3.75rem] w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-ink-50 disabled:cursor-default disabled:hover:bg-transparent">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-50 text-sm font-bold text-ink-700" aria-hidden="true">{p.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink-950">{p.name}</span><span className="block text-xs text-paper-500">{p.jobs ? `${p.jobs} job${p.jobs === 1 ? '' : 's'} now` : 'Free'}</span></span>
                    {busy === p._id ? <Loader2 className="h-4 w-4 animate-spin text-ink-600" aria-label="Saving" /> : has ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-go-700"><Check className="h-3.5 w-3.5" aria-hidden="true" />Has it now</span> : <ArrowRightLeft className="h-4 w-4 text-ink-600" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
