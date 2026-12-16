// Design pipeline: every open job by stage, with time, due dates and the next step one tap away.
// Phone: tap a stage on the flow bar to see its jobs. Wider screens: the four working stages side by side.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw, Paperclip, RotateCcw, Search, Play, ArrowUpRight, AlertTriangle, CalendarClock, Hourglass,
  CheckCircle2, Loader2, Flame, ChevronDown, ChevronUp, Timer,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import api, { designJobApi } from '../../../services/api';
import { mins, SIZE_LOOK, shortDate } from '../reports/designFormat';
import { LoadError } from '../reports/ReportKit';
import useReport from '../reports/useReport';

const STAGES = [
  { id: 'todo', label: 'Not started', short: 'To do', match: ['Assigned'], bar: 'bg-paper-400', soft: 'bg-paper-100', text: 'text-paper-700', empty: 'Nothing waiting to start.' },
  { id: 'doing', label: 'Designing', short: 'Design', match: ['In Progress'], bar: 'bg-ink-500', soft: 'bg-ink-50', text: 'text-ink-700', empty: 'Start a job and it moves here.' },
  { id: 'client', label: 'With client', short: 'Client', match: ['Demo Shared'], bar: 'bg-gold-400', soft: 'bg-gold-50', text: 'text-gold-800', empty: 'No proofs waiting on clients.' },
  { id: 'changes', label: 'Changes asked', short: 'Changes', match: ['Revision Requested', 'Client-Design Rejected'], bar: 'bg-stop-400', soft: 'bg-stop-50', text: 'text-stop-700', empty: 'No changes asked. Nice.' },
];
const DONE = ['Completed', 'Client-Design Approved'];
const RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
const AVATAR = ['bg-ink-100 text-ink-800', 'bg-gold-100 text-gold-900', 'bg-go-100 text-go-800', 'bg-paper-200 text-paper-700'];

const clientOf = (s) => (s.companyName && s.companyName !== 'Unknown' ? s.companyName : s.clientName) || 'Client';
const initials = (name) => name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const hue = (name) => AVATAR[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length];
const startOfDay = (d) => new Date(new Date(d).setHours(0, 0, 0, 0));

// "Due today", "Due in 3 days", "2 days late"
function dueInfo(date, done) {
  if (!date) return { text: 'No due date', tone: 'text-paper-400', late: false, today: false };
  const days = Math.round((startOfDay(date) - startOfDay(new Date())) / 864e5);
  if (done) return { text: `Due ${shortDate(date)}`, tone: 'text-paper-500', late: false, today: false };
  if (days < 0) return { text: `${-days} ${days === -1 ? 'day' : 'days'} late`, tone: 'text-stop-600 font-semibold', late: true, today: false };
  if (days === 0) return { text: 'Due today', tone: 'text-gold-700 font-semibold', late: false, today: true };
  if (days === 1) return { text: 'Due tomorrow', tone: 'text-gold-700', late: false, today: false };
  return { text: `Due in ${days} days`, tone: 'text-paper-500', late: false, today: false };
}

function JobCard({ srv, onStart, starting }) {
  const wf = srv.designerWorkflow || {};
  const status = wf.currentStatus || 'Assigned';
  const due = dueInfo(srv.deliveryDate, DONE.includes(status));
  const client = clientOf(srv);
  const t = srv.timing || { estimateMinutes: 0, workedMinutes: 0 };
  const pct = t.estimateMinutes ? Math.min(100, (t.workedMinutes / t.estimateMinutes) * 100) : 0;
  const over = t.workedMinutes > t.estimateMinutes;
  const size = SIZE_LOOK[t.size];
  const canStart = (status === 'Assigned' || status === 'Revision Requested') && srv.designerWorkflow?.workflowType !== 'CLIENT_UPLOADED';
  const files = srv.serviceFiles?.length || 0;
  const link = `/design/services/${srv.orderId}/${srv.itemIndex}`;

  return (
    <article className={`group relative rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(32,35,90,0.06)] ring-1 transition-shadow hover:shadow-[0_8px_24px_-12px_rgba(32,35,90,0.35)] ${due.late ? 'ring-stop-200' : 'ring-paper-200'}`}>
      {due.late && <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-stop-500" aria-hidden="true" />}
      <div className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${hue(client)}`} aria-hidden="true">{initials(client)}</span>
        <p className="min-w-0 flex-1 truncate text-xs font-medium text-paper-500">{client}</p>
        {(srv.priority === 'Urgent' || srv.priority === 'High') && (
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${srv.priority === 'Urgent' ? 'bg-stop-50 text-stop-700' : 'bg-gold-50 text-gold-800'}`}>
            {srv.priority === 'Urgent' && <Flame className="h-3 w-3" aria-hidden="true" />}{srv.priority}
          </span>
        )}
      </div>

      <Link to={link} className="mt-2.5 block text-[15px] font-semibold leading-snug text-ink-950 after:absolute after:inset-0 after:rounded-2xl hover:text-ink-700 focus-visible:outline-none">
        {srv.description}
      </Link>

      <div className="mt-3 flex items-center gap-2" title="Time spent designing (working hours) of the time expected">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-100" aria-hidden="true">
          <div className={`h-full rounded-full ${over ? 'bg-stop-500' : 'bg-ink-500'}`} style={{ width: `${Math.max(pct, t.workedMinutes ? 5 : 0)}%` }} />
        </div>
        <span className={`shrink-0 text-[11px] tabular-nums ${over ? 'font-semibold text-stop-600' : 'text-paper-500'}`}>{mins(t.workedMinutes)} / {mins(t.estimateMinutes)}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <span className={`flex items-center gap-1 whitespace-nowrap ${due.tone}`}>
          {due.late ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />}{due.text}
        </span>
        <span className="ml-auto flex items-center gap-2.5 whitespace-nowrap text-paper-400">
          {size && <span className="flex items-center gap-1" title={`${t.size} design`}><span className={`h-1.5 w-1.5 rounded-full ${size.dot}`} />{t.size}</span>}
          {files > 0 && <span className="flex items-center gap-0.5" title={`${files} files`}><Paperclip className="h-3.5 w-3.5" aria-hidden="true" />{files}</span>}
          {wf.revisionCount > 0 && <span className="flex items-center gap-0.5 text-stop-500" title={`${wf.revisionCount} changes asked`}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{wf.revisionCount}</span>}
        </span>
      </div>

      {(canStart || !srv.mine) && (
        <div className="relative z-10 mt-3 flex items-center gap-2 border-t border-paper-100 pt-3">
          {!srv.mine && <span className="min-w-0 truncate text-[11px] font-semibold text-gold-700">No designer yet</span>}
          {canStart && (
            <button type="button" onClick={() => onStart(srv)} disabled={starting}
              className="ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-ink-700 px-3 text-xs font-semibold text-white hover:bg-ink-800 disabled:opacity-50">
              {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
              {status === 'Revision Requested' ? 'Start changes' : srv.mine ? 'Start designing' : 'Take it'}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function StageHeader({ stage, jobs }) {
  const left = jobs.reduce((a, s) => a + Math.max(0, (s.timing?.estimateMinutes || 0) - (s.timing?.workedMinutes || 0)), 0);
  return (
    <header className="px-1 pb-3">
      <div className={`mb-3 h-1 rounded-full ${stage.bar}`} aria-hidden="true" />
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-ink-950">{stage.label}</h2>
        <span className="text-2xl font-bold leading-none tabular-nums text-ink-950">{jobs.length}</span>
      </div>
      <p className="mt-0.5 text-xs text-paper-500">{jobs.length ? `${mins(left)} of work left` : ' '}</p>
    </header>
  );
}

export default function ServiceWorkflow() {
  const { user } = useAuth();
  const [reload, setReload] = useState(0);
  const state = useReport(() => api.get('/design/services', user.token), `wf-${reload}`);
  const [stage, setStage] = useState('doing');
  const [q, setQ] = useState('');
  const [lateOnly, setLateOnly] = useState(false);
  const [sort, setSort] = useState('due');
  const [showDone, setShowDone] = useState(false);
  const [starting, setStarting] = useState(null);
  const [msg, setMsg] = useState(null);
  const [now] = useState(() => Date.now());

  const v = useMemo(() => {
    const all = state.data || [];
    const term = q.trim().toLowerCase();
    const filtered = all.filter((s) => !term || `${s.description} ${clientOf(s)} ${s.clientName} ${s.orderNumber}`.toLowerCase().includes(term))
      .filter((s) => !lateOnly || dueInfo(s.deliveryDate, DONE.includes(s.designerWorkflow?.currentStatus)).late);
    const order = (a, b) => (sort === 'priority'
      ? ((RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2)) || (new Date(a.deliveryDate || 8.64e15) - new Date(b.deliveryDate || 8.64e15))
      : sort === 'newest' ? new Date(b.orderCreatedAt) - new Date(a.orderCreatedAt)
        : (new Date(a.deliveryDate || 8.64e15) - new Date(b.deliveryDate || 8.64e15)) || ((RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2)));
    const cols = STAGES.map((st) => ({ ...st, jobs: filtered.filter((s) => st.match.includes(s.designerWorkflow?.currentStatus || 'Assigned')).sort(order) }));
    const open = all.filter((s) => !DONE.includes(s.designerWorkflow?.currentStatus));
    const weekAgo = now - 7 * 864e5;
    const done = filtered.filter((s) => DONE.includes(s.designerWorkflow?.currentStatus))
      .sort((a, b) => new Date(b.designerWorkflow?.completedAt || 0) - new Date(a.designerWorkflow?.completedAt || 0));
    return {
      cols, done,
      openCount: open.length,
      late: open.filter((s) => dueInfo(s.deliveryDate, false).late).length,
      today: open.filter((s) => dueInfo(s.deliveryDate, false).today).length,
      left: open.reduce((a, s) => a + Math.max(0, (s.timing?.estimateMinutes || 0) - (s.timing?.workedMinutes || 0)), 0),
      doneWeek: all.filter((s) => DONE.includes(s.designerWorkflow?.currentStatus) && new Date(s.designerWorkflow?.completedAt || 0) > weekAgo).length,
    };
  }, [state.data, q, lateOnly, sort, now]);

  const start = async (srv) => {
    setStarting(`${srv.orderId}-${srv.itemIndex}`); setMsg(null);
    try {
      await designJobApi.setStatus(srv.orderId, srv.itemIndex, { status: 'In Progress' }, user.token);
      setMsg({ ok: true, text: `${srv.description} moved to Designing. The clock is running.` });
      setReload((n) => n + 1);
    } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setStarting(null); }
  };

  const current = v.cols.find((c) => c.id === stage);
  const total = Math.max(1, v.cols.reduce((a, c) => a + c.jobs.length, 0));
  const busyKey = (s) => starting === `${s.orderId}-${s.itemIndex}`;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6">
      {/* Title + numbers */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950 p-5 text-white sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Design pipeline</h1>
            <p className="mt-1 text-sm text-ink-200">Every open job, from brief to client approval.</p>
          </div>
          <button type="button" onClick={() => setReload((n) => n + 1)} aria-label="Refresh" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20">
            <RefreshCw className={`h-5 w-5 ${state.loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
          {[
            ['Open jobs', v.openCount, null],
            ['Work left', mins(v.left), Timer],
            ['Due today', v.today, Hourglass],
            ['Late', v.late, AlertTriangle],
          ].map(([label, value, Icon]) => (
            <div key={label}>
              <dt className="flex items-center gap-1.5 text-xs text-ink-200">{Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}{label}</dt>
              <dd className={`mt-1 text-3xl font-bold leading-none tabular-nums ${label === 'Late' && v.late ? 'text-stop-300' : ''}`}>{value}</dd>
            </div>
          ))}
        </dl>

        {/* Flow bar: share of jobs at each stage. Tap a stage on phone to see it. */}
        <div className="mt-6">
          <div className="flex h-2.5 gap-1 overflow-hidden rounded-full" aria-hidden="true">
            {v.cols.map((c) => c.jobs.length > 0 && <span key={c.id} className={`${c.bar} h-full rounded-full`} style={{ width: `${(c.jobs.length / total) * 100}%` }} />)}
          </div>
          <div role="tablist" aria-label="Stage" className="mt-3 grid grid-cols-4 gap-1">
            {v.cols.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={stage === c.id} onClick={() => setStage(c.id)}
                className={`rounded-xl px-2 py-2 text-left transition-colors md:pointer-events-none md:px-0 ${stage === c.id ? 'bg-white/15 md:bg-transparent' : 'hover:bg-white/5'}`}>
                <span className="flex items-center gap-1.5 text-[11px] text-ink-200 sm:text-xs"><span className={`h-2 w-2 shrink-0 rounded-full ${c.bar}`} /><span className="truncate"><span className="sm:hidden">{c.short}</span><span className="hidden sm:inline">{c.label}</span></span></span>
                <span className="mt-0.5 block text-lg font-bold tabular-nums">{c.jobs.length}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Tools */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search jobs</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search job, client or order" className="h-11 w-full rounded-xl border border-paper-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={() => setLateOnly((x) => !x)} aria-pressed={lateOnly}
            className={`flex h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold ring-1 ${lateOnly ? 'bg-stop-600 text-white ring-stop-600' : 'bg-white text-paper-600 ring-paper-200 hover:text-ink-950'}`}>
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />Late only
          </button>
          <label className="relative">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-11 appearance-none rounded-xl border border-paper-200 bg-white pl-3 pr-9 text-sm font-semibold text-paper-700 outline-none focus:border-ink-500">
              <option value="due">Due first</option>
              <option value="priority">Urgent first</option>
              <option value="newest">Newest first</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" aria-hidden="true" />
          </label>
        </div>
      </div>

      {msg && (
        <p role="status" className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
          {msg.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />}{msg.text}
        </p>
      )}
      {state.error && <LoadError message={state.error} onRetry={state.retry} />}

      {/* Phone: one stage */}
      <div className="md:hidden">
        {state.loading && !state.data ? <p className="p-6 text-center text-sm text-paper-500">Loading…</p> : (
          <>
            <StageHeader stage={current} jobs={current.jobs} />
            <div className="space-y-3">
              {current.jobs.length === 0
                ? <p className="rounded-2xl border border-dashed border-paper-200 bg-white p-8 text-center text-sm text-paper-500">{current.empty}</p>
                : current.jobs.map((s) => <JobCard key={`${s.orderId}-${s.itemIndex}`} srv={s} onStart={start} starting={busyKey(s)} />)}
            </div>
          </>
        )}
      </div>

      {/* Tablet and up: the four working stages */}
      <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        {v.cols.map((c) => (
          <section key={c.id} aria-label={c.label} className={`flex min-w-0 flex-col rounded-3xl p-3 ${c.soft}`}>
            <StageHeader stage={c} jobs={c.jobs} />
            <div className="max-h-[72vh] space-y-3 overflow-y-auto pb-1 [scrollbar-width:thin]">
              {c.jobs.length === 0
                ? <p className="rounded-2xl border border-dashed border-paper-300/70 bg-white/60 p-6 text-center text-xs text-paper-500">{c.empty}</p>
                : c.jobs.map((s) => <JobCard key={`${s.orderId}-${s.itemIndex}`} srv={s} onStart={start} starting={busyKey(s)} />)}
            </div>
          </section>
        ))}
      </div>

      {/* Finished */}
      <section className="rounded-3xl border border-paper-200 bg-white">
        <button type="button" onClick={() => setShowDone((x) => !x)} aria-expanded={showDone} className="flex w-full items-center gap-3 p-4 text-left sm:p-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-go-50 text-go-600"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink-950">Finished</span>
            <span className="block text-sm text-paper-500">{v.doneWeek} this week, {v.done.length} in all</span>
          </span>
          {showDone ? <ChevronUp className="h-5 w-5 text-paper-400" aria-hidden="true" /> : <ChevronDown className="h-5 w-5 text-paper-400" aria-hidden="true" />}
        </button>
        {showDone && (
          <ul className="grid gap-2 border-t border-paper-100 p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-3">
            {v.done.slice(0, 30).map((s) => {
              const client = clientOf(s);
              return (
                <li key={`${s.orderId}-${s.itemIndex}`}>
                  <Link to={`/design/services/${s.orderId}/${s.itemIndex}`} className="flex items-center gap-3 rounded-xl p-2.5 ring-1 ring-paper-100 hover:bg-paper-50">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${hue(client)}`} aria-hidden="true">{initials(client)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink-950">{s.description}</span>
                      <span className="block truncate text-xs text-paper-500">{client}{s.designerWorkflow?.completedAt ? `, done ${shortDate(s.designerWorkflow.completedAt)}` : ''}{s.timing?.workedMinutes ? `, took ${mins(s.timing.workedMinutes)}` : ''}</span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-paper-300" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
            {v.done.length === 0 && <li className="p-4 text-sm text-paper-500">Nothing finished yet.</li>}
          </ul>
        )}
      </section>
    </div>
  );
}
