import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, X, AlertTriangle, Clock3, UserRound, HelpCircle, StickyNote } from 'lucide-react';
import { designJobApi } from '../../services/api';

// What each kind of remark looks like. Delays and client issues also alert the salesperson and design leads.
const TAGS = {
  Delay: { Icon: Clock3, tone: 'bg-stop-50 text-stop-700 ring-stop-200', hint: 'Tells sales and leads' },
  'Client issue': { Icon: UserRound, tone: 'bg-gold-50 text-gold-800 ring-gold-200', hint: 'Tells sales and leads' },
  'Waiting for info': { Icon: HelpCircle, tone: 'bg-ink-50 text-ink-700 ring-ink-200', hint: 'Content, photos, sizes' },
  Note: { Icon: StickyNote, tone: 'bg-paper-100 text-paper-700 ring-paper-200', hint: 'Anything else' },
};
const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function TagPill({ tag }) {
  const t = TAGS[tag] || TAGS.Note;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${t.tone}`}>
      <t.Icon className="h-3 w-3" aria-hidden="true" />{tag}
    </span>
  );
}

/** The latest remark in a table cell or card, with a button to see all and add one. */
export function RemarkPreview({ remarks, onOpen, compact = false }) {
  const list = remarks || [];
  const last = list[list.length - 1];
  if (!last) {
    return (
      <button type="button" onClick={onOpen} className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50">
        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />Add remark
      </button>
    );
  }
  return (
    <button type="button" onClick={onOpen} aria-label={`Remarks: ${list.length}. Open to read or add`} className={`group block w-full rounded-lg text-left hover:bg-paper-50 ${compact ? '' : '-mx-2 px-2 py-1'}`}>
      <span className="flex flex-wrap items-center gap-1.5">
        <TagPill tag={last.tag} />
        {list.length > 1 && <span className="text-[11px] text-paper-400">+{list.length - 1} more</span>}
      </span>
      <span className={`mt-1 block text-xs text-ink-900 ${compact ? 'line-clamp-1' : 'line-clamp-2 max-w-[14rem]'}`}>{last.text}</span>
      <span className="mt-0.5 block text-[11px] text-paper-400">{last.byName || 'Someone'}, {when(last.at)}</span>
    </button>
  );
}

/** Dialog with every remark on one job, newest first, and a form to add one. */
export default function JobRemarks({ job, token, onClose, onSaved }) {
  const [tag, setTag] = useState('Note');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef(null);
  const list = [...(job.designerWorkflow?.remarks || [])].reverse();

  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    // On phones, don't pop the keyboard up before they've picked the kind of remark.
    if (!window.matchMedia?.('(pointer: coarse)').matches) box.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const save = async (e) => {
    e.preventDefault();
    if (text.trim().length < 3) { setErr('Write a few words about it.'); return; }
    setBusy(true); setErr('');
    try {
      await designJobApi.addRemark(job.orderId, job.itemIndex, { tag, text: text.trim() }, token);
      setText(''); setTag('Note');
      onSaved();
    } catch (ex) {
      setErr(ex.message || 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const client = job.companyName && job.companyName !== 'Unknown' ? job.companyName : job.clientName;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/40 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="remarks-title" className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-paper-100 px-5 py-4">
          <div className="min-w-0">
            <h2 id="remarks-title" className="font-semibold text-ink-950">Remarks</h2>
            <p className="truncate text-sm text-paper-500">{job.description}, {client} ({job.orderNumber})</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-lg p-1.5 text-paper-500 hover:bg-paper-100"><X className="h-5 w-5" /></button>
        </div>

        <form onSubmit={save} className="space-y-3 border-b border-paper-100 px-5 py-4">
          <fieldset>
            <legend className="sr-only">Kind of remark</legend>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(TAGS).map(([k, t]) => {
                const on = tag === k;
                return (
                  <button key={k} type="button" onClick={() => setTag(k)} aria-pressed={on}
                    className={`flex items-start gap-2 rounded-xl px-3 py-2 text-left ring-1 transition-colors ${on ? 'bg-ink-700 text-white ring-ink-700' : 'bg-white text-ink-900 ring-paper-200 hover:bg-paper-50'}`}>
                    <t.Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{k}</span>
                      <span className={`block text-[11px] ${on ? 'text-white/75' : 'text-paper-500'}`}>{t.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="block">
            <span className="sr-only">Remark</span>
            <textarea ref={box} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }} rows={3} maxLength={300}
              placeholder={tag === 'Delay' ? 'Why is it late, and when will it be ready?' : tag === 'Client issue' ? "What's the problem with the client?" : tag === 'Waiting for info' ? 'What do you need, and from whom?' : 'Write your remark'}
              className="w-full rounded-xl border border-paper-200 px-3 py-2 text-sm placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100" />
            <span className="mt-1 block text-right text-[11px] tabular-nums text-paper-400">{text.length}/300</span>
          </label>
          {err && <p role="alert" className="flex items-start gap-2 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{err}</p>}
          <button type="submit" disabled={busy} className="h-10 w-full rounded-xl bg-ink-700 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-50">{busy ? 'Saving…' : 'Save remark'}</button>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {list.length === 0 ? (
            <p className="py-4 text-center text-sm text-paper-500">No remarks yet. Note delays or client issues here so everyone knows.</p>
          ) : (
            <ol className="space-y-4">
              {list.map((r, i) => (
                <li key={r._id || i} className="flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-paper-300" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><TagPill tag={r.tag} /><span className="text-xs text-paper-500">{r.byName || 'Someone'}, {when(r.at)}</span></div>
                    <p className="mt-1 whitespace-pre-line break-words text-sm text-ink-900">{r.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
