// Pieces of the managers' Own / Team dashboards: the switch, the glass board, and the cards for
// work done, the team, targets and what comes next. Sales, branch and operations managers use them
// on the main dashboard; production and service managers on their job dashboards.
import { useRef } from 'react';
import {
  UserRound, Users, PhoneCall, Handshake, ClipboardCheck, UserPlus, FileText, ShoppingBag, Wallet, Activity,
  Target, CalendarClock, ChevronRight, MapPin, RotateCcw, Camera, AlertTriangle, Send, Play, Wrench, PackageCheck, ArrowLeftRight, ShieldCheck,
} from 'lucide-react';
import { num, inr } from '../../utils/managerBoard';
import { assetUrl, initialsOf } from '../../utils/assetUrl';
import { Card, Empty, Ring } from '../../modules/admin/components/AdminCharts';

const C = { pink: '#E6338F', orange: '#D97706', cyan: '#0891B2', violet: '#7C6CF0', green: '#16A34A' };

/* ── Own / Team switch ──────────────────────────────────────────────────── */
const SIDES = [{ key: 'own', label: 'Own', Icon: UserRound }, { key: 'team', label: 'Team', Icon: Users }];
export const ScopeSwitch = ({ value, onChange, className = '' }) => {
  const refs = useRef({});
  const pick = (k) => { if (k !== value) onChange(k); };
  const onKey = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const other = value === 'own' ? 'team' : 'own';
    pick(other);
    refs.current[other]?.focus();
  };
  return (
    <div role="radiogroup" aria-label="Show my own work or my team's" onKeyDown={onKey}
      className={`relative grid grid-cols-2 rounded-2xl border border-white bg-white/70 p-1 shadow-[0_8px_30px_-14px_rgba(49,46,129,0.45)] backdrop-blur-xl ${className}`}>
      <span aria-hidden className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl bg-gradient-to-br from-[#304294] to-[#393185] shadow-md transition-transform duration-200 motion-reduce:transition-none ${value === 'team' ? 'translate-x-full' : ''}`} />
      {SIDES.map(({ key, label, Icon }) => (
        <button key={key} ref={(el) => { refs.current[key] = el; }} type="button" role="radio" aria-checked={value === key} tabIndex={value === key ? 0 : -1} onClick={() => pick(key)}
          className={`relative z-10 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors sm:px-5 ${value === key ? 'text-white' : 'text-slate-700 hover:text-slate-900'}`}>
          <Icon className="h-4 w-4" aria-hidden />{label}
        </button>
      ))}
    </div>
  );
};

/* ── Board frame and header ─────────────────────────────────────────────── */
const BOARD_BG = 'radial-gradient(38rem 26rem at 105% -5%, rgba(124,108,240,0.30), transparent 60%), radial-gradient(34rem 24rem at -8% 18%, rgba(230,51,143,0.18), transparent 60%), radial-gradient(40rem 28rem at 50% 105%, rgba(8,145,178,0.20), transparent 60%), radial-gradient(28rem 20rem at 30% 55%, rgba(217,119,6,0.10), transparent 60%)';
export const Board = ({ children }) => (
  <div className="rounded-[28px] border border-white/70 bg-[#F4F5FB] p-3 sm:p-6 space-y-5 sm:space-y-6" style={{ backgroundImage: BOARD_BG }}>{children}</div>
);

/** Title on the left, the switch always at the top right; the period (children) goes beside it on wide screens and below on small ones. */
export const BoardHeader = ({ title, subtitle, scope, onScope, children }) => (
  <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-4">
    <div className="min-w-0 flex-1 basis-0">
      <h1 className="text-[22px] leading-tight text-slate-900 sm:text-[34px]">{title}</h1>
      <p className="mt-1 hidden text-sm text-slate-600 sm:block">{subtitle}</p>
    </div>
    <ScopeSwitch value={scope} onChange={onScope} className="shrink-0 lg:order-3" />
    <p className="-mt-2 w-full text-sm text-slate-600 sm:hidden">{subtitle}</p>
    {children && <div className="flex w-full items-center gap-2 lg:order-2 lg:w-auto">{children}</div>}
  </header>
);

export const BoardError = ({ message, onRetry }) => (
  <div role="alert" className="flex flex-col items-center gap-3 rounded-3xl border border-white/80 bg-white/70 px-5 py-12 text-center">
    <AlertTriangle className="h-8 w-8 text-amber-600" aria-hidden />
    <p className="text-base font-semibold text-slate-900">The figures could not be loaded</p>
    <p className="max-w-md text-sm text-slate-600">{message}</p>
    <button type="button" onClick={onRetry} className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-700 px-5 text-sm font-semibold text-white hover:bg-indigo-800"><RotateCcw className="h-4 w-4" aria-hidden />Try again</button>
  </div>
);

export const NoTeamNote = ({ text }) => (
  <p role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
    <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{text}</span>
  </p>
);

/* ── Work done: counts, and the newest things behind them ───────────────── */
const KINDS = {
  visit: [MapPin, C.cyan],
  call: [PhoneCall, C.cyan], followup: [ClipboardCheck, C.violet], meeting: [Handshake, C.orange], prospect: [UserPlus, C.pink], quotation: [FileText, C.violet], order: [ShoppingBag, C.pink], payment: [Wallet, C.green],
  given: [ArrowLeftRight, C.violet], passed: [ShieldCheck, C.green], redo: [RotateCcw, C.pink], handed: [Send, C.cyan], photos: [Camera, C.violet], delays: [AlertTriangle, C.orange], started: [Play, C.cyan], sent: [Send, C.violet],
  booked: [CalendarClock, C.cyan], moved: [CalendarClock, C.orange], closed: [PackageCheck, C.green], signoff: [ClipboardCheck, C.violet],
};
const IconDot = ({ kind, size = 'h-9 w-9' }) => {
  const [Icon, color] = KINDS[kind] || [Wrench, C.cyan];
  return <span className={`${size} grid shrink-0 place-items-center rounded-xl`} style={{ background: `${color}1F`, color }}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>;
};
const whenText = (d) => {
  const at = new Date(d); const now = new Date();
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return `Today ${at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
  if (days === 1) return 'Yesterday';
  return at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};

export const WorkCard = ({ title, subtitle, items, latest, showWho, emptyText, className = '' }) => (
  <Card className={className} icon={Activity} tint={C.violet} title={title} subtitle={subtitle}>
    <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">
      {items.map((i) => (
        <li key={i.kind} className={`flex min-w-0 items-start gap-2.5 rounded-2xl border border-white/80 bg-white/60 p-3 ${items.length === 7 ? 'last:col-span-2 sm:last:col-span-3 2xl:last:col-span-2' : ''}`}>
          <IconDot kind={i.kind} />
          <span className="min-w-0">
            <span className="block truncate text-xl font-bold leading-6 tabular-nums text-slate-900">{typeof i.value === 'string' ? i.value : num(i.value)}</span>
            <span className="block text-xs font-medium leading-snug text-slate-700">{i.label}</span>
            {i.note && <span className="block text-[11px] text-slate-600">{i.note}</span>}
          </span>
        </li>
      ))}
    </ul>
    <h4 className="mt-5 text-sm font-semibold text-slate-900">Latest work</h4>
    {!latest.length ? <p className="py-6 text-center text-sm text-slate-600">{emptyText}</p> : (
      <ol className="mt-1 divide-y divide-slate-200/70">
        {latest.map((e, i) => (
          <li key={`${e.kind}${e.at}${i}`} className="flex items-center gap-3 py-2.5">
            <IconDot kind={e.kind} size="h-8 w-8" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-900">{e.title}</span>
              <span className="block truncate text-xs text-slate-600">{[showWho && e.who, e.detail].filter(Boolean).join(', ')}</span>
            </span>
            <span className="shrink-0 text-right">
              {e.amount != null && <span className="block text-sm font-semibold tabular-nums text-slate-900">{inr(e.amount)}</span>}
              <span className="block text-xs text-slate-600">{whenText(e.at)}</span>
            </span>
          </li>
        ))}
      </ol>
    )}
  </Card>
);

/* ── The team, one row per person ───────────────────────────────────────── */
const Face = ({ p, i }) => (p.photo
  ? <img src={assetUrl(p.photo)} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
  : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-white" style={{ background: Object.values(C)[i % 5] }}>{initialsOf(p.name)}</span>);
const ROLE_WORDS = { SALES_MANAGER: 'Sales manager', SR_SALES_MANAGER: 'Senior sales manager', SALES_EXEC: 'Sales executive', SR_SALES_EXEC: 'Senior sales executive', FIELD_EXEC: 'Field executive', TELE_EXEC: 'Telecaller', BRANCH_HEAD: 'Branch head', OPERATION_MANAGER: 'Operations manager', OPERATION_EXEC: 'Operations executive' };
const roleWords = (r) => ROLE_WORDS[r] || String(r || '').toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export const TeamCard = ({ people, canOrders, onPick, className = '' }) => {
  const rows = [...people].sort((a, b) => (b.revenue || 0) - (a.revenue || 0) || b.won - a.won || b.work.calls - a.work.calls || a.name.localeCompare(b.name));
  const max = Math.max(1, ...rows.map((r) => r.revenue || 0));
  const facts = (p) => [
    canOrders && ['Orders', num(p.orders)],
    ['Prospects', `${num(p.prospects)}${p.won ? ` (${num(p.won)} won)` : ''}`],
    ['Meetings held', `${num(p.met)} of ${num(p.appointments)}`],
    ['Calls', num(p.work.calls)],
    ['Follow-ups', num(p.work.followupsDone)],
  ].filter(Boolean);
  return (
    <Card className={className} icon={Users} tint={C.cyan} title="Your team" subtitle={`What each person did in this period. Tap a name to see their ${canOrders ? 'orders' : 'prospects'}.`}>
      <ol className="divide-y divide-slate-200/70">
        {rows.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p)} className="-mx-2 flex w-[calc(100%+1rem)] flex-col gap-2.5 rounded-2xl px-2 py-3 text-left hover:bg-white/70 lg:flex-row lg:items-center lg:gap-4">
              <span className="flex min-w-0 items-center gap-3 lg:w-56 lg:shrink-0">
                <Face p={p} i={i} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-slate-900">{p.name}</span>{p.me && <span className="shrink-0 rounded-full bg-indigo-700 px-2 py-0.5 text-[11px] font-semibold text-white">You</span>}</span>
                  <span className="block truncate text-xs text-slate-600">{roleWords(p.role)}</span>
                </span>
                {canOrders && <span className="shrink-0 text-right text-sm font-bold tabular-nums text-slate-900 lg:hidden">{inr(p.revenue)}</span>}
              </span>
              {canOrders && (
                <span className="block min-w-0 lg:flex-1">
                  <span className="hidden items-baseline justify-between gap-2 lg:flex"><span className="text-sm font-bold tabular-nums text-slate-900">{inr(p.revenue)}</span><span className="text-xs text-slate-600">{p.due > 0 ? `${inr(p.due)} pending` : p.revenue ? 'Nothing pending' : ''}</span></span>
                  <span className="block h-2 overflow-hidden rounded-full bg-slate-200/70 lg:mt-1.5"><span className="block h-full rounded-full bg-gradient-to-r from-[#4BE3FF] to-[#0E8FC6]" style={{ width: `${((p.revenue || 0) / max) * 100}%` }} /></span>
                  {p.due > 0 && <span className="mt-1 block text-xs text-slate-600 lg:hidden">{inr(p.due)} pending</span>}
                </span>
              )}
              <span className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-5 lg:w-[27rem] lg:shrink-0 lg:gap-x-2">
                {facts(p).map(([k, v]) => <span key={k} className="flex items-baseline justify-between gap-2 sm:block"><span className="block text-[11px] text-slate-600">{k}</span><span className="block whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{v}</span></span>)}
              </span>
              <ChevronRight className="hidden h-4 w-4 shrink-0 text-slate-400 lg:block" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
};

/* ── Targets: each one on its own, never added up (monthly and yearly ones overlap) ─ */
const MONEY_TARGETS = ['Revenue Target', 'Collection Target'];
// The manager's own live targets have their own panel on top of the page (MyTargets), so this lists
// the team's, or in the Own view only their targets that have already ended.
export const TargetsCard = ({ targets, own, me, className = '' }) => {
  const day0 = new Date().setHours(0, 0, 0, 0);
  const rows = targets.filter((t) => (own ? new Date(t.endDate) < day0 : t.employeeId !== me)).map((t) => ({ ...t, pct: t.targetValue > 0 ? Math.round((t.achievedValue / t.targetValue) * 100) : 0 }));
  const show = (t, v) => (MONEY_TARGETS.includes(t.type) ? inr(v) : num(v));
  const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  if (own && !rows.length) return null;
  return (
    <Card className={className} icon={Target} tint={C.green} title={own ? 'Your past targets' : 'Team targets'} subtitle={own ? 'Ended, from this period' : 'Targets running in this period'}>
      {!rows.length ? <Empty>No targets have been set for your team in this period.</Empty> : (
        <ul className="space-y-3">
          {rows.slice(0, 6).map((t) => (
            <li key={t.id} className="flex items-center gap-3">
              <Ring value={t.pct} color={t.pct >= 100 ? C.green : C.cyan} size={54} stroke={6} label={`${t.pct}% reached`}><span className="text-[11px] font-bold tabular-nums text-slate-900">{t.pct}%</span></Ring>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-900">{own ? t.title : t.employee}</span>
                <span className="block text-xs tabular-nums text-slate-700">{show(t, t.achievedValue)} of {show(t, t.targetValue)}</span>
                <span className="block truncate text-xs text-slate-600">{t.type.replace(' Target', '')}{t.endDate ? `, until ${day(t.endDate)}` : ''}</span>
              </span>
            </li>
          ))}
          {rows.length > 6 && <li className="text-xs text-slate-600">And {rows.length - 6} more.</li>}
        </ul>
      )}
    </Card>
  );
};

/* ── What is waiting and the next meetings ──────────────────────────────── */
export const NextCard = ({ meetings, todo = [], own, onAll, className = '' }) => (
  <Card className={className} icon={CalendarClock} tint={C.orange} title="Coming up" subtitle="From today, whatever period is chosen"
    action={<button type="button" onClick={onAll} className="inline-flex min-h-[2.25rem] shrink-0 items-center gap-0.5 rounded-full bg-white/70 px-3 text-xs font-semibold text-slate-900 hover:bg-white">All<ChevronRight className="h-3.5 w-3.5" aria-hidden /></button>}>
    {todo.length > 0 && (
      <ul className="mb-4 space-y-2">
        {todo.map((t) => (
          <li key={t.key}><button type="button" onClick={t.onClick} className="flex w-full items-center gap-3 rounded-2xl border border-white/80 bg-white/60 px-3 py-2.5 text-left hover:bg-white/90">
            <t.icon className="h-5 w-5 shrink-0 text-indigo-700" aria-hidden />
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900">{t.label}</span><span className="block text-xs text-slate-600">{t.note}</span></span>
            <span className="text-lg font-bold tabular-nums text-slate-900">{num(t.value)}</span>
          </button></li>
        ))}
      </ul>
    )}
    {!meetings.length ? <Empty>{own ? 'You have no meetings booked from today.' : 'Your team has no meetings booked from today.'}</Empty> : (
      <ol className="space-y-3">
        {meetings.map((m) => {
          const d = new Date(m.date);
          return (
            <li key={m.id} className="flex items-start gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/80 text-center"><span><span className="block text-base font-bold leading-5 tabular-nums text-slate-900">{d.getDate()}</span><span className="block text-[11px] text-slate-600">{d.toLocaleDateString('en-IN', { month: 'short' })}</span></span></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">{m.client}</span>
                <span className="block truncate text-xs text-slate-700">{[m.time, m.type, !own && m.who].filter(Boolean).join(', ')}</span>
                {m.place && <span className="flex items-center gap-1 text-xs text-slate-600"><MapPin className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate">{m.place}</span></span>}
              </span>
            </li>
          );
        })}
      </ol>
    )}
  </Card>
);
