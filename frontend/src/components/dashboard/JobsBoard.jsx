// The production and service managers' dashboard: Own (jobs with the manager, and what they did)
// or Team (every job on the desk, and what everyone did). Both desks share this page; each one
// passes its stages, its words and how to read a job.
import { useState } from 'react';
import { RefreshCw, AlertTriangle, CalendarClock, ShieldCheck, ChevronRight, UsersRound, Inbox } from 'lucide-react';
import DrillCalendar from '../ui/DrillCalendar';
import UpcomingJobs from '../workflow/UpcomingJobs';
import { Card, Empty, KpiStrip } from '../../modules/admin/components/AdminCharts';
import useReport from '../../modules/design/reports/useReport';
import useDashScope from '../../hooks/useDashScope';
import { Board, BoardHeader, WorkCard } from './ManagerBoard';
import { greeting, num } from '../../utils/managerBoard';

const TINTS = ['#0891B2', '#7C6CF0', '#D97706', '#16A34A', '#E6338F', '#D97706'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const localDay = (k, add = 0) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d + add); };

/** The calendar's pick as dates and words. */
function periodOf(v) {
  if (v.type === 'all') return { from: new Date(2000, 0, 1), to: new Date(new Date().getFullYear() + 1, 0, 1), text: 'across all years' };
  if (v.type === 'year') return { from: new Date(v.year, 0, 1), to: new Date(v.year + 1, 0, 1), text: `in ${v.year}` };
  if (v.type === 'month') return { from: new Date(v.year, v.month, 1), to: new Date(v.year, v.month + 1, 1), text: `in ${MONTHS[v.month]} ${v.year}` };
  const say = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return { from: localDay(v.from), to: localDay(v.to, 1), text: v.from === v.to ? `on ${say(localDay(v.from))}` : `from ${say(localDay(v.from))} to ${say(localDay(v.to))}` };
}

/**
 * @param {object[]} stages    { key, label, path, Icon } in working order, finished ones left out
 * @param {function} personOf  job -> who is doing it ({ _id, name }) or null
 * @param {function} reasonOf  job -> { rank, text, Icon, tone } when it needs attention, else null
 * @param {function} linkFor   (stage path, own) -> the page listing exactly those jobs
 * @param {object[]} work      { kind, label } counts to show, in order
 */
export default function JobsBoard({ user, desk, jobs, upcoming, team, stages, open, personOf, reasonOf, linkFor, onGo, onOpen, clientName, work, activity, refresh, loading, words, extra }) {
  const [scope, setScope] = useDashScope(user?._id);
  const own = scope === 'own';
  const now = new Date();
  const [pick, setPick] = useState({ type: 'month', year: now.getFullYear(), month: now.getMonth() });
  const period = periodOf(pick);
  const { data: done, error, retry, loading: counting } = useReport(
    () => activity({ scope, from: period.from.toISOString(), to: period.to.toISOString() }), `${scope}:${JSON.stringify(pick)}`);
  // Counts of one view never show under the other.
  const did = done?.scope === scope ? done : null;

  const live = jobs.filter(open);
  const mine = live.filter((j) => personOf(j)?._id === user?._id);
  const list = own ? mine : live;
  const late = list.filter((j) => j.late).length;
  const kpis = [
    ...stages.map((s, i) => ({ key: s.key, label: s.label, value: num(list.filter((j) => j.stage === s.key).length), icon: s.Icon, tint: TINTS[i], onClick: () => onGo(linkFor(s.path, own)) })),
    { key: 'late', label: 'Late', value: num(late), note: late ? 'Past the delivery date' : 'Nothing is late', icon: AlertTriangle, tint: '#E6338F', onClick: () => onGo(linkFor(words.latePath, own)) },
    own ? { key: 'today', label: 'Due today', value: num(list.filter((j) => j.dueToday).length), icon: CalendarClock, tint: '#D97706' }
      : { key: 'upcoming', label: 'Coming up', value: num(upcoming.length), note: words.upcomingNote, icon: CalendarClock, tint: '#7C6CF0', onClick: () => onGo(linkFor('upcoming', false)) },
  ];
  const needs = list.map((j) => ({ j, r: reasonOf(j) })).filter((x) => x.r)
    .sort((a, b) => a.r.rank - b.r.rank || (a.j.due ? new Date(a.j.due) : Infinity) - (b.j.due ? new Date(b.j.due) : Infinity));

  // Everyone holding work, plus the team members who are free, plus jobs nobody has yet.
  const holders = new Map((team || []).map((p) => [p._id, p.name]));
  live.forEach((j) => { const p = personOf(j); if (p && !holders.has(p._id)) holders.set(p._id, p.name); });
  const people = [...holders, ['', 'Not assigned']].map(([id, name]) => {
    const theirs = live.filter((j) => (personOf(j)?._id || '') === id);
    return { id, name, me: !!id && id === user?._id, total: theirs.length, late: theirs.filter((j) => j.late).length, parts: stages.map((s) => ({ ...s, n: theirs.filter((j) => j.stage === s.key).length })) };
  }).filter((p) => p.id || p.total);
  const most = Math.max(1, ...people.map((p) => p.total));

  return (
    <Board>
      <BoardHeader title={greeting(user?.name)} scope={scope} onScope={setScope}
        subtitle={own ? `Jobs with you now, and what you did ${period.text}.` : `Every ${desk} job now, and what the team did ${period.text}.`}>
        <DrillCalendar className="min-w-0 flex-1 lg:w-[260px]" value={pick} onChange={setPick} />
        <button type="button" onClick={() => { refresh(); retry(); }} disabled={loading} aria-label="Refresh" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white bg-white/70 text-slate-800 hover:bg-white disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
        </button>
      </BoardHeader>

      <KpiStrip items={kpis} />

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-5">
        <Card className="xl:col-span-3" icon={ShieldCheck} tint="#D97706" title={own ? 'Needs you now' : 'Needs attention'} subtitle={needs.length ? 'Most urgent first. Tap a job to open it.' : undefined}>
          {!list.length ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
              <Inbox className="h-8 w-8 text-slate-400" aria-hidden />
              <p className="text-sm font-semibold text-slate-900">{own ? 'No jobs are with you' : 'No open jobs'}</p>
              <p className="max-w-sm text-sm text-slate-600">{own ? words.noneOwn : words.noneTeam}</p>
            </div>
          ) : !needs.length ? <Empty>{own ? 'All clear. Nothing with you is late or waiting.' : 'All clear. Nothing is late or waiting.'}</Empty> : (
            <ul className="-mx-2 divide-y divide-slate-200/70">
              {needs.slice(0, 8).map(({ j, r }) => (
                <li key={`${j.orderId}-${j.itemIndex}`}>
                  <button type="button" onClick={() => onOpen(j)} className="flex min-h-[3.5rem] w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-white/70">
                    <r.Icon className={`h-4 w-4 shrink-0 ${r.tone}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{j.description}</span>
                      <span className="block truncate text-xs text-slate-600">{clientName(j)}{!own && personOf(j) ? `, ${personOf(j).name}` : ''}</span>
                    </span>
                    <span className={`max-w-[45%] shrink-0 text-right text-xs font-semibold ${r.tone}`}>{r.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {needs.length > 8 && <p className="mt-2 text-xs text-slate-600">And {needs.length - 8} more. Open a stage above to see every job.</p>}
        </Card>

        {own ? (
          <Card className="xl:col-span-2" icon={CalendarClock} tint="#0891B2" title="Next due" subtitle="Your jobs by delivery date">
            {!mine.length ? <Empty>Nothing due from you.</Empty> : (
              <ol className="divide-y divide-slate-200/70">
                {[...mine].sort((a, b) => new Date(a.due || 8e15) - new Date(b.due || 8e15)).slice(0, 6).map((j) => (
                  <li key={`${j.orderId}-${j.itemIndex}`}><button type="button" onClick={() => onOpen(j)} className="flex min-h-[3.25rem] w-full items-center gap-3 rounded-xl py-2 text-left hover:bg-white/70">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{j.description}</span><span className="block truncate text-xs text-slate-600">{clientName(j)}</span></span>
                    <span className="shrink-0 text-xs font-semibold text-slate-800">{j.due ? new Date(j.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'No date'}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  </button></li>
                ))}
              </ol>
            )}
          </Card>
        ) : (
          <Card className="xl:col-span-2" icon={UsersRound} tint="#0891B2" title="Who has what" subtitle="Open jobs with each person">
            {!people.length ? <Empty>{words.noPeople}</Empty> : (
              <ul className="space-y-4">
                {people.map((p) => (
                  <li key={p.id || 'none'}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={`truncate text-sm font-semibold ${p.id ? 'text-slate-900' : 'text-amber-800'}`}>{p.name}{p.me ? ' (you)' : ''}</span>
                      <span className="shrink-0 text-xs tabular-nums text-slate-600">{p.total ? `${p.total} job${p.total === 1 ? '' : 's'}` : 'Free'}{p.late ? <span className="font-semibold text-red-700">, {p.late} late</span> : null}</span>
                    </div>
                    <div className="mt-1.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-200/70" aria-hidden>
                      {p.parts.map((s, i) => s.n > 0 && <span key={s.key} className="h-full" style={{ width: `${(s.n / most) * 100}%`, background: TINTS[i] }} />)}
                    </div>
                    {p.total > 0 && <p className="mt-1 text-xs text-slate-600">{p.parts.filter((s) => s.n).map((s) => `${s.n} ${s.label.toLowerCase()}`).join(', ')}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {error && !did ? (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex-1">What was done {period.text} could not be loaded.</span>
          <button type="button" onClick={retry} className="h-11 rounded-xl bg-white px-4 font-semibold ring-1 ring-amber-200">Try again</button>
        </p>
      ) : !did ? <div role="status" aria-label="Loading the work done" className="h-40 animate-pulse rounded-3xl bg-white/50" /> : (
        <div aria-busy={counting} className={counting ? 'opacity-60' : ''}>
          <WorkCard title={own ? 'What you did' : 'What the team did'} subtitle={`Work recorded ${period.text}`} items={work.map((w) => ({ ...w, value: did.counts[w.kind] || 0 }))} latest={did.latest} showWho={!own}
            emptyText={own ? 'You have nothing recorded in this period yet.' : 'Nothing recorded in this period yet.'} />
        </div>
      )}

      {!own && upcoming.length > 0 && (
        <section aria-label="Coming up" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div><h2 className="text-base text-slate-900">Coming up</h2><p className="text-sm text-slate-600">{words.upcoming}</p></div>
            <button type="button" onClick={() => onGo(linkFor('upcoming', false))} className="inline-flex min-h-[2.75rem] shrink-0 items-center text-sm font-semibold text-indigo-700 hover:underline">See all {upcoming.length}</button>
          </div>
          <UpcomingJobs jobs={upcoming} desk={desk} limit={5} />
        </section>
      )}
      {!own && extra}
    </Board>
  );
}
