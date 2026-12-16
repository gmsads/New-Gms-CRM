// Designer home: today at a glance, the next job to pick up, the queue by stage, what's due and what just happened.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ArrowRight, CalendarClock, Activity, AlertTriangle, Inbox, PlayCircle, CheckCircle2, Hourglass, RotateCcw, Flame, CalendarOff, Crown } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import api from '../../../services/api';
import { DONE, shortDate, dateTime, statusLook, PRIORITY_DOT } from '../reports/designFormat';
import { LoadError, Skeleton } from '../reports/ReportKit';
import useReport from '../reports/useReport';
import useDesignRole from '../useDesignRole';

const RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
const endOfDay = (d) => new Date(new Date(d).setHours(23, 59, 59, 999));
const sameDay = (a, b) => a && new Date(a).toDateString() === b.toDateString();

const QUEUE = [
  { key: 'Assigned', label: 'Not started', tab: 'assigned', icon: Inbox, tone: 'text-paper-600 bg-paper-100' },
  { key: 'In Progress', label: 'Designing', tab: 'progress', icon: PlayCircle, tone: 'text-ink-700 bg-ink-50' },
  { key: 'Demo Shared', label: 'With client', tab: 'waiting', icon: Hourglass, tone: 'text-gold-800 bg-gold-50' },
  { key: 'Revision Requested', label: 'Changes asked', tab: 'revisions', icon: RotateCcw, tone: 'text-stop-700 bg-stop-50' },
];

function greeting(now) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function DesignerDashboard() {
  const { user } = useAuth();
  const isDesigner = user?.role === 'DESIGNER';
  const [reload, setReload] = useState(0);
  const state = useReport(() => api.get('/design/services', user.token), `services-${reload}`);
  const [now] = useState(() => new Date());
  const role = useDesignRole(0, isDesigner);

  const v = useMemo(() => {
    const all = state.data || [];
    const me = String(user?._id || '');
    const ownerIds = (s) => {
      const own = (s.designerWorkflow?.assignedDesigners || []).map((d) => String(d.userId?._id || d.userId));
      return own.length ? own : s.designAssignedTo ? [String(s.designAssignedTo)] : [];
    };
    const mine = isDesigner ? all.filter((s) => ownerIds(s).includes(me)) : all;
    const unassigned = all.filter((s) => !ownerIds(s).length && !DONE.includes(s.designerWorkflow?.currentStatus));
    const statusOf = (s) => s.designerWorkflow?.currentStatus || 'Assigned';
    const open = mine.filter((s) => !DONE.includes(statusOf(s)));
    const isLate = (s) => s.deliveryDate && endOfDay(s.deliveryDate) < now;
    const late = open.filter(isLate);
    const byStage = Object.fromEntries(QUEUE.map((q) => [q.key, open.filter((s) => statusOf(s) === q.key).length]));
    const wf = (s) => s.designerWorkflow || {};
    const firstStart = (s) => wf(s).startedAt || (wf(s).statusHistory || []).find((h) => h.status === 'In Progress')?.changedAt;
    const startedToday = mine.filter((s) => sameDay(firstStart(s), now)).length;
    const doneToday = mine.filter((s) => DONE.includes(statusOf(s)) && sameDay(wf(s).completedAt, now)).length;
    const doneMonth = mine.filter((s) => DONE.includes(statusOf(s)) && wf(s).completedAt && new Date(wf(s).completedAt).getMonth() === now.getMonth() && new Date(wf(s).completedAt).getFullYear() === now.getFullYear()).length;
    const dueToday = open.filter((s) => s.deliveryDate && sameDay(s.deliveryDate, now)).length;

    // What to work on next: changes asked first, then late, then by priority and due date.
    const next = [...open].filter((s) => statusOf(s) !== 'Demo Shared').sort((a, b) =>
      (Number(statusOf(b) === 'Revision Requested') - Number(statusOf(a) === 'Revision Requested'))
      || (Number(isLate(b)) - Number(isLate(a)))
      || ((RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2))
      || (new Date(a.deliveryDate || 8.64e15) - new Date(b.deliveryDate || 8.64e15)))[0] || null;

    const dueSoon = [...open].filter((s) => s.deliveryDate).sort((a, b) => new Date(a.deliveryDate) - new Date(b.deliveryDate)).slice(0, 5);

    const activity = mine.flatMap((s) => [
      ...(wf(s).statusHistory || []).map((h) => ({ at: h.changedAt, s, text: h.note && /^(Moved|Assigned to|Transferred)/.test(h.note) ? h.note : `${statusLook(h.status).label}`, kind: h.status })),
      ...(s.serviceFiles || []).map((f) => ({ at: f.uploadedAt, s, text: f.type === 'FINAL' ? 'Print file uploaded' : f.type === 'CLIENT_UPLOAD' ? 'Client sent a file' : `Proof v${f.version || 1} shared`, kind: 'file' })),
    ]).filter((a) => a.at && new Date(a.at) <= now).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8);

    return { mine, open, late, byStage, startedToday, doneToday, doneMonth, dueToday, next, dueSoon, activity, unassigned, statusOf, isLate };
  }, [state.data, user, isDesigner, now]);

  const first = (user?.name || '').split(' ')[0];
  const jobLink = (s) => `/design/services/${s.orderId}/${s.itemIndex}`;

  return (
    <div className={`mx-auto max-w-7xl space-y-5 p-4 sm:space-y-6 sm:p-6 ${state.loading && state.data ? 'opacity-70' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px]">{isDesigner ? `${greeting(now)}, ${first}` : 'Design team'}</h1>
          <p className="mt-1 text-sm text-paper-500">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <button type="button" onClick={() => setReload((n) => n + 1)} aria-label="Refresh" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-paper-200 bg-white text-paper-600 hover:text-ink-950">
          <RefreshCw className={`h-5 w-5 ${state.loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {state.error && <LoadError message={state.error} onRetry={state.retry} />}
      {!state.data && state.loading && <Skeleton rows={3} />}

      {state.data && (
        <>
          {/* Today + next job */}
          <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950 text-white">
            <div className="grid lg:grid-cols-[1fr_1.2fr]">
              <div className="p-5 sm:p-7">
                <p className="text-sm font-semibold text-ink-200">Today</p>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {[['Started', v.startedToday], ['Finished', v.doneToday], ['Due today', v.dueToday]].map(([label, n]) => (
                    <div key={label}>
                      <p className="text-4xl font-bold tabular-nums leading-none">{n}</p>
                      <p className="mt-1.5 text-sm text-ink-200">{label}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-5 text-sm text-ink-200">{v.open.length} open {v.open.length === 1 ? 'job' : 'jobs'}, {v.doneMonth} finished this month</p>
              </div>
              <div className="border-t border-white/10 bg-white/5 p-5 sm:p-7 lg:border-l lg:border-t-0">
                <p className="text-sm font-semibold text-ink-200">Work on next</p>
                {v.next ? (
                  <>
                    <p className="mt-2 text-xl font-bold leading-snug">{v.next.description}</p>
                    <p className="mt-1 text-sm text-ink-200">{v.next.companyName !== 'Unknown' ? v.next.companyName : v.next.clientName}</p>
                    <p className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold">{statusLook(v.statusOf(v.next)).label}</span>
                      {v.next.priority !== 'Normal' && <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold">{v.next.priority}</span>}
                      {v.next.deliveryDate && <span className={`rounded-full px-2.5 py-1 font-semibold ${v.isLate(v.next) ? 'bg-stop-500/90' : 'bg-white/10'}`}>{v.isLate(v.next) ? 'Late, was due' : 'Due'} {shortDate(v.next.deliveryDate)}</span>}
                    </p>
                    <Link to={jobLink(v.next)} className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-ink-900 hover:bg-ink-50">
                      Open job <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </>
                ) : (
                  <p className="mt-2 text-lg font-semibold">Nothing waiting on you. Nice work.</p>
                )}
              </div>
            </div>
          </section>

          {role.data?.me?.away && (
            <Link to="/design/transfer" className="flex items-center gap-3 rounded-2xl border border-paper-200 bg-paper-50 px-4 py-3 text-sm text-paper-700 hover:bg-paper-100">
              <CalendarOff className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="flex-1"><span className="font-semibold">You're away today ({role.data.me.reason}).</span> You won't get new designs. Hand over anything urgent.</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
          {role.data?.isLead && (
            <Link to="/design/assign" className="flex items-center gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-900 hover:bg-gold-100">
              <Crown className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="flex-1"><span className="font-semibold">Design team</span>: see who's in, assign and move work.</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}

          {v.late.length > 0 && (
            <Link to="/design/work?tab=progress" className="flex items-center gap-3 rounded-2xl border border-stop-200 bg-stop-50 px-4 py-3 text-sm text-stop-800 hover:bg-stop-100">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="flex-1"><span className="font-semibold">{v.late.length} {v.late.length === 1 ? 'job is' : 'jobs are'} past the due date.</span> Tell the client or your manager if it will be late.</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}

          {/* Queue by stage */}
          <section aria-label="Your queue" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {QUEUE.map((q) => (
              <Link key={q.key} to={`/design/work?tab=${q.tab}`} className="group rounded-2xl border border-paper-200 bg-white p-4 hover:border-paper-300">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${q.tone}`}><q.icon className="h-5 w-5" aria-hidden="true" /></span>
                <p className="mt-3 text-3xl font-bold tabular-nums text-ink-950">{v.byStage[q.key]}</p>
                <p className="flex items-center justify-between text-sm text-paper-500">{q.label}<ArrowRight className="h-4 w-4 text-paper-300 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></p>
              </Link>
            ))}
          </section>

          {isDesigner && v.unassigned.length > 0 && (
            <Link to="/design/work?tab=assigned" className="flex items-center gap-3 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-900 hover:bg-gold-100">
              <Flame className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{v.unassigned.length} {v.unassigned.length === 1 ? 'job has' : 'jobs have'} no designer yet. Start one and it becomes yours.</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}

          <div className="grid gap-5 sm:gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-paper-200 bg-white">
              <h2 className="flex items-center gap-2 px-4 pt-4 text-sm font-bold text-ink-950 sm:px-5"><CalendarClock className="h-4 w-4 text-paper-400" aria-hidden="true" />Due soon</h2>
              {v.dueSoon.length === 0 ? <p className="p-5 text-sm text-paper-500">No open jobs with a due date.</p> : (
                <ul className="mt-2 divide-y divide-paper-100">
                  {v.dueSoon.map((s) => (
                    <li key={`${s.orderId}-${s.itemIndex}`}>
                      <Link to={jobLink(s)} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 hover:bg-paper-50 sm:px-5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[s.priority] || 'bg-paper-300'}`} title={`${s.priority} priority`} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink-950">{s.description}</span>
                          <span className="block truncate text-xs text-paper-500">{s.companyName !== 'Unknown' ? s.companyName : s.clientName}</span>
                        </span>
                        <span className={`shrink-0 text-xs font-semibold tabular-nums ${v.isLate(s) ? 'text-stop-600' : 'text-paper-600'}`}>{shortDate(s.deliveryDate)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-paper-200 bg-white">
              <h2 className="flex items-center gap-2 px-4 pt-4 text-sm font-bold text-ink-950 sm:px-5"><Activity className="h-4 w-4 text-paper-400" aria-hidden="true" />Recent activity</h2>
              {v.activity.length === 0 ? <p className="p-5 text-sm text-paper-500">Updates to your jobs show here.</p> : (
                <ol className="mt-2 divide-y divide-paper-100">
                  {v.activity.map((a, i) => (
                    <li key={i}>
                      <Link to={jobLink(a.s)} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 hover:bg-paper-50 sm:px-5">
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${a.kind === 'Completed' ? 'bg-go-50 text-go-600' : a.kind === 'Revision Requested' ? 'bg-stop-50 text-stop-600' : 'bg-ink-50 text-ink-600'}`}>
                          {a.kind === 'Completed' ? <CheckCircle2 className="h-4 w-4" /> : a.kind === 'Revision Requested' ? <RotateCcw className="h-4 w-4" /> : <Activity className="h-4 w-4" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-ink-950"><span className="font-medium">{a.text}</span>, {a.s.description}</span>
                          <span className="block text-xs text-paper-500">{dateTime(a.at)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          {!isDesigner && (
            <p className="text-sm text-paper-500">To see who's in, give work to a designer or move it, open <Link to="/design/assign" className="font-semibold text-ink-700 underline">Design team</Link>.</p>
          )}
        </>
      )}
    </div>
  );
}

