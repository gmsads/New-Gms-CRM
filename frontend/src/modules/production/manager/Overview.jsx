import { Link } from 'react-router-dom';
import { ChevronRight, Lock, Clock3, RotateCcw, UserRound, AlertTriangle, ShieldCheck, PackageCheck, CalendarClock } from 'lucide-react';
import { STAGES, dueText, clientName, jobKey } from './prodFormat';
import { Card, Empty } from '../../design/reports/ReportKit';
import UpcomingJobs from '../../../components/workflow/UpcomingJobs';

const BASE = '/production/manager';
const LINE = STAGES.filter((s) => s.key !== 'handed');

// Why a job needs the manager now, most urgent first.
function reasonFor(j) {
  const due = dueText(j);
  if (j.stage === 'qc') return { rank: 0, text: 'Waiting for your check', Icon: ShieldCheck, tone: 'text-gold-800' };
  if (j.late) return { rank: 1, text: due.text, Icon: AlertTriangle, tone: 'text-stop-700' };
  if (j.delayed) return { rank: 2, text: `Delayed: ${j.delayed.reason}`, Icon: Clock3, tone: 'text-gold-800' };
  if (j.rework) return { rank: 3, text: 'Being redone', Icon: RotateCcw, tone: 'text-stop-700' };
  if (j.stage === 'ready') return { rank: 4, text: 'Ready to hand over', Icon: PackageCheck, tone: 'text-go-700' };
  if (j.stage === 'queue' && !j.exec) return { rank: 5, text: 'No printer yet', Icon: UserRound, tone: 'text-gold-800' };
  if (j.dueToday) return { rank: 6, text: 'Due today', Icon: CalendarClock, tone: 'text-gold-800' };
  return null;
}

function stageNote(key, list) {
  if (key === 'queue') { const n = list.filter((j) => !j.exec).length; return n ? `${n} without a printer` : 'All have a printer'; }
  if (key === 'printing') { const n = list.filter((j) => !j.photos.length || !j.photoAfterRework).length; return n ? `${n} need a photo` : 'All photographed'; }
  if (key === 'qc') return list.length ? 'Waiting for you' : 'Nothing to check';
  return list.length ? 'For the service team' : 'Nothing waiting';
}

/** Production at a glance: the line, what needs the manager, and each printer's load. */
export default function Overview({ jobs, team, upcoming, onOpen }) {
  const open = jobs.filter((j) => j.stage !== 'handed');
  const by = (k) => open.filter((j) => j.stage === k);
  const late = open.filter((j) => j.late).length;
  const delayed = open.filter((j) => j.delayed).length;
  const today = open.filter((j) => j.dueToday).length;

  const needs = open.map((j) => ({ j, r: reasonFor(j) })).filter((x) => x.r)
    .sort((a, b) => a.r.rank - b.r.rank || (a.j.due ? new Date(a.j.due) : Infinity) - (b.j.due ? new Date(b.j.due) : Infinity));

  const working = open.filter((j) => j.stage === 'queue' || j.stage === 'printing' || j.stage === 'qc');
  const people = [...(team || []).map((p) => ({ id: p._id, name: p.name })), { id: '', name: 'Not assigned' }].map((p) => {
    const mine = working.filter((j) => (j.exec?._id || '') === p.id);
    return { ...p, printing: mine.filter((j) => j.stage === 'printing').length, queued: mine.filter((j) => j.stage === 'queue').length, checking: mine.filter((j) => j.stage === 'qc').length, late: mine.filter((j) => j.late).length, total: mine.length };
  }).filter((p) => p.id || p.total);
  const most = Math.max(1, ...people.map((p) => p.total));

  return (
    <div className="space-y-6">
      {/* The production line */}
      <section aria-label="Jobs at each stage">
        <ol className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {LINE.map((s, i) => {
            const list = by(s.key);
            return (
              <li key={s.key} className="relative">
                <Link to={`${BASE}/${s.path}`} className="group flex h-full flex-col rounded-2xl border border-paper-200 bg-white p-4 transition-colors hover:border-ink-300 sm:p-5">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ${s.tone}`}><s.Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                    <ChevronRight className="h-4 w-4 text-paper-300 group-hover:text-ink-500" aria-hidden="true" />
                  </span>
                  <span className="mt-4 text-3xl font-bold tabular-nums text-ink-950">{list.length}</span>
                  <span className="mt-0.5 text-sm font-semibold text-ink-900">{s.label}</span>
                  <span className={`mt-1 text-xs ${s.key === 'qc' && list.length ? 'font-semibold text-gold-800' : 'text-paper-500'}`}>{stageNote(s.key, list)}</span>
                </Link>
                {i < LINE.length - 1 && <span aria-hidden="true" className="absolute -right-[11px] top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-paper-200 bg-paper-50 text-paper-400 lg:flex"><ChevronRight className="h-3 w-3" /></span>}
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {late > 0 && <Link to={`${BASE}/queue?show=late`} className="inline-flex min-h-[2.75rem] items-center gap-1.5 font-semibold text-stop-700 hover:underline"><AlertTriangle className="h-4 w-4" aria-hidden="true" />{late} late</Link>}
          {today > 0 && <span className="inline-flex items-center gap-1.5 font-semibold text-gold-800"><CalendarClock className="h-4 w-4" aria-hidden="true" />{today} due today</span>}
          {delayed > 0 && <Link to={`${BASE}/issues`} className="inline-flex min-h-[2.75rem] items-center gap-1.5 font-semibold text-gold-800 hover:underline"><Clock3 className="h-4 w-4" aria-hidden="true" />{delayed} delayed</Link>}
          {upcoming.length > 0 && <Link to={`${BASE}/upcoming`} className="inline-flex min-h-[2.75rem] items-center gap-1.5 text-paper-600 hover:underline"><Lock className="h-4 w-4" aria-hidden="true" />{upcoming.length} coming up, still in design</Link>}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Needs you */}
        <Card title="Needs you now" aside={needs.length ? `${needs.length} job${needs.length === 1 ? '' : 's'}` : null} className="lg:col-span-3">
          {needs.length === 0 ? (
            <Empty icon={ShieldCheck} title="All clear" text="Nothing is late, waiting for a check or without a printer." />
          ) : (
            <ul className="-mx-2 divide-y divide-paper-100">
              {needs.slice(0, 8).map(({ j, r }) => (
                <li key={jobKey(j)}>
                  <button type="button" onClick={() => onOpen(j, j.stage === 'qc' ? 'check' : undefined)} className="flex min-h-[3.5rem] w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-paper-50">
                    <r.Icon className={`h-4 w-4 shrink-0 ${r.tone}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-950">{j.description}</span>
                      <span className="block truncate text-xs text-paper-500">{clientName(j)}{j.exec ? `, ${j.exec.name}` : ''}</span>
                    </span>
                    <span className={`shrink-0 text-right text-xs font-semibold ${r.tone}`}>{r.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {needs.length > 8 && <p className="mt-2 text-xs text-paper-500">And {needs.length - 8} more. Open a stage above to see every job.</p>}
        </Card>

        {/* Printers */}
        <Card title="Printers" aside="Jobs on hand" className="lg:col-span-2">
          {people.length === 0 ? (
            <Empty icon={UserRound} title="No printers yet" text="Ask HR to add staff with the Production Executive role." />
          ) : (
            <ul className="space-y-4">
              {people.map((p) => (
                <li key={p.id || 'none'}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`truncate text-sm font-semibold ${p.id ? 'text-ink-950' : 'text-gold-800'}`}>{p.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-paper-500">{p.total ? `${p.total} job${p.total === 1 ? '' : 's'}` : 'Free'}{p.late ? <span className="font-semibold text-stop-700">, {p.late} late</span> : null}</span>
                  </div>
                  <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-paper-100" aria-hidden="true">
                    {p.printing > 0 && <span className="h-full bg-ink-500" style={{ width: `${(p.printing / most) * 100}%` }} />}
                    {p.checking > 0 && <span className="h-full border-l-2 border-white bg-gold-400" style={{ width: `${(p.checking / most) * 100}%` }} />}
                    {p.queued > 0 && <span className="h-full border-l-2 border-white bg-paper-300" style={{ width: `${(p.queued / most) * 100}%` }} />}
                  </div>
                  {p.total > 0 && <p className="mt-1 text-[11px] text-paper-500">{[p.printing && `${p.printing} printing`, p.checking && `${p.checking} in check`, p.queued && `${p.queued} waiting`].filter(Boolean).join(', ')}</p>}
                </li>
              ))}
            </ul>
          )}
          {people.length > 0 && (
            <p className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-paper-500">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-ink-500" />Printing</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-gold-400" />In check</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-paper-300" />Waiting</span>
            </p>
          )}
        </Card>
      </div>

      {upcoming.length > 0 && (
        <section aria-label="Coming up" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div><h2 className="text-base font-bold text-ink-950">Coming up</h2><p className="text-sm text-paper-600">Confirmed orders still in design. They open when the design is finished.</p></div>
            <Link to={`${BASE}/upcoming`} className="inline-flex min-h-[2.75rem] shrink-0 items-center text-sm font-semibold text-ink-700 hover:underline">See all {upcoming.length}</Link>
          </div>
          <UpcomingJobs jobs={upcoming} desk="production" limit={5} />
        </section>
      )}
    </div>
  );
}
