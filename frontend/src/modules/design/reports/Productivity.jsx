// Designer productivity: work started and finished day by day, with a breakdown and a download.
import { useMemo, useState } from 'react';
import { Download, Inbox, PlayCircle, CheckCircle2, RotateCcw, BarChart3 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { designReportApi } from '../../../services/api';
import PeriodPicker from '../../performance/pages/PeriodPicker';
import { monthKey, MONTHS_SHORT } from '../../performance/pages/perfFormat';
import { downloadCsv, PRIORITY_ORDER, PRIORITY_DOT } from './designFormat';
import { PageHeader, DesignerPicker, Card, Empty, LoadError, Skeleton } from './ReportKit';
import useReport from './useReport';

const toParams = (p, designer) => ({
  ...(p.kind === 'year' ? { year: p.year } : p.kind === 'custom' ? { from: p.from, to: p.to } : { month: p.month }),
  ...(designer ? { designer } : {}),
});

// Series drawn in the chart. Colours from the brand scales; text stays in text colours.
const SERIES = [
  { key: 'started', label: 'Started', color: '#D98A12' },
  { key: 'completed', label: 'Finished', color: '#2559A7' },
];

const TILES = [
  { key: 'assigned', label: 'New jobs', icon: Inbox, note: 'assigned to you' },
  { key: 'started', label: 'Started', icon: PlayCircle, note: 'moved to designing' },
  { key: 'completed', label: 'Finished', icon: CheckCircle2, note: 'marked done' },
  { key: 'revisions', label: 'Changes asked', icon: RotateCcw, note: 'sent back by clients' },
];

const dayName = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

// A year has too many days for one bar each, so it is shown month by month.
function buckets(days, unit) {
  if (unit !== 'year') return days.map((d) => ({ ...d, label: String(Number(d.key.slice(8))), title: dayName(d.key) }));
  const months = {};
  for (const d of days) {
    const k = d.key.slice(0, 7);
    if (!months[k]) months[k] = { key: k, label: MONTHS_SHORT[Number(k.slice(5)) - 1], title: `${MONTHS_SHORT[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`, assigned: 0, started: 0, completed: 0, revisions: 0 };
    ['assigned', 'started', 'completed', 'revisions'].forEach((f) => { months[k][f] += d[f]; });
  }
  return Object.values(months);
}

function DailyChart({ rows }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...rows.flatMap((r) => SERIES.map((s) => r[s.key])));
  const W = 1000;
  const H = 220;
  const step = W / rows.length;
  const barW = Math.max(2, Math.min(14, step / 2 - 2));
  const y = (v) => H - (v / max) * (H - 12);
  const labelEvery = rows.length > 16 ? Math.ceil(rows.length / 10) : 1;
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-paper-600" aria-hidden="true">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>
        ))}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-[240px] w-full" preserveAspectRatio="none" role="img" aria-label="Designs started and finished over time. The table below has the same numbers.">
          {ticks.map((t) => (
            <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} stroke="#EFF1F6" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {rows.map((r, i) => {
            const cx = i * step + step / 2;
            return (
              <g key={r.key}>
                {SERIES.map((s, si) => {
                  const v = r[s.key];
                  const x = cx + (si === 0 ? -barW - 1 : 1);
                  const top = y(v);
                  return v > 0 ? <rect key={s.key} x={x} y={top} width={barW} height={H - top} rx={Math.min(4, barW / 2)} fill={s.color} opacity={hover == null || hover === i ? 1 : 0.35} /> : null;
                })}
                <rect x={i * step} y="0" width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={-1} />
              </g>
            );
          })}
          <line x1="0" x2={W} y1={H} y2={H} stroke="#CBD0DD" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Day labels as HTML so they do not stretch with the chart */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex text-[11px] tabular-nums text-paper-400">
          {rows.map((r, i) => <span key={r.key} className="text-center" style={{ width: `${100 / rows.length}%` }}>{i % labelEvery === 0 ? r.label : ''}</span>)}
        </div>
        <div className="pointer-events-none absolute left-0 top-0 flex h-[220px] flex-col justify-between text-[11px] tabular-nums text-paper-400" aria-hidden="true">
          <span>{max}</span><span />
        </div>
        {hover != null && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-44 -translate-x-1/2 rounded-xl border border-paper-200 bg-white p-3 text-xs shadow-[0_12px_32px_-12px_rgba(32,35,90,0.35)]"
            style={{ left: `${Math.min(88, Math.max(12, ((hover + 0.5) / rows.length) * 100))}%` }}
          >
            <p className="mb-1.5 font-semibold text-ink-950">{rows[hover].title}</p>
            {[...SERIES, { key: 'assigned', label: 'New jobs' }, { key: 'revisions', label: 'Changes asked' }].map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-3 text-paper-600">
                <span className="flex items-center gap-1.5">{s.color && <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />}{s.label}</span>
                <span className="font-semibold tabular-nums text-ink-950">{rows[hover][s.key]}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Breakdown({ title, items, total }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold text-ink-950">{title}</h3>
      <ul className="space-y-2.5">
        {items.map((it) => (
          <li key={it.label} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-3 text-sm">
            <span className="flex items-center gap-2 text-paper-600">{it.dot && <span className={`h-2 w-2 rounded-full ${it.dot}`} />}{it.label}</span>
            <span className="h-2 overflow-hidden rounded-full bg-paper-100"><span className="block h-full rounded-full bg-ink-600" style={{ width: `${total ? (it.value / total) * 100 : 0}%` }} /></span>
            <span className="text-right font-semibold tabular-nums text-ink-950">{it.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Productivity() {
  const { user } = useAuth();
  const isDesigner = user?.role === 'DESIGNER';
  const [period, setPeriod] = useState({ kind: 'month', month: monthKey() });
  const [designer, setDesigner] = useState('');
  const params = toParams(period, designer);
  const state = useReport(() => designReportApi.stats(params, user.token), JSON.stringify(params));
  const d = state.data;
  const rows = useMemo(() => (d ? buckets(d.days, d.period.unit) : []), [d]);
  const label = d?.period?.label || '';
  const busy = rows.filter((r) => r.started || r.completed);
  const best = busy.reduce((a, r) => (!a || r.completed > a.completed ? r : a), null);
  const unitWord = d?.period?.unit === 'year' ? 'month' : 'day';

  const exportCsv = () => downloadCsv(
    `design-productivity-${d.period.from}-to-${d.period.to}.csv`,
    [unitWord === 'month' ? 'Month' : 'Date', 'New jobs', 'Started', 'Finished', 'Changes asked'],
    rows.map((r) => [r.title, r.assigned, r.started, r.completed, r.revisions]),
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Productivity"
        subtitle={isDesigner ? 'Your design work, day by day.' : 'Design work, day by day. Pick a designer to see one person.'}
      >
        {!isDesigner && <DesignerPicker token={user.token} value={designer} onChange={setDesigner} />}
        <PeriodPicker value={period} onChange={setPeriod} />
      </PageHeader>

      {state.error && <LoadError message={state.error} onRetry={state.retry} />}
      {!d && state.loading && <Skeleton rows={3} />}

      {d && (
        <div className={`space-y-6 transition-opacity ${state.loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TILES.map((t) => (
              <div key={t.key} className="rounded-2xl border border-paper-200 bg-white p-4 sm:p-5">
                <p className="flex items-center gap-2 text-sm text-paper-500"><t.icon className="h-4 w-4" aria-hidden="true" />{t.label}</p>
                <p className="mt-2 text-3xl font-bold tabular-nums text-ink-950">{d.summary[t.key]}</p>
                <p className="mt-0.5 text-xs text-paper-400">{t.note}</p>
              </div>
            ))}
          </div>

          <Card
            title={`Started and finished, ${label}`}
            aside={best && best.completed ? `Best ${unitWord}: ${best.title}, ${best.completed} finished` : null}
          >
            {busy.length === 0
              ? <Empty icon={BarChart3} title={`No design work recorded ${label}`} text="When designs are started or finished, each day shows here." />
              : <DailyChart rows={rows} />}
          </Card>

          <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
            <Card title="What was finished" aside={`${d.summary.completed} in all`}>
              <div className="space-y-6">
                <Breakdown
                  title="By priority"
                  total={d.summary.completed}
                  items={PRIORITY_ORDER.map((p) => ({ label: p, value: d.completedByPriority[p] || 0, dot: PRIORITY_DOT[p] }))}
                />
                <Breakdown
                  title="By kind of job"
                  total={d.summary.completed}
                  items={[
                    { label: 'Designed by us', value: d.completedByType.DESIGN_CREATED || 0 },
                    { label: "Client's own file", value: d.completedByType.CLIENT_UPLOADED || 0 },
                  ]}
                />
              </div>
            </Card>

            <Card
              title={unitWord === 'month' ? 'Month by month' : 'Day by day'}
              aside={(
                <button type="button" onClick={exportCsv} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50">
                  <Download className="h-4 w-4" aria-hidden="true" /> Download
                </button>
              )}
              className="overflow-hidden"
            >
              <div className="-mx-5 -mb-5 max-h-[420px] overflow-auto">
                <table className="w-full text-sm" data-keep-table>
                  <thead className="sticky top-0 z-[1] bg-paper-50 text-left text-xs text-paper-500">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 sm:px-5 font-semibold">{unitWord === 'month' ? 'Month' : 'Date'}</th>
                      <th scope="col" className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">New</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Started</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Finished</th>
                      <th scope="col" className="px-3 py-2.5 sm:px-5 text-right font-semibold">Changes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-paper-100">
                    {(busy.length ? busy : rows).slice().reverse().map((r) => (
                      <tr key={r.key}>
                        <th scope="row" className="whitespace-nowrap px-3 py-2.5 sm:px-5 text-left font-medium text-ink-950">{r.title}</th>
                        <td className="hidden px-3 py-2.5 text-right tabular-nums text-paper-600 sm:table-cell">{r.assigned}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-paper-600">{r.started}</td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-ink-950">{r.completed}</td>
                        <td className="px-3 py-2.5 sm:px-5 text-right tabular-nums text-paper-600">{r.revisions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {busy.length > 0 && busy.length < rows.length && (
                  <p className="border-t border-paper-100 px-3 py-2.5 sm:px-5 text-xs text-paper-400">{unitWord === 'month' ? 'Months' : 'Days'} with no design work are left out. The download has every {unitWord}.</p>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
