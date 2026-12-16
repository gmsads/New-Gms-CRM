import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ShieldCheck, IndianRupee, ClipboardCheck, CalendarX, Truck, ArrowUpRight, ArrowDownRight, Sunrise } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import DatePicker from '../../../components/ui/DatePicker';
import { LOGO_GRADIENT, LOGO, STATUS } from '../../../components/ui/brand';
import { formatINRConcise } from '../../../utils/numberFormatters';
import { dashLink } from '../../../utils/dashLink';
import { todayKey } from '../../attendance/attendanceFormat';
import { ROLE_LABEL } from '../../performance/pages/perfFormat';

// Owner's Daily Report: the one screen an owner opens every morning.
// Money first, then what needs a decision, then how the team did and who is in.

const inr = (n) => formatINRConcise(n || 0);
const num = (n) => (n || 0).toLocaleString('en-IN');
const dayName = (key, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', opts);
// One IST calendar day, for links into list pages.
const dayRange = (key) => ({ from: new Date(`${key}T00:00:00+05:30`), to: new Date(new Date(`${key}T00:00:00+05:30`).getTime() + 86400000 - 1) });

function Change({ now, before, label }) {
  if (!before && !now) return <span className="text-xs text-paper-400">Nothing {label}</span>;
  if (!before) return <span className="text-xs font-semibold text-go-700">Up from nothing {label}</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${up ? 'text-go-700' : 'text-stop-700'}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />{Math.abs(pct)}% <span className="font-normal text-paper-500 ml-1">vs {label}</span>
    </span>
  );
}

// Achieved against the share of the target the calendar says should be done by now.
function PaceBar({ achieved, target, expected }) {
  if (!target) return <div className="text-xs text-paper-400">No revenue target set</div>;
  const max = Math.max(target, achieved);
  const pct = expected ? Math.round((achieved / expected) * 100) : 0;
  const color = pct >= 100 ? STATUS.good : pct >= 80 ? STATUS.warning : STATUS.bad;
  return (
    <div>
      <div className="relative h-2.5 rounded-full bg-paper-100" role="img" aria-label={`${inr(achieved)} of ${inr(target)}; ${inr(expected)} expected by now`}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (achieved / max) * 100)}%`, background: color }} />
        <span className="absolute -top-1 -bottom-1 w-0.5 rounded bg-ink-900" style={{ left: `${Math.min(100, (expected / max) * 100)}%` }} title="Where you should be today" />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-paper-500"><span>{pct}% of pace</span><span>Target {inr(target)}</span></div>
    </div>
  );
}

function MoneyTile({ label, value, children, accent }) {
  return (
    <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 flex flex-col gap-2 min-w-0">
      <div className="flex items-center gap-2 text-sm text-paper-600"><span className="h-2 w-2 rounded-full" style={{ background: accent }} />{label}</div>
      <div className="font-display text-3xl font-bold tabular-nums text-ink-950 truncate">{value}</div>
      {children}
    </div>
  );
}

const DECISIONS = [
  { key: 'advanceApprovals', label: 'Advance approvals', to: '/approvals/advance-payments', icon: ShieldCheck },
  { key: 'paymentsToVerify', label: 'Payments to check', to: '/approvals/payment-verification', icon: IndianRupee },
  { key: 'ordersToVerify', label: 'Orders to verify', to: '/approvals/order-verification', icon: ClipboardCheck },
  { key: 'leaveRequests', label: 'Leave requests', to: '/hr/leave', icon: CalendarX },
  { key: 'lateDeliveries', label: 'Delayed deliveries', to: dashLink('/orders', null, { late: 'true', label: 'Delayed orders' }), icon: Truck },
];

const ATT = {
  ON_TIME: ['On time', 'bg-go-50 text-go-700 ring-go-200'],
  LATE: ['Late', 'bg-gold-50 text-gold-700 ring-gold-200'],
  LEAVE: ['On leave', 'bg-ink-50 text-ink-700 ring-ink-200'],
  ABSENT: ['Absent', 'bg-stop-50 text-stop-700 ring-stop-200'],
  NOT_IN: ['Not in', 'bg-paper-100 text-paper-600 ring-paper-200'],
};
const AttChip = ({ s }) => { const [t, c] = ATT[s] || ATT.NOT_IN; return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${c}`}>{t}</span>; };

function Trend({ rows }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.sales, r.collected]));
  return (
    <div>
      <div className="flex items-center gap-4 text-xs text-paper-600 mb-3">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: LOGO.indigo }} />Sales booked</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: '#1A9E8F' }} />Cash received</span>
      </div>
      <div className="grid grid-cols-7 gap-2 items-end h-40">
        {rows.map((r, i) => (
          <div key={r.date} className="group relative flex h-full flex-col justify-end" tabIndex={0} aria-label={`${dayName(r.date, { weekday: 'short', day: 'numeric' })}: sales ${inr(r.sales)}, received ${inr(r.collected)}`}>
            <div className="flex items-end justify-center gap-[2px] h-full">
              <span className="w-1/2 max-w-[14px] rounded-t" style={{ height: `${(r.sales / max) * 100}%`, minHeight: r.sales ? 3 : 0, background: LOGO.indigo, opacity: i === rows.length - 1 ? 1 : 0.75 }} />
              <span className="w-1/2 max-w-[14px] rounded-t" style={{ height: `${(r.collected / max) * 100}%`, minHeight: r.collected ? 3 : 0, background: '#1A9E8F', opacity: i === rows.length - 1 ? 1 : 0.75 }} />
            </div>
            <div className={`mt-1.5 text-center text-[11px] ${i === rows.length - 1 ? 'font-semibold text-ink-900' : 'text-paper-500'}`}>{dayName(r.date, { weekday: 'short' })}</div>
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink-950 px-2.5 py-1.5 text-[11px] text-white shadow-lg group-hover:block group-focus:block">
              <div className="font-semibold">{dayName(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
              <div>Sales {inr(r.sales)} ({r.orders} orders)</div>
              <div>Received {inr(r.collected)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function OwnerDailyReport() {
  const { user } = useAuth();
  const token = user?.token;
  const [date, setDate] = useState(todayKey);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    api.get(`/analytics/owner-daily?date=${date}`, token)
      .then((r) => { if (live) { setData(r.data); setError(''); } })
      .catch((e) => { if (live) setError(e.message || 'Could not load the report.'); });
    return () => { live = false; };
  }, [token, date, reload]);

  // Today keeps itself fresh while the page is open.
  useEffect(() => {
    if (!data?.isToday) return undefined;
    const t = setInterval(() => setReload((n) => n + 1), 120000);
    return () => clearInterval(t);
  }, [data?.isToday]);

  const m = data?.money;
  const p = data?.pipeline;
  const d = data?.decisions;
  const a = data?.attendance;
  const day = data ? dayRange(data.date) : null;
  const vs = data?.isToday ? 'yesterday' : 'day before';
  const decisionsTotal = d ? DECISIONS.reduce((s, x) => s + (x.key === 'lateDeliveries' ? d.lateDeliveries.count : d[x.key]), 0) : 0;
  const working = data ? data.team.filter((t) => t.active).length : 0;
  const expected = a ? a.total - a.leave : 0;

  const steps = p ? [
    { label: 'New leads', value: num(p.leads), note: null },
    { label: 'Calls made', value: num(p.calls.total), note: `${num(p.calls.connected)} connected, ${num(p.calls.talkMinutes)} min talk` },
    { label: 'New prospects', value: num(p.prospects.count), note: `${num(p.prospects.hot)} hot` },
    { label: 'Meetings', value: num(p.appointments.total), note: `${num(p.appointments.met)} met, ${num(p.appointments.won)} won, ${num(p.appointments.cancelled)} cancelled` },
    { label: 'Quotations sent', value: num(p.quotations.count), note: inr(p.quotations.value) },
    { label: 'Orders', value: num(p.orders.count), note: inr(p.orders.value) },
  ] : [];

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><Sunrise className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">Owner's daily report</h1>
            <p className="text-sm text-paper-500">{data ? `${dayName(data.date)}${data.isToday ? ', so far today' : ''}` : 'Money, decisions, team and attendance for one day'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DatePicker value={date} onChange={(v) => v && setDate(v)} max={todayKey()} className="w-44" />
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}
      {!data && !error && <div className="space-y-4"><div className="h-40 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-24 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-96 rounded-3xl bg-paper-100 animate-pulse" /></div>}

      {data && (
        <>
          {/* Money: what came in, what was sold, where the month stands, what is owed */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Money">
            <MoneyTile label="Sales booked" value={inr(m.booked.value)} accent={LOGO.indigo}>
              <div className="text-sm text-paper-600">{num(m.booked.count)} orders</div>
              <Change now={m.booked.value} before={m.bookedPrev.value} label={vs} />
            </MoneyTile>
            <MoneyTile label="Cash received" value={inr(m.collected.amount)} accent="#1A9E8F">
              <div className="text-sm text-paper-600">{num(m.collected.count)} payments, {inr(m.collected.verified)} checked</div>
              <Change now={m.collected.amount} before={m.collectedPrev.amount} label={vs} />
            </MoneyTile>
            <MoneyTile label={`Month so far (day ${m.month.dayOfMonth} of ${m.month.daysInMonth})`} value={inr(m.month.sales)} accent={LOGO.azure}>
              <div className="text-sm text-paper-600">{num(m.month.orders)} orders, {inr(m.month.collected)} received</div>
              <PaceBar achieved={m.month.sales} target={m.month.target} expected={m.month.expected} />
            </MoneyTile>
            <MoneyTile label="Money owed to you" value={inr(m.owed.amount)} accent={STATUS.bad}>
              <div className="text-sm text-paper-600">{num(m.owed.orders)} orders unpaid</div>
              {m.owed.over60 > 0
                ? <Link to={dashLink('/orders', null, { owed: 'true', label: 'Unpaid orders' })} className="text-xs font-semibold text-stop-700 hover:underline">{inr(m.owed.over60)} is over 60 days old</Link>
                : <span className="text-xs text-paper-500">Nothing over 60 days old</span>}
            </MoneyTile>
          </section>

          {/* Waiting on you: live counts, each opens the list it counts */}
          <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="dec-h">
            <div className="flex items-baseline justify-between mb-3">
              <h2 id="dec-h" className="font-display text-lg font-bold text-ink-950">Waiting on you</h2>
              <span className="text-xs text-paper-500">{decisionsTotal ? 'As of now' : 'All clear right now'}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {DECISIONS.map(({ key, label, to, icon: Icon }) => {
                const n = key === 'lateDeliveries' ? d.lateDeliveries.count : d[key];
                return (
                  <Link key={key} to={to} className={`rounded-2xl p-3.5 ring-1 transition hover:bg-paper-50 ${n ? 'ring-gold-200 bg-gold-50/40' : 'ring-paper-200'}`}>
                    <div className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</div>
                    <div className={`font-display text-2xl font-bold tabular-nums mt-1 ${n ? 'text-ink-950' : 'text-paper-400'}`}>{num(n)}</div>
                  </Link>
                );
              })}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-5">
            {/* Sales activity, lead to order */}
            <section className="lg:col-span-3 rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="act-h">
              <h2 id="act-h" className="font-display text-lg font-bold text-ink-950 mb-4">Sales activity</h2>
              <ol className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-5">
                {steps.map((s) => (
                  <li key={s.label} className="border-l-2 pl-3" style={{ borderColor: LOGO.royal }}>
                    <div className="text-xs text-paper-600">{s.label}</div>
                    <div className="font-display text-2xl font-bold tabular-nums text-ink-950">{s.value}</div>
                    {s.note && <div className="text-xs text-paper-500">{s.note}</div>}
                  </li>
                ))}
              </ol>
              {m.byMethod.length > 0 && (
                <div className="mt-5 pt-4 border-t border-paper-100">
                  <div className="text-xs text-paper-600 mb-2">How money came in</div>
                  <div className="flex flex-wrap gap-2">
                    {m.byMethod.map((x) => <span key={x.method} className="rounded-full bg-paper-50 ring-1 ring-paper-200 px-2.5 py-1 text-xs text-ink-800"><b className="font-semibold">{x.method}</b> {inr(x.amount)}</span>)}
                  </div>
                </div>
              )}
            </section>

            <section className="lg:col-span-2 rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="trend-h">
              <h2 id="trend-h" className="font-display text-lg font-bold text-ink-950 mb-3">Last 7 days</h2>
              <Trend rows={data.trend} />
            </section>
          </div>

          {/* The team, best day first */}
          <section className="rounded-3xl bg-white ring-1 ring-paper-200" aria-labelledby="team-h">
            <div className="flex items-baseline justify-between p-5 pb-3">
              <h2 id="team-h" className="font-display text-lg font-bold text-ink-950">Sales team</h2>
              <span className="text-xs text-paper-500">{working} of {data.team.length} did sales work</span>
            </div>
            {data.team.length === 0 ? <p className="px-5 pb-5 text-sm text-paper-500">No sales staff yet. Add employees under HR to see them here.</p> : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-paper-500 border-y border-paper-100">
                      <th className="px-5 py-2 font-medium">Person</th><th className="px-3 py-2 font-medium">Today</th>
                      <th className="px-3 py-2 font-medium text-right">Calls</th><th className="px-3 py-2 font-medium text-right">Meetings</th>
                      <th className="px-3 py-2 font-medium text-right">Quotes</th><th className="px-3 py-2 font-medium text-right">Orders</th>
                      <th className="px-3 py-2 font-medium text-right">Sales</th><th className="px-3 py-2 font-medium text-right">Cash</th>
                      <th className="px-5 py-2 font-medium w-48">Month pace</th>
                    </tr></thead>
                    <tbody>
                      {data.team.map((t) => (
                        <tr key={t.id} className={`border-b border-paper-100 last:border-0 ${t.active ? '' : 'text-paper-400'}`}>
                          <td className="px-5 py-3"><div className={`font-semibold ${t.active ? 'text-ink-950' : 'text-paper-500'}`}>{t.name}</div><div className="text-xs text-paper-500">{ROLE_LABEL(t.role)}</div></td>
                          <td className="px-3 py-3"><AttChip s={t.attendance} /></td>
                          <td className="px-3 py-3 text-right tabular-nums">{t.calls}{t.calls ? <span className="text-xs text-paper-400"> /{t.connected}</span> : null}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{t.appointments}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{t.quotations}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{t.orders}</td>
                          <td className="px-3 py-3 text-right tabular-nums font-semibold">{t.value ? inr(t.value) : '–'}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{t.collected ? inr(t.collected) : '–'}</td>
                          <td className="px-5 py-3">{t.pace ? <PaceBar achieved={t.pace.achieved} target={t.pace.target} expected={t.pace.expected} /> : <span className="text-xs text-paper-400">No target</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="md:hidden divide-y divide-paper-100">
                  {data.team.map((t) => (
                    <li key={t.id} className="px-5 py-4 space-y-2">
                      <div className="flex items-center justify-between gap-2"><div className="font-semibold text-ink-950 truncate">{t.name}</div><AttChip s={t.attendance} /></div>
                      <div className="grid grid-cols-4 gap-2 text-center text-xs text-paper-500">
                        {[['Calls', t.calls], ['Meetings', t.appointments], ['Orders', t.orders], ['Sales', t.value ? inr(t.value) : '–']].map(([k, v]) => <div key={k}><div className="font-semibold text-sm text-ink-900 tabular-nums">{v}</div>{k}</div>)}
                      </div>
                      {t.pace && <PaceBar achieved={t.pace.achieved} target={t.pace.target} expected={t.pace.expected} />}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="att-h">
              <div className="flex items-baseline justify-between mb-3">
                <h2 id="att-h" className="font-display text-lg font-bold text-ink-950">Who is in</h2>
                <Link to="/attendance" className="text-xs font-semibold text-ink-700 hover:underline">Attendance board</Link>
              </div>
              <div className="font-display text-3xl font-bold tabular-nums text-ink-950">{a.present}<span className="text-lg text-paper-400 font-semibold"> / {expected} expected</span></div>
              <div className="mt-1 text-sm text-paper-600">{a.late} late, {a.leave} on leave, {a.field} in the field</div>
              <div className="mt-4 grid sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-stop-700 mb-1.5">{data.isToday ? 'Not in yet' : 'Absent'} ({a.absentList.length})</div>
                  <ul className="space-y-1 text-sm max-h-48 overflow-y-auto">{a.absentList.length ? a.absentList.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="truncate text-ink-900">{x.name}</span><span className="text-xs text-paper-400 shrink-0">{ROLE_LABEL(x.role)}</span></li>) : <li className="text-paper-400">Everyone is in</li>}</ul>
                </div>
                <div>
                  <div className="text-xs font-semibold text-gold-700 mb-1.5">Late ({a.lateList.length})</div>
                  <ul className="space-y-1 text-sm max-h-48 overflow-y-auto">{a.lateList.length ? a.lateList.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="truncate text-ink-900">{x.name}</span><span className="text-xs text-paper-500 shrink-0 tabular-nums">{x.minutes} min</span></li>) : <li className="text-paper-400">Nobody late</li>}</ul>
                </div>
              </div>
            </section>

            <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="top-h">
              <div className="flex items-baseline justify-between mb-3">
                <h2 id="top-h" className="font-display text-lg font-bold text-ink-950">Biggest orders</h2>
                {data.topOrders.length > 0 && <Link to={dashLink('/orders', { ...day, label: dayName(data.date, { day: 'numeric', month: 'short' }) }, { live: 'true' })} className="text-xs font-semibold text-ink-700 hover:underline">All orders that day</Link>}
              </div>
              {data.topOrders.length === 0 ? <p className="text-sm text-paper-500">No orders booked on this day.</p> : (
                <ul className="divide-y divide-paper-100">
                  {data.topOrders.map((o) => (
                    <li key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0"><div className="font-semibold text-ink-950 truncate">{o.client}</div><div className="text-xs text-paper-500 truncate">{o.orderNumber || 'Order'} by {o.by}</div></div>
                      <div className="text-right shrink-0"><div className="font-semibold tabular-nums text-ink-950">{inr(o.value)}</div><div className={`text-xs tabular-nums ${o.due ? 'text-stop-700' : 'text-go-700'}`}>{o.due ? `${inr(o.due)} due` : 'Paid'}</div></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
