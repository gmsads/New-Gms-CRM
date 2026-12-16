// One issue: header, description, conversation, and a reply box.
// asHandler: the manager view (can set In progress / Resolved). Otherwise the raiser's view
// (can reply, close, or reopen).
import { useState } from 'react';
import { ChevronDown, MessageSquare, Send, CheckCircle2, RotateCcw, Clock } from 'lucide-react';
import api from '../../../services/api';
import UserAvatar from '../../../components/common/UserAvatar';
import { STATUS_LOOK, PRIORITY_LOOK, timeAgo, roleName } from '../supportRoles';

const Pill = ({ cls, children }) => <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${cls}`}>{children}</span>;

export default function IssueCard({ issue, categories = [], token, asHandler, onChange, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cat = categories.find((c) => c.key === issue.category)?.label || issue.category;
  const done = ['Resolved', 'Closed'].includes(issue.status);

  const send = async (status) => {
    if (!text.trim() && !status) return;
    setBusy(true); setError('');
    try {
      const r = await api.post(`/issues/${issue._id}/reply`, { text, status }, token);
      setText('');
      onChange?.(r.data);
    } catch (e) { setError(e.message || 'Could not send.'); } finally { setBusy(false); }
  };

  return (
    <article className={`rounded-2xl border bg-white transition-shadow ${open ? 'border-ink-200 shadow-[0_12px_32px_-16px_rgba(32,35,90,0.35)]' : 'border-paper-200 hover:border-paper-300'}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full p-4 text-left flex gap-3">
        {asHandler
          ? <UserAvatar name={issue.raisedBy?.name} size={40} />
          : <span className="h-10 w-10 shrink-0 rounded-2xl bg-ink-50 text-ink-700 flex items-center justify-center"><MessageSquare className="h-5 w-5" /></span>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-paper-400 tabular-nums">{issue.number}</span>
            <Pill cls={STATUS_LOOK[issue.status]}>{issue.status}</Pill>
            {issue.priority !== 'Normal' && <Pill cls={PRIORITY_LOOK[issue.priority]}>{issue.priority}</Pill>}
          </div>
          <div className="mt-1 text-[15px] font-semibold text-paper-900 leading-snug">{issue.subject}</div>
          <div className="mt-0.5 text-xs text-paper-500 truncate">
            {asHandler ? `${issue.raisedBy?.name} · ${roleName(issue.raisedBy?.role)} · ` : `To ${issue.assignedTo?.name || roleName(issue.assignedRole) || 'Admin'} · `}
            {cat} · {timeAgo(issue.updatedAt || issue.createdAt)}
            {issue.replies?.length ? ` · ${issue.replies.length} repl${issue.replies.length === 1 ? 'y' : 'ies'}` : ''}
          </div>
        </div>
        <ChevronDown className={`h-5 w-5 shrink-0 text-paper-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="border-t border-paper-100 px-4 pb-4">
          <ol className="mt-4 space-y-3">
            <li className="flex gap-2.5">
              <UserAvatar name={issue.raisedBy?.name} size={30} />
              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-paper-50 px-3.5 py-2.5">
                <div className="text-xs text-paper-500"><strong className="text-paper-800">{issue.raisedBy?.name}</strong> · {timeAgo(issue.createdAt)}</div>
                <p className="mt-1 text-sm text-paper-800 whitespace-pre-line break-words">{issue.description}</p>
              </div>
            </li>
            {(issue.replies || []).map((r) => {
              const mine = String(r.by?._id) !== String(issue.raisedBy?._id);
              return (
                <li key={r._id} className={`flex gap-2.5 ${mine ? 'flex-row-reverse' : ''}`}>
                  <UserAvatar name={r.by?.name} size={30} />
                  <div className={`min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 ${mine ? 'rounded-tr-md bg-ink-50' : 'rounded-tl-md bg-paper-50'}`}>
                    <div className="text-xs text-paper-500"><strong className="text-paper-800">{r.by?.name}</strong> · {timeAgo(r.at)}</div>
                    {r.status && <div className="mt-1"><Pill cls={STATUS_LOOK[r.status]}>Marked {r.status.toLowerCase()}</Pill></div>}
                    {r.text && <p className="mt-1 text-sm text-paper-800 whitespace-pre-line break-words">{r.text}</p>}
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-4">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000}
              placeholder={asHandler ? 'Reply to the person who raised this…' : 'Add more detail or reply…'}
              className="w-full rounded-xl border border-paper-200 px-3 py-2.5 text-sm outline-none focus:border-ink-400 focus:ring-2 focus:ring-ink-100" />
            {error && <p className="mt-1 text-sm text-stop-700" role="alert">{error}</p>}
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              {asHandler && !done && issue.status !== 'In progress' && (
                <button type="button" disabled={busy} onClick={() => send('In progress')} className="h-10 px-3.5 rounded-xl text-sm font-semibold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50 flex items-center gap-1.5"><Clock className="h-4 w-4" /> Working on it</button>
              )}
              {asHandler && !done && (
                <button type="button" disabled={busy} onClick={() => send('Resolved')} className="h-10 px-3.5 rounded-xl text-sm font-semibold text-white bg-go-600 hover:bg-go-700 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> Mark resolved</button>
              )}
              {!asHandler && !done && (
                <button type="button" disabled={busy} onClick={() => send('Closed')} className="h-10 px-3.5 rounded-xl text-sm font-semibold text-paper-700 ring-1 ring-paper-200 hover:bg-paper-50">Close, it's sorted</button>
              )}
              {done && (
                <button type="button" disabled={busy} onClick={() => send('Open')} className="h-10 px-3.5 rounded-xl text-sm font-semibold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50 flex items-center gap-1.5"><RotateCcw className="h-4 w-4" /> Reopen</button>
              )}
              <button type="button" disabled={busy || !text.trim()} onClick={() => send()} className="h-10 px-4 rounded-xl text-sm font-bold text-white disabled:opacity-40 flex items-center gap-1.5" style={{ background: 'linear-gradient(135deg, #2559A7, #2A2470)' }}>
                <Send className="h-4 w-4" /> Reply
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
