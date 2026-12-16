import { useEffect, useMemo, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle, TrendingUp, Target as TargetIcon } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { analyticsApi } from '../../../services/api';
import { ChartCard, RankedBars, FigureStrip } from '../../../components/ui/viz';
import { SERIES, STATUS } from '../../../components/ui/vizTokens';
import { SkeletonLoader } from '../../../components/ui/ResponsiveComponents';

/*
 * Manager pages "Team performance" and "Team targets". Both read
 * /api/analytics/team-performance, which applies the same team visibility as the
 * dashboard, so the numbers here add up to the dashboard's numbers for the period.
 */

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');
const MONEY_TARGETS = ['Revenue Target', 'Collection Target'];
const DAY = 86400000;

const PERIODS = [
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
  { key: 'quarter', label: 'This quarter' },
  { key: 'year', label: 'This year' },
];

function periodRange(key, now = new Date()) {
  const y = now.getFullYear(); const m = now.getMonth();
  switch (key) {
    case 'last': return [new Date(y, m - 1, 1), new Date(y, m, 1)];
    case 'quarter': { const q = Math.floor(m / 3) * 3; return [new Date(y, q, 1), new Date(y, q + 3, 1)]; }
    case 'year': return [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
    default: return [new Date(y, m, 1), new Date(y, m + 1, 1)];
  }
}

const periodName = (key, [from]) => {
  if (key === 'year') return String(from.getFullYear());
  if (key === 'quarter') return `Q${Math.floor(from.getMonth() / 3) + 1} ${from.getFullYear()}`;
  return from.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

function useTeamPerformance(periodKey) {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const range = useMemo(() => periodRange(periodKey), [periodKey]);
  const key = `${periodKey}:${tick}`;
  // Loading is derived: the result belongs to an older request until its key matches.
  const [result, setResult] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    let live = true;
    analyticsApi.teamPerformance({ from: range[0].toISOString(), to: range[1].toISOString() }, user?.token)
      .then((res) => {
        if (!live) return;
        if (res?.success) setResult({ key, data: res.data, error: null });
        else setResult({ key, data: null, error: res?.message || 'Could not load team numbers.' });
      })
      .catch((e) => live && setResult({ key, data: null, error: e.message || 'Could not load team numbers.' }));
    return () => { live = false; };
  }, [key, range, user?.token]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const loading = result.key !== key;
  return { loading, error: loading ? null : result.error, data: result.data, range, reload };
}

const PeriodSwitch = ({ value, onChange }) => (
  <div role="radiogroup" aria-label="Period" className="grid grid-cols-4 sm:inline-grid gap-1 p-1 rounded-xl bg-paper-100">
    {PERIODS.map((p) => (
      <button key={p.key} type="button" role="radio" aria-checked={value === p.key} onClick={() => onChange(p.key)}
        className={`px-3 py-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors ${value === p.key ? 'bg-white text-paper-900 shadow-sm' : 'text-paper-500 hover:text-paper-900'}`}>
        {p.label}
      </button>
    ))}
  </div>
);

const Header = ({ title, sub, period, setPeriod, onRefresh, loading }) => (
  <div className="space-y-4">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[26px] sm:text-[32px] font-semibold text-paper-900 leading-tight">{title}</h1>
        <p className="text-sm text-paper-500 mt-1">{sub}</p>
      </div>
      <button type="button" onClick={onRefresh} aria-label="Refresh"
        className="btn-icon-sm shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-paper-200 bg-white text-sm font-medium text-paper-700 hover:bg-paper-50">
        <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
      </button>
    </div>
    <PeriodSwitch value={period} onChange={setPeriod} />
  </div>
);

const ErrorBox = ({ message, onRetry }) => (
  <div className="flex items-center justify-between gap-3 p-4 rounded-2xl border border-stop-200 bg-stop-50 text-sm text-stop-700">
    <span className="flex items-center gap-2"><XCircle className="h-4 w-4 shrink-0" />{message}</span>
    <button type="button" onClick={onRetry} className="font-medium underline underline-offset-2">Try again</button>
  </div>
);

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);

// ── Team performance ───────────────────────────────────────────────────────────────
export const TeamPerformance = () => {
  const [period, setPeriod] = useState('month');
  const { loading, error, data, range, reload } = useTeamPerformance(period);
  const people = useMemo(() => data?.people || [], [data]);
  const money = data?.canOrders;

  const totals = useMemo(() => people.reduce((t, p) => ({
    revenue: t.revenue + (p.revenue || 0), due: t.due + (p.due || 0), orders: t.orders + p.orders,
    prospects: t.prospects + p.prospects, won: t.won + p.won, appointments: t.appointments + p.appointments, met: t.met + p.met,
  }), { revenue: 0, due: 0, orders: 0, prospects: 0, won: 0, appointments: 0, met: 0 }), [people]);

  const sorted = useMemo(() => [...people].sort((a, b) => (b.revenue || 0) - (a.revenue || 0) || b.won - a.won || a.name.localeCompare(b.name)), [people]);
  const active = sorted.filter((p) => p.orders || p.prospects || p.appointments);

  return (
    <div className="space-y-6">
      <Header title="Team performance" period={period} setPeriod={setPeriod} onRefresh={reload} loading={loading}
        sub={`What each person on your team sold and worked on in ${periodName(period, range)}.`} />

      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonLoader /> : (
        <>
          <FigureStrip items={[
            money
              ? { label: 'Team revenue', value: inr.format(totals.revenue), note: `${num.format(totals.orders)} orders, ${inr.format(totals.due)} still to collect` }
              : { label: 'Orders', value: num.format(totals.orders) },
            { label: 'Prospects won', value: num.format(totals.won), note: `of ${num.format(totals.prospects)} new prospects` },
            { label: 'Appointments met', value: num.format(totals.met), note: `of ${num.format(totals.appointments)} booked` },
            { label: 'People active', value: `${active.length} of ${people.length}`, note: 'with any orders, prospects or appointments' },
          ]} />

          <div className="grid gap-4 lg:grid-cols-2">
            {money && (
              <ChartCard title="Revenue by person" subtitle="Order value, cancelled orders excluded">
                <RankedBars format={inr.format} empty="No orders from your team in this period."
                  rows={sorted.map((p) => ({ key: p.id, label: p.name, value: p.revenue || 0, sub: `${p.orders} orders` }))} />
              </ChartCard>
            )}
            <ChartCard title="Prospects won by person" subtitle="Won out of the prospects each person added">
              <RankedBars color={SERIES[2]} empty="No prospects added in this period."
                rows={[...people].sort((a, b) => b.won - a.won || b.prospects - a.prospects)
                  .map((p) => ({ key: p.id, label: p.name, value: p.won, display: num.format(p.won), sub: `of ${p.prospects}` }))} />
            </ChartCard>
            {!money && (
              <ChartCard title="Appointments met by person" subtitle="Met out of booked">
                <RankedBars color={SERIES[1]} empty="No appointments in this period."
                  rows={[...people].sort((a, b) => b.met - a.met).map((p) => ({ key: p.id, label: p.name, value: p.met, sub: `of ${p.appointments}` }))} />
              </ChartCard>
            )}
          </div>

          <ChartCard title="Everyone's numbers" subtitle="Sorted by revenue">
            {people.length === 0 ? (
              <p className="text-sm text-paper-500 py-6 text-center">No one is on your team yet. Add people to a team in Operations, Teams.</p>
            ) : (
              <div className="-mx-4 sm:-mx-5 overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-y border-paper-200 bg-paper-50 text-left text-xs">
                      <th className="px-4 sm:px-5 py-2.5">Person</th>
                      <th className="px-3 py-2.5 text-right">Orders</th>
                      {money && <th className="px-3 py-2.5 text-right">Revenue</th>}
                      {money && <th className="px-3 py-2.5 text-right">Still to collect</th>}
                      <th className="px-3 py-2.5 text-right">Prospects</th>
                      <th className="px-3 py-2.5 text-right">Won</th>
                      <th className="px-3 py-2.5 text-right">Win rate</th>
                      <th className="px-4 sm:px-5 py-2.5 text-right">Appointments met</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-paper-100">
                    {sorted.map((p) => {
                      const rate = pct(p.won, p.prospects);
                      return (
                        <tr key={p.id} className="hover:bg-paper-50">
                          <td className="px-4 sm:px-5 py-3">
                            <div className="font-medium text-paper-900">{p.name}</div>
                            <div className="text-xs text-paper-500">{p.role.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</div>
                          </td>
                          <td className="px-3 py-3 text-right">{num.format(p.orders)}</td>
                          {money && <td className="px-3 py-3 text-right font-medium text-paper-900">{inr.format(p.revenue)}</td>}
                          {money && <td className="px-3 py-3 text-right text-paper-600">{inr.format(p.due)}</td>}
                          <td className="px-3 py-3 text-right">{num.format(p.prospects)}</td>
                          <td className="px-3 py-3 text-right">{num.format(p.won)}</td>
                          <td className="px-3 py-3 text-right">{rate == null ? '—' : `${rate}%`}</td>
                          <td className="px-4 sm:px-5 py-3 text-right">{num.format(p.met)} of {num.format(p.appointments)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </ChartCard>
        </>
      )}
    </div>
  );
};

// ── Team targets ───────────────────────────────────────────────────────────────────
function paceOf(t, now = Date.now()) {
  const start = new Date(t.startDate).getTime(); const end = new Date(t.endDate).getTime();
  const elapsed = Math.min(1, Math.max(0, (now - start) / Math.max(DAY, end - start)));
  const done = t.targetValue > 0 ? t.achievedValue / t.targetValue : 0;
  const daysLeft = Math.max(0, Math.ceil((end - now) / DAY));
  let state;
  if (done >= 1) state = 'achieved';
  else if (now > end) state = 'missed';
  else if (done + 0.05 >= elapsed) state = 'onpace';
  else state = 'behind';
  return { elapsed, done, daysLeft, state };
}

const STATE = {
  achieved: { label: 'Achieved', icon: CheckCircle2, color: STATUS.good, chip: 'bg-go-50 text-go-700' },
  onpace: { label: 'On pace', icon: TrendingUp, color: SERIES[0], chip: 'bg-ink-50 text-ink-700' },
  behind: { label: 'Behind pace', icon: AlertTriangle, color: STATUS.warning, chip: 'bg-gold-50 text-gold-800' },
  missed: { label: 'Missed', icon: XCircle, color: STATUS.critical, chip: 'bg-stop-50 text-stop-700' },
};

const TargetRow = ({ t }) => {
  const p = paceOf(t);
  const s = STATE[p.state];
  const fmt = MONEY_TARGETS.includes(t.type) ? inr.format : num.format;
  const Icon = s.icon;
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium text-paper-900 truncate">{t.employee}</div>
          <div className="text-xs text-paper-500 truncate">{t.type.replace(/ Target$/, '')}, {t.period.toLowerCase()}, {p.state === 'missed' || p.state === 'achieved' ? `ended ${new Date(t.endDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : `${p.daysLeft} days left`}</div>
        </div>
        <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${s.chip}`}>
          <Icon className="h-3.5 w-3.5" />{s.label}
        </span>
      </div>
      <div className="mt-3 relative h-2.5 rounded-full bg-paper-100" role="img"
        aria-label={`${fmt(t.achievedValue)} of ${fmt(t.targetValue)}, ${Math.round(p.done * 100)} percent; expected by today ${Math.round(p.elapsed * 100)} percent`}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, p.done * 100)}%`, background: s.color }} />
        {p.state !== 'achieved' && p.state !== 'missed' && (
          <div className="absolute -top-1 -bottom-1 w-[2px] rounded bg-paper-900" style={{ left: `calc(${p.elapsed * 100}% - 1px)` }} title="Where they should be by today" />
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3 text-sm tabular-nums">
        <span><span className="font-semibold text-paper-900">{fmt(t.achievedValue)}</span> <span className="text-paper-500">of {fmt(t.targetValue)}</span></span>
        <span className="font-semibold text-paper-900">{Math.round(p.done * 100)}%</span>
      </div>
    </li>
  );
};

export const TeamTargets = () => {
  const { user } = useAuth();
  const [period, setPeriod] = useState('month');
  const { loading, error, data, range, reload } = useTeamPerformance(period);
  const targets = useMemo(() => (data?.targets || []).map((t) => ({ ...t, _p: paceOf(t) })), [data]);
  const count = (st) => targets.filter((t) => t._p.state === st).length;
  const order = { behind: 0, missed: 1, onpace: 2, achieved: 3 };
  const sorted = [...targets].sort((a, b) => order[a._p.state] - order[b._p.state] || a._p.done - b._p.done);
  const canAssign = ['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'BRANCH_HEAD', 'OPERATION_MANAGER'].includes(user?.role);

  return (
    <div className="space-y-6">
      <Header title="Team targets" period={period} setPeriod={setPeriod} onRefresh={reload} loading={loading}
        sub={`Targets running in ${periodName(period, range)}, people furthest behind first.`} />

      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonLoader /> : targets.length === 0 ? (
        <div className="flex flex-col items-center text-center gap-3 p-10 rounded-2xl border border-dashed border-paper-300 bg-white">
          <TargetIcon className="h-8 w-8 text-paper-400" />
          <div>
            <p className="font-medium text-paper-900">No targets set for this period</p>
            <p className="text-sm text-paper-500 mt-1">Targets assigned to your team will show their progress here.</p>
          </div>
          {canAssign && <Link to="/operations/targets" className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-ink-600 text-white text-sm font-medium hover:bg-ink-700">Assign targets</Link>}
        </div>
      ) : (
        <>
          <FigureStrip items={[
            { label: 'Targets', value: num.format(targets.length), note: `${new Set(targets.map((t) => t.employeeId)).size} people` },
            { label: 'Achieved', value: num.format(count('achieved')), icon: CheckCircle2 },
            { label: 'On pace', value: num.format(count('onpace')), icon: TrendingUp },
            { label: 'Behind or missed', value: num.format(count('behind') + count('missed')), icon: AlertTriangle },
          ]} />
          <ChartCard title="Progress against target"
            subtitle="The dark tick marks where each person should be by today if they keep an even pace.">
            <ul className="divide-y divide-paper-100">
              {sorted.map((t) => <TargetRow key={t.id} t={t} />)}
            </ul>
          </ChartCard>
        </>
      )}
    </div>
  );
};
