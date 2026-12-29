// Designer performance: how much was finished, how fast, how often on time and right first time.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock3, Sparkles, AlertTriangle, Timer, ArrowRight } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { designReportApi } from '../../../services/api';
import PeriodPicker from '../../performance/pages/PeriodPicker';
import { monthKey } from '../../performance/pages/perfFormat';
import { turnaround, shortDate, PRIORITY_DOT } from './designFormat';
import { PageHeader, DesignerPicker, Card, Empty, LoadError, Skeleton } from './ReportKit';
import useReport from './useReport';

const toParams = (p, designer) => ({
  ...(p.kind === 'year' ? { year: p.year } : p.kind === 'custom' ? { from: p.from, to: p.to } : { month: p.month }),
  ...(designer ? { designer } : {}),
});

function Ring({ value, label, sub, tone }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0 : value;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
        <circle cx="40" cy="40" r={r} fill="none" stroke={tone} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
      </svg>
      <div>
        <p className="text-2xl font-bold tabular-nums text-white">{value == null ? '–' : `${value}%`}</p>
        <p className="text-sm font-semibold text-ink-100">{label}</p>
        <p className="text-xs text-ink-200/80">{sub}</p>
      </div>
    </div>
  );
}

const QUEUE = [
  { key: 'assigned', label: 'Not started', tab: 'assigned' },
  { key: 'inProgress', label: 'Designing', tab: 'progress' },
  { key: 'waitingClient', label: 'With client', tab: 'waiting' },
  { key: 'revisions', label: 'Changes asked', tab: 'revisions' },
];

export default function MyPerformance() {
  const { user } = useAuth();
  const isDesigner = user?.role === 'DESIGNER';
  const [period, setPeriod] = useState({ kind: 'month', month: monthKey() });
  const [designer, setDesigner] = useState('');
  const params = toParams(period, designer);
  const state = useReport(() => designReportApi.stats(params, user.token), JSON.stringify(params));

  const d = state.data;
  const s = d?.summary;
  const label = d?.period?.label || '';

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title={isDesigner ? 'My performance' : 'Design performance'}
        subtitle={isDesigner ? 'How much you finished, how fast, and how often it was right first time.' : 'How the design team is doing. Pick a designer to see one person.'}
      >
        {!isDesigner && <DesignerPicker token={user.token} value={designer} onChange={setDesigner} />}
        <PeriodPicker value={period} onChange={setPeriod} />
      </PageHeader>

      {state.error && <LoadError message={state.error} onRetry={state.retry} />}
      {!d && state.loading && <Skeleton rows={3} />}

      {d && (
        <div className={`space-y-6 transition-opacity ${state.loading ? 'opacity-60' : ''}`}>
          {/* Headline: the period in one card */}
          <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950 p-6 text-white sm:p-8">
            <div className="grid gap-8 lg:grid-cols-[1.1fr_2fr] lg:items-center">
              <div>
                <p className="text-sm font-semibold text-ink-200">Designs finished {d.period.isCurrent && d.period.unit === 'month' ? 'this month' : label}</p>
                <p className="mt-1 text-6xl font-bold tabular-nums leading-none">{s.completed}</p>
                <p className="mt-3 text-sm text-ink-200">
                  {s.started} started, {s.assigned} new {s.assigned === 1 ? 'job' : 'jobs'} assigned
                </p>
              </div>
              <div className="grid gap-6 sm:grid-cols-3">
                <Ring value={s.onTimeRate} tone="#46AF7E" label="On time" sub={s.withDue ? `${s.onTime} of ${s.withDue} with a due date` : s.completed ? 'No due dates on these' : 'Nothing finished yet'} />
                <Ring value={s.firstTimeRate} tone="#EDA52E" label="Right first time" sub={s.completed ? 'Approved with no changes' : 'Nothing finished yet'} />
                <div className="flex items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white/10"><Timer className="h-8 w-8 text-ink-100" aria-hidden="true" /></div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{turnaround(s.avgTurnaroundHours)}</p>
                    <p className="text-sm font-semibold text-ink-100">Average time per design</p>
                    <p className="text-xs text-ink-200/80">From starting to done</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Right now" aside="Open work, whatever the dates above">
              <ul className="divide-y divide-paper-100">
                {QUEUE.map((q) => (
                  <li key={q.key}>
                    <Link to={`/design/work?tab=${q.tab}`} className="flex min-h-[48px] items-center justify-between gap-3 py-2 text-sm hover:text-ink-700">
                      <span className="text-paper-600">{q.label}</span>
                      <span className="flex items-center gap-2 font-bold tabular-nums text-ink-950">{d.queue[q.key]}<ArrowRight className="h-4 w-4 text-paper-300" aria-hidden="true" /></span>
                    </Link>
                  </li>
                ))}
              </ul>
              {d.queue.late > 0 && (
                <p className="mt-3 flex items-start gap-2 rounded-xl bg-stop-50 px-3 py-2.5 text-sm text-stop-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  {d.queue.late} {d.queue.late === 1 ? 'job is' : 'jobs are'} past the due date. Start with those.
                </p>
              )}
            </Card>

            <Card title="Speed" aside={label}>
              <dl className="space-y-4">
                {[['Average', s.avgTurnaroundHours], ['Fastest', s.fastestHours], ['Slowest', s.slowestHours]].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3">
                    <dt className="text-sm text-paper-600">{k}</dt>
                    <dd className="text-lg font-bold tabular-nums text-ink-950">{turnaround(v)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-xs text-paper-500">Counted from when a design was started to when it was marked done.</p>
            </Card>

            <Card title="Quality" aside={label}>
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-gold-500" aria-hidden="true" />
                  <p className="text-sm text-paper-600"><span className="font-bold text-ink-950">{s.firstTimeRate == null ? '–' : `${s.firstTimeRate}%`}</span> of finished designs needed no changes.</p>
                </div>
                <div className="flex items-start gap-3">
                  <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-stop-500" aria-hidden="true" />
                  <p className="text-sm text-paper-600">Clients asked for changes <span className="font-bold text-ink-950">{s.revisions}</span> {s.revisions === 1 ? 'time' : 'times'}.</p>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-go-500" aria-hidden="true" />
                  <p className="text-sm text-paper-600"><span className="font-bold text-ink-950">{s.onTime}</span> finished on or before the due date.</p>
                </div>
              </div>
            </Card>
          </div>

          <Card title={`Finished ${label}`} aside={`${d.completedList.length} ${d.completedList.length === 1 ? 'design' : 'designs'}`} className="overflow-hidden">
            {d.completedList.length === 0 ? (
              <Empty icon={CheckCircle2} title={`Nothing finished ${label} yet`} text="Designs marked Completed show here, with how long each took." />
            ) : (
              <ul className="-mx-5 -mb-5 divide-y divide-paper-100">
                {d.completedList.map((j) => (
                  <li key={`${j.orderId}-${j.itemIndex}`} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-semibold text-ink-950">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[j.priority] || 'bg-paper-300'}`} title={`${j.priority} priority`} />
                        <span className="truncate">{j.description}</span>
                      </p>
                      <p className="truncate text-xs text-paper-500">{j.client}, {j.orderNumber}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:justify-end">
                      <span className="tabular-nums text-paper-600">{turnaround(j.hours)}</span>
                      <span className="text-paper-600">{j.revisionCount ? `${j.revisionCount} ${j.revisionCount === 1 ? 'change' : 'changes'}` : 'No changes'}</span>
                      <span className="tabular-nums text-paper-500">Done {shortDate(j.completedAt)}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${j.onTime === null ? 'bg-paper-50 text-paper-600 ring-paper-200' : j.onTime ? 'bg-go-50 text-go-700 ring-go-100' : 'bg-stop-50 text-stop-700 ring-stop-100'}`}>{j.onTime === null ? 'No due date' : j.onTime ? 'On time' : 'Late'}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
