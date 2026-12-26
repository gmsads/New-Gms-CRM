import { useState, useEffect, useMemo, useRef } from 'react';
import DrillCalendar from '../components/ui/DrillCalendar';
import { FIRST_YEAR } from '../utils/years';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { analyticsApi, targetApi, approvalApi, paymentApi } from '../services/api';
import { formatINRConcise } from '../utils/numberFormatters';
import { IndianRupee, ShoppingBag, Wallet, Hourglass, Users, CalendarCheck, Target, Inbox, ShieldCheck, Truck, ClipboardCheck, PhoneCall, Trophy } from 'lucide-react';
import { ResponsivePage, EmptyState, SkeletonLoader } from '../components/ui/ResponsiveComponents';
import { FunnelCard } from '../components/ui/dashCharts';
import {
  KpiStrip, AttentionCard, RevenueOrdersCard, PaymentCard, JobsCard, GrowthCard, TopProductsCard,
  ClientMixCard, AppointmentsCard, TopPeopleCard, ProspectsCard,
} from '../modules/admin/components/AdminCharts';
import FieldVisitsCard from '../modules/field/FieldVisitsCard';
import FieldTodayPanel from '../components/widgets/FieldTodayPanel';
import { Board, BoardHeader, BoardError, NoTeamNote, WorkCard, TeamCard, TargetsCard, NextCard } from '../components/dashboard/ManagerBoard';
import useDashScope from '../hooks/useDashScope';
import { SWITCH_ROLES, SALES_MANAGERS, greeting, salesWork, num } from '../utils/managerBoard';
import { dashLink, APPT_GROUPS, PROSPECT_STAGES, prospectGroup, AGE_NAMES } from '../utils/dashLink';

const ROLE_HOME = {
  DESIGNER: '/design',
  PRODUCTION_MANAGER: '/production/manager',
  PRODUCTION_EXEC: '/production/executive',
  SERVICE_MANAGER: '/service/manager',
  SERVICE_EXEC: '/service/executive',
};

// Team lists for sales managers, whose plain /orders, /prospects and /appointments show only their own.
const TEAM_LISTS = { '/orders': '/manager/team-orders', '/prospects': '/manager/team-prospects', '/appointments': '/manager/team-appointments', '/followups': '/manager/team-followups' };
const OLD_SERVER = 'The server does not have the Own and Team figures yet. Ask your admin to update it, then try again.';

const EMPTY_SUMMARY = { orders: [], products: [], orderTrend: [], prospects: [], appointments: [], services: [], byExec: [], years: [] };
const sumCount = (rows) => rows.reduce((s, r) => s + (r.count || 0), 0);
const countWhere = (rows, pred) => rows.reduce((s, r) => s + (pred(r) ? (r.count || 0) : 0), 0);
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONEY_TARGETS = ['Revenue Target', 'Collection Target'];
const CANCELLED = ['Cancelled', 'Canceled'];
// Who gets the "Needs your attention" card, and which counts each role may ask for
// (the same roles the sidebar uses for its approval and payment badges).
const ATTENTION_ROLES = ['ADMIN', 'MD_CEO', 'CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'ACCOUNTS'];
const APPROVAL_ROLES = ['ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const PAYMENT_ROLES = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'SALES_MANAGER', 'SR_SALES_MANAGER'];

const DAY = 86400000;
const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const dayLabel = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const monthLabel = (d) => `${monthNames[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;

/** Time buckets for the revenue chart: every year, months of a year, weeks of a month, or days/weeks/months of a custom range. */
function buildBuckets(from, to, filterType) {
  const out = [];
  if (filterType === 'all') {
    for (let y = from.getFullYear(); y < to.getFullYear(); y += 1) {
      out.push({ key: `y${y}`, label: `${y}`, full: `${y}`, from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1) });
    }
    return out;
  }
  if (filterType === 'year') {
    for (let m = 0; m < 12; m += 1) {
      const a = new Date(from.getFullYear(), m, 1);
      out.push({ key: `m${m}`, label: monthNames[m].slice(0, 3), full: monthLabel(a), from: a, to: addMonths(a, 1) });
    }
    return out;
  }
  if (filterType === 'month') {
    const y = from.getFullYear(); const m = from.getMonth();
    const last = new Date(y, m + 1, 0).getDate();
    for (let s = 1, w = 1; s <= last; s += 7, w += 1) {
      const e = Math.min(s + 6, last);
      const a = new Date(y, m, s);
      out.push({ key: `w${w}`, label: `Week ${w}`, full: `${dayLabel(a)} – ${dayLabel(new Date(y, m, e))}`, from: a, to: new Date(y, m, e + 1) });
    }
    return out;
  }
  const days = Math.max(1, Math.round((to - from) / DAY));
  if (days <= 31) {
    for (let i = 0; i < days; i += 1) {
      const a = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      out.push({ key: `d${i}`, label: `${a.getDate()}`, full: dayLabel(a), from: a, to: new Date(a.getFullYear(), a.getMonth(), a.getDate() + 1) });
    }
  } else if (days <= 182) {
    for (let i = 0; i * 7 < days; i += 1) {
      const a = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i * 7);
      const b = new Date(Math.min(to, new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7)));
      out.push({ key: `w${i}`, label: dayLabel(a), full: `${dayLabel(a)} – ${dayLabel(new Date(b - DAY))}`, from: a, to: b });
    }
  } else {
    for (let a = monthStart(from); a < to; a = addMonths(a, 1)) {
      out.push({ key: `m${a.getTime()}`, label: monthNames[a.getMonth()].slice(0, 3), full: monthLabel(a), from: new Date(Math.max(a, from)), to: new Date(Math.min(addMonths(a, 1), to)) });
    }
  }
  return out;
}

const UnifiedDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Managers switch between their own work and their team's; everyone else has one view.
  const switches = SWITCH_ROLES.includes(user?.role);
  const [pickedScope, setScope] = useDashScope(user?._id);
  const scope = switches ? pickedScope : null;
  // What came back, and for which view: figures for one view never show under the other.
  const [result, setResult] = useState({ key: undefined, summary: EMPTY_SUMMARY, board: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const summary = result.summary;
  const [userTarget, setUserTarget] = useState(null);

  const now = new Date();
  const currentYear = now.getFullYear();
  const [filterType, setFilterType] = useState('year'); // 'month' | 'year' | 'all' | 'custom'
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const roleHome = ROLE_HOME[user?.role];

  // "All years" starts at the oldest year on record.
  const oldestYear = useMemo(() => Math.min(FIRST_YEAR, ...(summary.years || [])), [summary.years]);

  // The period, in local time. Open custom ends fall back to the year start and tomorrow.
  const period = useMemo(() => {
    const y = Number(selectedYear);
    if (filterType === 'month') return { from: new Date(y, Number(selectedMonth), 1), to: new Date(y, Number(selectedMonth) + 1, 1) };
    if (filterType === 'year') return { from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1) };
    if (filterType === 'all') return { from: new Date(oldestYear, 0, 1), to: new Date(new Date().getFullYear() + 1, 0, 1) };
    const today = new Date();
    const from = fromDate ? new Date(fromDate) : new Date(y, 0, 1);
    from.setHours(0, 0, 0, 0);
    const to = toDate ? new Date(toDate) : new Date(today.getFullYear(), today.getMonth(), today.getDate());
    to.setHours(0, 0, 0, 0); to.setDate(to.getDate() + 1);
    return { from, to };
  }, [filterType, selectedMonth, selectedYear, fromDate, toDate, oldestYear]);

  // Last three completed months up to the period's end (December today shows Sep, Oct, Nov).
  const lastMonth = useMemo(() => monthStart(new Date(Math.min(period.to, monthStart(new Date())) - 1)), [period]);

  // What the top figures are compared with, like for like: this year so far vs the same
  // days last year, this month so far vs the same days last month, a custom range vs the
  // same number of days just before it. `upTo` is where the current figures stop (today).
  const compare = useMemo(() => {
    const t = new Date(); const tomorrow = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
    const upTo = new Date(Math.min(period.to, tomorrow));
    const partial = upTo < period.to;
    if (filterType === 'all') return { from: period.from, to: period.from, upTo, label: '' }; // nothing earlier to compare with
    if (filterType === 'year') {
      const back = (d) => new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
      const y = period.from.getFullYear() - 1;
      return { from: back(period.from), to: back(upTo), upTo, label: partial ? `vs last year, same dates` : `vs ${y}` };
    }
    if (filterType === 'month') {
      const from = addMonths(period.from, -1);
      const days = Math.round((upTo - period.from) / DAY);
      const to = new Date(Math.min(new Date(from.getFullYear(), from.getMonth(), from.getDate() + days), period.from));
      const name = monthNames[from.getMonth()];
      return { from, to, upTo, label: partial ? `vs last month, same dates` : `vs ${name}` };
    }
    const len = upTo - period.from;
    return { from: new Date(period.from - len), to: new Date(period.from), upTo, label: 'vs the period just before' };
  }, [filterType, period]);

  useEffect(() => {
    if (roleHome || switches || !user?.token) return;
    targetApi.list({ limit: 10, employee: user._id }, user.token).catch(() => ({ data: [] })).then((res) => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const live = (res?.data || []).filter((t) => {
        if (t.status !== 'Pending' && t.status !== 'In Progress') return false;
        if (t.endDate) { const e = new Date(t.endDate); e.setHours(23, 59, 59, 999); if (e < today) return false; }
        return true;
      });
      setUserTarget(live.find((t) => MONEY_TARGETS.includes(t.targetType)) || live[0] || null);
    });
  }, [roleHome, switches, user?.token, user?._id]);

  // Responses from an older period are dropped, so fast filter changes can't overwrite newer numbers.
  const summaryReq = useRef(0);
  // For managers, figures only show under the exact view and period they were asked for.
  const resultKey = switches ? [scope, period.from.getTime(), period.to.getTime(), attempt].join() : 'all';
  const loaded = result.key === resultKey;
  const board = loaded ? result.board : null;

  useEffect(() => {
    if (roleHome || !user?.token) return;
    const id = ++summaryReq.current;
    const trendFrom = new Date(Math.min(period.from, addMonths(lastMonth, -3), compare.from));
    const trendTo = new Date(Math.max(period.to, addMonths(lastMonth, 1)));
    const range = { from: period.from.toISOString(), to: period.to.toISOString(), ...(scope ? { scope } : {}) };
    const figures = analyticsApi.dashboardSummary({
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      ...range,
      trendFrom: trendFrom.toISOString(), trendTo: trendTo.toISOString(),
    }, user.token);
    const work = scope ? analyticsApi.managerBoard(range, user.token) : Promise.resolve(null);
    Promise.all([figures, work]).then(([s, b]) => {
      if (id !== summaryReq.current) return;
      if (!s?.data) throw new Error(s?.message || 'Please try again.');
      if (scope && (s.data.scope !== scope || b?.data?.scope !== scope)) throw new Error(OLD_SERVER);
      setResult({ key: resultKey, summary: { ...EMPTY_SUMMARY, ...s.data }, board: b?.data || null, error: '' });
    }).catch((e) => {
      if (id === summaryReq.current) setResult({ key: resultKey, summary: EMPTY_SUMMARY, board: null, error: scope && e?.status === 404 ? OLD_SERVER : e?.message || 'Please try again.' });
    });
  }, [period, lastMonth, compare, roleHome, user?.token, scope, attempt, resultKey]);

  // Counts for "Pending work", for the roles the sidebar already asks them for.
  const [waiting, setWaiting] = useState({ approvals: null, payments: null });
  const role = user?.role;
  const seesAttention = ATTENTION_ROLES.includes(role);
  useEffect(() => {
    if (!seesAttention || switches || !user?.token) return undefined;
    let live = true;
    const approvals = APPROVAL_ROLES.includes(role) ? approvalApi.stats(user.token).then((r) => (r?.success ? r.pendingCount || 0 : null)).catch(() => null) : Promise.resolve(null);
    const payments = PAYMENT_ROLES.includes(role) ? paymentApi.pending(user.token).then((r) => (r?.success ? (r.count ?? r.data?.length ?? 0) : null)).catch(() => null) : Promise.resolve(null);
    Promise.all([approvals, payments]).then(([a, p]) => { if (live) setWaiting({ approvals: a, payments: p }); });
    return () => { live = false; };
  }, [seesAttention, switches, role, user?.token]);

  const availableYears = Array.from(new Set([...(summary.years || []), currentYear])).sort((a, b) => a - b);

  // Daily order buckets (cancelled already left out by the server).
  const trendDays = useMemo(() => (summary.orderTrend || []).map((b) => ({ at: new Date(b.year, b.month - 1, b.day, 12), revenue: b.revenue || 0, orders: b.count || 0, due: b.due || 0 })), [summary.orderTrend]);
  const sumRange = (a, b) => trendDays.reduce((s, d) => (d.at >= a && d.at < b ? { revenue: s.revenue + d.revenue, orders: s.orders + d.orders, due: s.due + d.due } : s), { revenue: 0, orders: 0, due: 0 });

  if (roleHome) return <Navigate to={roleHome} replace />;
  if (!loaded && !switches) return <ResponsivePage className="space-y-5"><SkeletonLoader variant="generic" className="h-12 w-64" /><SkeletonLoader variant="generic" className="h-28 rounded-2xl" /><SkeletonLoader variant="chart" /></ResponsivePage>;

  const isExec = ['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC', 'TELE_EXEC', 'AGENT'].includes(user?.role);
  const periodName = filterType === 'all' ? 'All years' : filterType === 'year' ? `${selectedYear}` : filterType === 'month' ? `${monthNames[selectedMonth]} ${selectedYear}` : period.to - period.from <= DAY ? `${dayLabel(period.from)} ${period.from.getFullYear()}` // a single day
    : `${dayLabel(period.from)} – ${dayLabel(new Date(period.to - DAY))} ${new Date(period.to - DAY).getFullYear()}`;
  const periodText = filterType === 'all' ? 'across all years' : filterType === 'year' ? (Number(selectedYear) === currentYear ? `this year (${selectedYear})` : `${selectedYear}`) : periodName;
  const own = scope === 'own'; const team = scope === 'team';
  // Own opens the lists limited to the manager; Team opens the whole team's.
  const listFor = (path) => (team && SALES_MANAGERS.includes(role) ? TEAM_LISTS[path] || path : path);
  const whose = own ? { mine: 'true' } : {};
  const mark = own ? 'Your own: ' : '';
  const go = (path, extra = {}, range = period, what = '') => navigate(dashLink(listFor(path), { ...range, label: `${mark}${what}${what ? ', ' : ''}${range === period ? periodName : range.label}` }, { ...whose, ...extra }));
  // Branch heads have no access to orders, so nothing about order money is shown to them.
  const seesOrders = !switches || summary.canOrders !== false;

  // ── Orders and money (cancelled orders left out) ──
  const live = summary.orders.filter((o) => !CANCELLED.includes(o.status));
  const revenue = live.reduce((s, o) => s + (o.grandTotal || 0), 0);
  const pending = live.reduce((s, o) => s + (o.balanceDue || 0), 0);
  const received = Math.max(0, revenue - pending);
  const orderCount = sumCount(live);
  const payCounts = {
    paid: countWhere(live, (o) => o.paymentStatus === 'Paid'),
    partial: countWhere(live, (o) => o.paymentStatus === 'Partial'),
    unpaid: countWhere(live, (o) => !['Paid', 'Partial', 'Refunded'].includes(o.paymentStatus)),
  };

  const buckets = buildBuckets(filterType === 'all' ? new Date(availableYears[0], 0, 1) : period.from, period.to, filterType).map((b) => ({ ...b, ...sumRange(b.from, b.to) }));
  const chartTitle = filterType === 'all' ? 'Order value, all years' : filterType === 'year' ? `Order value (${selectedYear})` : filterType === 'month' ? `Order value, ${monthNames[selectedMonth]} ${selectedYear}` : 'Order value';
  const chartSub = filterType === 'all' ? 'Year by year. Click a year to see its orders.' : filterType === 'year' ? 'Month by month. Click a month to see its orders.' : filterType === 'month' ? 'Week by week. Click a week to see its orders.' : `${periodName}. Click a bar to see its orders.`;

  const growthMonths = [-2, -1, 0].map((n) => {
    const a = addMonths(lastMonth, n);
    return { full: monthLabel(a), short: monthNames[a.getMonth()].slice(0, 3), from: a, to: addMonths(a, 1), label: monthLabel(a), ...sumRange(a, addMonths(a, 1)) };
  });
  const beforeMonth = sumRange(addMonths(lastMonth, -3), addMonths(lastMonth, -2));

  // ── Jobs (order lines) by stage ──
  const stageCount = (k) => (summary.services || []).find((s) => s.stage === k)?.count || 0;
  const jobParts = [
    { key: 'completed', label: 'Completed', color: '#16A34A' },
    { key: 'design', label: 'Design pending', color: '#7C6CF0' },
    { key: 'printing', label: 'Printing pending', color: '#D97706' },
    { key: 'installation', label: 'Installation pending', color: '#0891B2' },
    { key: 'inprogress', label: 'In progress', color: '#E6338F', hint: 'Crew on the way, installing, running or awaiting sign-off' },
  ].map((p) => ({ ...p, value: stageCount(p.key), onClick: () => go('/orders', { stage: p.key }, period, p.label) }));

  // ── Where orders come from ──
  const groupOf = (t) => { const s = String(t || ''); if (/agent/i.test(s)) return 'agent'; if (/channel|partner/i.test(s)) return 'channel'; if (/renewal/i.test(s)) return 'renewal'; if (/corporate/i.test(s)) return 'corporate'; return 'retail'; };
  const clientRows = [
    { key: 'retail', label: 'Retail', color: '#0891B2' },
    { key: 'corporate', label: 'Corporate', color: '#D97706' },
    { key: 'renewal', label: 'Renewals', color: '#16A34A' },
    { key: 'agent', label: 'Through agents', color: '#E6338F' },
    { key: 'channel', label: 'Channel partners', color: '#7C6CF0' },
  ].map((r) => {
    const rows = live.filter((o) => groupOf(o.orderType) === r.key);
    return { ...r, orders: sumCount(rows), revenue: rows.reduce((s, o) => s + (o.grandTotal || 0), 0), onClick: () => go('/orders', { clientGroup: r.key, live: 'true' }, period, r.label) };
  });

  // ── Prospects ──
  const prospects = summary.prospects;
  const reached = (min) => countWhere(prospects, (p) => PROSPECT_STAGES.indexOf(p.stage || 'Lead') >= PROSPECT_STAGES.indexOf(min));
  const funnel = [
    { key: 'all', label: 'All prospects', hint: 'Every prospect in this period', value: sumCount(prospects) },
    { key: 'qualified', label: 'Qualified', hint: 'Moved past the lead stage', value: reached('Prospect'), stage: 'Prospect' },
    { key: 'followed', label: 'Followed up', hint: 'Had at least one follow-up', value: reached('Follow-up'), stage: 'Follow-up' },
    { key: 'met', label: 'Met', hint: 'Appointment held or later', value: reached('Appointment'), stage: 'Appointment' },
    { key: 'proposal', label: 'Proposal sent', hint: 'Quote or negotiation', value: reached('Proposal'), stage: 'Proposal' },
    { key: 'won', label: 'Won', hint: 'Became an order', value: reached('Won'), stage: 'Won' },
  ];
  // One group per prospect (hot wins, then expected, the rest are cold), so they add up to the total.
  const prospectParts = [
    { key: 'expected', label: 'Expected next month', color: '#D97706', value: countWhere(prospects, (p) => prospectGroup(p) === 'expected') },
    { key: 'hot', label: 'Hot prospects', color: '#E6338F', value: countWhere(prospects, (p) => prospectGroup(p) === 'hot') },
    { key: 'cold', label: 'Cold prospects', color: '#0891B2', value: countWhere(prospects, (p) => prospectGroup(p) === 'cold') },
  ].map((p) => ({ ...p, onClick: () => go('/prospects', { priority: p.key }, period, p.label) }));

  // ── Appointments ──
  const appts = summary.appointments;
  const known = Object.values(APPT_GROUPS).flat();
  const apptParts = [
    { key: 'completed', label: 'Completed', color: '#16A34A' },
    { key: 'pending', label: 'Pending', color: '#D97706' },
    { key: 'progress', label: 'In progress', color: '#0891B2' },
    { key: 'cancelled', label: 'Cancelled or missed', color: '#E6338F' },
  ].map((p) => ({
    ...p,
    value: countWhere(appts, (a) => APPT_GROUPS[p.key].includes(a.status) || (p.key === 'pending' && !known.includes(a.status))),
    onClick: () => go('/appointments', { appt: p.key }, period, `${p.label} appointments`),
  }));
  const apptTotal = sumCount(appts);

  const hasAnyData = switches || summary.orders.length > 0 || prospects.length > 0 || appts.length > 0;

  const fmtTarget = (v) => (MONEY_TARGETS.includes(userTarget?.targetType) ? formatINRConcise(v || 0) : Math.round(v || 0).toLocaleString('en-IN'));
  const targetPct = userTarget?.targetValue > 0 ? Math.min(100, Math.round((userTarget.achievedValue / userTarget.targetValue) * 100)) : 0;

  // Change vs the comparison window; the current side stops today, as the window does.
  const before = sumRange(compare.from, compare.to);
  const change = (now, then) => (filterType === 'all' ? null : { pct: then > 0 ? Math.round(((now - then) / then) * 100) : null });
  const prospectTotal = sumCount(prospects);
  const won = funnel[5].value;

  const kpis = [
    { key: 'rev', label: 'Order value', value: formatINRConcise(revenue), note: `${orderCount ? formatINRConcise(revenue / orderCount) : '–'} per order`, change: change(revenue, before.revenue), icon: IndianRupee, tint: '#D97706', onClick: () => go('/orders', { live: 'true' }, period, 'Orders') },
    { key: 'ord', label: 'Orders', value: orderCount.toLocaleString('en-IN'), note: `${sumCount(summary.orders) - orderCount} cancelled`, change: change(orderCount, before.orders), icon: ShoppingBag, tint: '#E6338F', onClick: () => go('/orders', { live: 'true' }, period, 'Orders') },
    { key: 'got', label: 'Money received', value: formatINRConcise(received), note: `${revenue ? Math.round((received / revenue) * 100) : 0}% of order value`, change: change(received, before.revenue - before.due), ring: revenue ? Math.round((received / revenue) * 100) : 0, ringLabel: 'Collected', icon: Wallet, tint: '#16A34A', onClick: () => go('/orders', { pay: 'received', live: 'true' }, period, 'Money received') },
    { key: 'due', label: 'Money pending', value: formatINRConcise(pending), note: `${revenue ? Math.round((pending / revenue) * 100) : 0}% of order value · ${payCounts.partial + payCounts.unpaid} orders`, ring: revenue ? Math.round((pending / revenue) * 100) : 0, ringLabel: 'Pending', icon: Hourglass, tint: '#E6338F', onClick: () => go('/orders', { pay: 'due', live: 'true' }, period, 'Money pending') },
    { key: 'pro', label: 'Prospects', value: prospectTotal.toLocaleString('en-IN'), note: `${won} won · ${prospectTotal ? Math.round((won / prospectTotal) * 100) : 0}% win rate`, ring: prospectTotal ? Math.round((won / prospectTotal) * 100) : 0, ringLabel: 'Win rate', icon: Users, tint: '#7C6CF0', onClick: () => go('/prospects', {}, period, 'Prospects') },
    userTarget && !switches
      ? { key: 'tgt', label: isExec ? 'Your target' : 'Target', value: `${targetPct}%`, note: `${fmtTarget(userTarget.achievedValue)} of ${fmtTarget(userTarget.targetValue)} reached`, ring: Math.min(100, targetPct || 0), ringLabel: 'Target reached', icon: Target, tint: '#0891B2' }
      : { key: 'apt', label: 'Appointments', value: apptTotal.toLocaleString('en-IN'), note: `${apptParts[0].value} done · ${apptParts[1].value} pending`, ring: apptTotal ? Math.round((apptParts[0].value / apptTotal) * 100) : 0, ringLabel: 'Done', icon: CalendarCheck, tint: '#0891B2', onClick: () => go('/appointments', {}, period, 'Appointments') },
  ];

  // As of today: links carry no period, only the "needs attention" filter.
  const goNow = (path, extra, label) => navigate(dashLink(listFor(path), null, { ...whose, ...extra, label: `${mark}${label}` }));
  const att = summary.attention;
  const todo = [
    waiting.approvals != null && { key: 'approvals', icon: ShieldCheck, label: 'Approvals pending', note: 'Orders waiting for your OK', value: waiting.approvals, onClick: () => navigate('/approvals') },
    waiting.payments != null && { key: 'payments', icon: IndianRupee, label: 'Payments to check', note: 'Payments entered, not checked yet', value: waiting.payments, onClick: () => navigate('/approvals/payment-verification') },
    att && { key: 'late', icon: Truck, label: 'Delayed orders', note: att.lateDeliveries.count ? 'Delivery date has passed' : 'No delayed orders', value: att.lateDeliveries.count, onClick: () => goNow('/orders', { late: 'true' }, 'Delayed orders') },
  ].filter(Boolean);

  // ── Managers: work done and what is waiting ──
  const totals = board?.totals;
  const boardTodo = !board ? [] : [
    { key: 'followups', icon: ClipboardCheck, label: 'Prospects to follow up', note: board.waiting.followupsDue ? `${num(board.waiting.followupsDue)} due today or late` : 'None due today', value: board.waiting.followups, onClick: () => { const q = new URLSearchParams({ tab: 'prospects', ...whose }); navigate(`${listFor('/followups')}?${q}`); } },
    seesOrders && board.waiting.approvals != null && { key: 'approvals', icon: ShieldCheck, label: 'Orders waiting for approval', note: own ? 'Booked by you, not approved yet' : 'From your team, not approved yet', value: board.waiting.approvals, onClick: () => goNow('/orders', { waiting: 'approval' }, 'Orders waiting for approval') },
  ].filter(Boolean);
  const shownTodo = switches ? [...boardTodo, ...todo.filter((t) => t.key === 'late')] : todo;
  // Without order access the top figures are about prospects and meetings.
  const workKpis = !totals ? [] : [
    kpis.find((k) => k.key === 'pro'),
    { key: 'won', label: 'Prospects won', value: num(won), icon: Trophy, tint: '#16A34A', onClick: () => go('/prospects', { minStage: 'Won' }, period, 'Won') },
    { key: 'apt', label: 'Appointments', value: num(apptTotal), note: `${apptParts[0].value} done, ${apptParts[1].value} pending`, icon: CalendarCheck, tint: '#0891B2', onClick: () => go('/appointments', {}, period, 'Appointments') },
    { key: 'calls', label: 'Calls made', value: num(totals.calls), note: `${num(totals.connected)} connected`, icon: PhoneCall, tint: '#D97706' },
    { key: 'fup', label: 'Follow-ups done', value: num(totals.followupsDone), note: totals.followupsMissed ? `${num(totals.followupsMissed)} missed` : 'None missed', icon: ClipboardCheck, tint: '#E6338F' },
    { key: 'quo', label: 'Quotations made', value: num(totals.quotations), icon: Wallet, tint: '#7C6CF0' },
  ];
  const others = board?.teamSize || 0;
  const subtitle = !switches ? `${isExec ? 'Here is how your work is going' : 'Here is how the business is doing'} ${periodText}.`
    : own ? `Your own work ${periodText}.` : `You${others ? ` and ${others} ${others === 1 ? 'person' : 'people'} in your team` : ' and your team'} ${periodText}.`;

  const picker = (
    <div className="flex items-center gap-2 w-full lg:w-auto" role="group" aria-label="Period">
      <DrillCalendar
        className="flex-1 lg:w-[300px]"
        years={availableYears}
        value={filterType === 'all' ? { type: 'all' } : filterType === 'year' ? { type: 'year', year: selectedYear }
          : filterType === 'month' ? { type: 'month', year: selectedYear, month: selectedMonth }
            : { type: 'custom', from: fromDate, to: toDate }}
        onChange={(v) => {
          if (v.type === 'custom') { setFromDate(v.from); setToDate(v.to); setFilterType('custom'); return; }
          setFromDate(''); setToDate('');
          if (v.type === 'all') { setFilterType('all'); return; }
          setSelectedYear(v.year);
          if (v.type === 'month') { setSelectedMonth(v.month); setFilterType('month'); } else setFilterType('year');
        }}
      />
      {(filterType !== 'year' || selectedYear !== currentYear) && (
        <button
          type="button"
          onClick={() => { setFilterType('year'); setSelectedYear(currentYear); setFromDate(''); setToDate(''); }}
          className="h-11 px-3 rounded-xl text-sm font-medium text-indigo-700 hover:bg-white/60 shrink-0"
        >
          Reset
        </button>
      )}
    </div>
  );

  return (
    <ResponsivePage>
      <Board>
      {switches ? (
        <BoardHeader title={greeting(user?.name)} subtitle={subtitle} scope={scope} onScope={setScope}>{picker}</BoardHeader>
      ) : (
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] sm:text-[34px] leading-tight text-slate-900">{greeting(user?.name)}</h1>
            <p className="text-sm text-slate-600 mt-1">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2 w-full lg:w-auto">{picker}</div>
        </header>
      )}

      {user?.role === 'FIELD_EXEC' && <FieldTodayPanel from={period.from.toISOString()} to={period.to.toISOString()} label={periodText} />}

      {(switches || ['ADMIN', 'MD_CEO', 'CEO', 'COO'].includes(role)) && <FieldVisitsCard person={own ? user?._id : undefined} />}

      {!loaded ? (
        <div className="space-y-5" role="status" aria-label="Loading figures"><SkeletonLoader variant="generic" className="h-32 rounded-2xl" /><SkeletonLoader variant="chart" /></div>
      ) : result.error ? <BoardError message={result.error} onRetry={() => setAttempt((n) => n + 1)} />
      : !hasAnyData && user?.role === 'FIELD_EXEC' ? null : !hasAnyData ? (
        <EmptyState
          title={`No sales recorded ${periodText}`}
          description="No orders, prospects or appointments fall in this period. Pick another month or the whole year."
          icon={Inbox}
        />
      ) : (
        <>
          {team && others === 0 && <NoTeamNote text="Nobody is in your team yet, so these figures are only yours. Ask your admin to add your people in Team Assignment." />}

          <KpiStrip items={seesOrders ? kpis : workKpis} vs={compare.label} />

          {board && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-5 min-w-0">
              {team && others > 0 && (
                <TeamCard className="xl:col-span-3" people={board.people} canOrders={seesOrders}
                  onPick={(p) => go(seesOrders ? '/orders' : '/prospects', { person: p.id, ...(seesOrders ? { live: 'true' } : {}) }, period, p.me ? 'You' : p.name)} />
              )}
              <WorkCard className="xl:col-span-2" title={own ? 'What you did' : 'What your team did'} subtitle={`Work recorded ${periodText}`} items={salesWork(totals)} latest={board.latest} showWho={team}
                emptyText={own ? 'Nothing recorded in this period yet. Calls, follow-ups, meetings and orders appear here as you do them.' : 'Your team has nothing recorded in this period yet.'} />
              <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-1 content-start min-w-0">
                <TargetsCard targets={board.targets} own={own} />
                <NextCard meetings={board.nextMeetings} own={own} todo={seesOrders ? [] : shownTodo} onAll={() => goNow('/appointments', { from: new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString() }, 'Meetings from today')} />
              </div>
            </div>
          )}

          {(seesAttention || switches) && seesOrders && att && (
            <AttentionCard
              owed={att.owedByAge}
              debtors={att.topDebtors}
              todo={shownTodo}
              onAge={(b) => goNow('/orders', { age: b.key }, `Unpaid orders, ${(AGE_NAMES[b.key] || b.label).toLowerCase()} old`)}
              onDebtor={(d) => goNow('/orders', { client: d.client, owed: 'true' }, `Unpaid orders, ${d.name}`)}
            />
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-5 min-w-0">
            {seesOrders && <>
            <RevenueOrdersCard
              className="xl:col-span-2"
              title={chartTitle}
              subtitle={chartSub}
              points={buckets}
              onPick={(b) => go('/orders', { live: 'true' }, { from: b.from, to: b.to, label: `Orders, ${b.full}` })}
            />
            <PaymentCard
              received={received}
              pending={pending}
              counts={payCounts}
              onPick={(k) => {
                if (k === 'received' || k === 'due') go('/orders', { pay: k, live: 'true' }, period, k === 'received' ? 'Money received' : 'Money pending');
                else go('/orders', { paymentStatus: k, live: 'true' }, period, `${k} orders`);
              }}
            />

            <JobsCard className="xl:col-span-2" parts={jobParts} />
            <GrowthCard
              months={growthMonths}
              before={beforeMonth}
              onPick={(m) => go('/orders', { live: 'true' }, { from: m.from, to: m.to, label: `Orders, ${m.full}` })}
            />

            <TopProductsCard
              className="xl:col-span-2"
              products={summary.products || []}
              total={summary.productCount || 0}
              basedOn={orderCount}
              onPick={(p) => go('/orders', { product: p.name }, period, p.name)}
              onViewAll={() => navigate('/product-management')}
            />
            <ClientMixCard rows={clientRows} />
            </>}

            <FunnelCard
              className="xl:col-span-2"
              title={isExec || own ? 'Your sales funnel' : 'Sales funnel'}
              subtitle={`${funnel[0].value} prospects ${periodText}, and how far they got`}
              levels={funnel}
              onPick={(l) => go('/prospects', { minStage: l.stage }, period, l.label)}
              empty="No prospects in this period."
              glass
            />
            <AppointmentsCard parts={apptParts} onAll={() => go('/appointments', {}, period, 'Appointments')} />

            {!isExec && !switches && (
              <TopPeopleCard
                className="xl:col-span-2"
                rows={summary.byExec || []}
                onPick={(r) => go('/orders', { employee: r.name }, period, `${r.name}'s orders`)}
              />
            )}
            <ProspectsCard className={isExec || switches ? 'xl:col-span-3' : ''} parts={prospectParts} />
          </div>
        </>
      )}
      </Board>
    </ResponsivePage>
  );
};

export default UnifiedDashboard;
