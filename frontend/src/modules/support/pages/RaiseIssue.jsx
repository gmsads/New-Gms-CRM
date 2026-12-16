// Raise an issue: pick what it's about (that decides who gets it), describe it, follow replies.
import { useEffect, useState } from 'react';
import { LifeBuoy, Briefcase, CalendarHeart, Laptop, Wallet, HelpCircle, Send, CheckCircle2, ArrowRight } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import IssueCard from '../components/IssueCard';

const CAT_ICON = { work: Briefcase, hr: CalendarHeart, it: Laptop, accounts: Wallet, other: HelpCircle };
const CAT_TINT = { work: '#393185', hr: '#B45309', it: '#0F766E', accounts: '#BE185D', other: '#1F77C0' };

export default function RaiseIssue() {
  const { user } = useAuth();
  const token = user?.token;
  const [opts, setOpts] = useState(null);
  const [mine, setMine] = useState({ loaded: false, items: [] });
  const [key, setKey] = useState(0);
  const [form, setForm] = useState({ category: 'work', subject: '', description: '', priority: 'Normal' });
  const [state, setState] = useState({ busy: false, error: '', sent: null });

  useEffect(() => {
    let live = true;
    api.get('/issues/options', token).then((r) => { if (live) setOpts(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [token]);
  useEffect(() => {
    let live = true;
    api.get('/issues/mine', token).then((r) => { if (live) setMine({ loaded: true, items: r.data || [] }); }).catch(() => { if (live) setMine({ loaded: true, items: [] }); });
    return () => { live = false; };
  }, [token, key]);

  const cats = opts?.categories || [];
  const chosen = cats.find((c) => c.key === form.category);
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '', sent: null });
    try {
      const r = await api.post('/issues', form, token);
      setState({ busy: false, error: '', sent: { number: r.data.number, goesTo: r.goesTo } });
      setForm((f) => ({ ...f, subject: '', description: '', priority: 'Normal' }));
      setKey((k) => k + 1);
    } catch (err) { setState({ busy: false, error: err.message || 'Could not send.', sent: null }); }
  };
  const replace = (u) => setMine((m) => ({ ...m, items: m.items.map((i) => (i._id === u._id ? u : i)) }));
  const open = mine.items.filter((i) => ['Open', 'In progress'].includes(i.status));
  const past = mine.items.filter((i) => !['Open', 'In progress'].includes(i.status));

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 pb-10">
      <header className="flex items-center gap-3">
        <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: 'linear-gradient(135deg, #2559A7, #2A2470)' }}><LifeBuoy className="h-6 w-6" /></span>
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-paper-900">Raise an issue</h1>
          <p className="text-sm text-paper-500">Tell the right person about a problem. You'll get a notification when they reply.</p>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <form onSubmit={submit} className="rounded-3xl border border-paper-200 bg-white p-5 space-y-5">
          <div>
            <div className="text-sm font-semibold text-paper-800 mb-2">What is it about?</div>
            <div className="grid gap-2">
              {cats.map((c) => {
                const Icon = CAT_ICON[c.key] || HelpCircle;
                const on = form.category === c.key;
                return (
                  <button key={c.key} type="button" onClick={() => setForm((f) => ({ ...f, category: c.key }))} aria-pressed={on}
                    className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 transition ${on ? 'ring-2 bg-ink-50/50' : 'ring-paper-200 hover:ring-paper-300'}`}
                    style={on ? { '--tw-ring-color': CAT_TINT[c.key] } : undefined}>
                    <span className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center text-white" style={{ background: CAT_TINT[c.key] }}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-paper-900">{c.label}</span>
                      <span className="block text-[11px] text-paper-500 truncate">{c.hint}</span>
                    </span>
                  </button>
                );
              })}
              {!cats.length && <p className="py-6 text-center text-sm text-paper-500">Loading…</p>}
            </div>
            {chosen && <p className="mt-2 flex items-center gap-1.5 text-xs text-paper-600"><ArrowRight className="h-3.5 w-3.5" /> Goes to <strong className="text-paper-900">{chosen.goesTo}</strong></p>}
          </div>

          <label className="block">
            <span className="text-sm font-semibold text-paper-800">Subject</span>
            <input required maxLength={140} value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} placeholder="e.g. Can't upload payment proof" className="mt-1.5 h-11 w-full rounded-xl border border-paper-200 px-3 text-sm outline-none focus:border-ink-400 focus:ring-2 focus:ring-ink-100" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-paper-800">What happened?</span>
            <textarea required maxLength={4000} rows={5} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="What you were doing, what went wrong, and anything that helps fix it." className="mt-1.5 w-full rounded-xl border border-paper-200 px-3 py-2.5 text-sm outline-none focus:border-ink-400 focus:ring-2 focus:ring-ink-100" />
          </label>
          <div>
            <div className="text-sm font-semibold text-paper-800 mb-2">How urgent?</div>
            <div className="grid grid-cols-3 gap-2">
              {['Low', 'Normal', 'Urgent'].map((p) => (
                <button key={p} type="button" onClick={() => setForm((f) => ({ ...f, priority: p }))} aria-pressed={form.priority === p}
                  className={`h-10 rounded-xl text-sm font-semibold ring-1 ${form.priority === p ? (p === 'Urgent' ? 'bg-stop-600 text-white ring-stop-600' : 'bg-ink-700 text-white ring-ink-700') : 'text-paper-700 ring-paper-200 hover:ring-paper-300'}`}>{p}</button>
              ))}
            </div>
          </div>
          {state.error && <p className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700" role="alert">{state.error}</p>}
          {state.sent && (
            <p className="flex items-start gap-2 rounded-xl bg-go-50 px-3 py-2.5 text-sm text-go-800" role="status">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" /> {state.sent.number} sent to {state.sent.goesTo}. You'll see their reply below.
            </p>
          )}
          <button type="submit" disabled={state.busy} className="w-full h-12 rounded-xl text-sm font-bold text-white shadow-sm disabled:opacity-50 flex items-center justify-center gap-2" style={{ background: 'linear-gradient(135deg, #2559A7, #2A2470)' }}>
            <Send className="h-4 w-4" /> {state.busy ? 'Sending…' : 'Send issue'}
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-base font-bold text-paper-900">My issues</h2>
          {!mine.loaded && <p className="text-sm text-paper-500">Loading…</p>}
          {mine.loaded && !mine.items.length && (
            <div className="rounded-3xl border border-dashed border-paper-300 p-8 text-center text-sm text-paper-500">You haven't raised any issues. When you do, replies show up here.</div>
          )}
          {open.length > 0 && <p className="text-xs font-semibold text-paper-500">Open ({open.length})</p>}
          {open.map((i) => <IssueCard key={i._id} issue={i} categories={cats} token={token} onChange={replace} />)}
          {past.length > 0 && <p className="pt-2 text-xs font-semibold text-paper-500">Resolved or closed ({past.length})</p>}
          {past.map((i) => <IssueCard key={i._id} issue={i} categories={cats} token={token} onChange={replace} />)}
        </section>
      </div>
    </div>
  );
}
