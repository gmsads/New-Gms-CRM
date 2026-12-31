import { useEffect, useState } from 'react';
import {
  Phone, PhoneCall, Users, CalendarCheck, CalendarDays, FileText,
  IndianRupee, Wallet, Target, Trophy, Flame, Award, Sparkles, TrendingUp, TrendingDown,
  ArrowRight, CheckCircle2, Clock, Star, Medal, AlertCircle, Info,
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import UserAvatar from '../../../components/common/UserAvatar';
import {
  money, num, LEVEL_STYLE, nextLevel, scoreTone, monthKey, ROLE_LABEL, ATTENDANCE_LOOK, periodQuery, THIS_UNIT, LAST_UNIT, DESK_LEADER_ROLES,
} from './perfFormat';
import PeriodPicker from './PeriodPicker';
import { DeskTimeCard, DeskTimeTeam } from './DeskTime';
import TeamOverview from './TeamOverview';
import PersonPicker from './PersonPicker';
import YearBoard from './YearBoard';
import { talkLine } from '../../calls/callFormat';

const TARGET_SETTERS = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const FACTOR_ICON = { sales: IndianRupee, collection: Wallet, attendance: CalendarCheck, calls: Phone, leads: Users, pipeline: TrendingUp };
const BADGE_ICON = { target: Trophy, attendance: CalendarCheck, streak: Flame, calls: PhoneCall, leads: Users, collection: Wallet, closer: Medal };
const TONE_BAR = { gold: 'bg-gold-400', go: 'bg-go-500', ink: 'bg-ink-500', stop: 'bg-stop-500', paper: 'bg-paper-300' };
const TONE_TEXT = { gold: 'text-gold-700', go: 'text-go-700', ink: 'text-ink-700', stop: 'text-stop-700', paper: 'text-paper-500' };

/* ── Data loading: state is only set in promise callbacks ───────────────────────── */
function useRemote(path, token) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  useEffect(() => {
    if (!path) return undefined;
    let live = true;
    api.get(path, token)
      .then((r) => { if (live) setState({ path, data: r.data ?? r, error: null, extra: r }); })
      .catch((e) => { if (live) setState({ path, data: null, error: e.message || 'Could not load.' }); });
    return () => { live = false; };
  }, [path, token]);
  return { ...state, loading: !!path && state.path !== path };
}

/* ── Score dial ─────────────────────────────────────────────────────────────────── */
function ScoreDial({ score, level }) {
  const size = 212; const stroke = 14; const r = (size - stroke) / 2;
  const arc = 0.75; const circ = 2 * Math.PI * r; const len = circ * arc;
  const filled = score == null ? 0 : (len * Math.max(0, Math.min(100, score))) / 100;
  const look = LEVEL_STYLE[level?.key] || LEVEL_STYLE.building;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size * 0.9 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block" style={{ transform: 'rotate(135deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${len} ${circ}`} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={look.ring} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${filled} ${circ}`} className="perf-dial" />
      </svg>
      <div className="absolute inset-x-0 top-[26%] text-center">
        <div className="font-display text-[64px] leading-none font-bold tracking-tight text-white tabular-nums" aria-label={score == null ? 'No score yet' : `Score ${score} out of 100`}>
          {score == null ? '–' : score}
        </div>
        <div className="mt-1 text-xs text-ink-200">out of 100</div>
      </div>
    </div>
  );
}

/* ── Target race: achieved vs target, with where you should be today ──────────── */
function TargetTrack({ t, isCurrent, unit = 'month' }) {
  if (!t.target) {
    return (
      <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-4 text-sm text-ink-100 flex items-start gap-2">
        <Info className="h-4 w-4 mt-0.5 shrink-0" /> No sales target is set {THIS_UNIT[unit] || 'this month'}, so the score is based on your other work.
      </div>
    );
  }
  const pctAch = Math.min(100, t.percent || 0);
  const ahead = t.aheadBy >= 0;
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs text-ink-200">Sales towards target</div>
          <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {money(t.achieved)} <span className="text-base font-medium text-ink-200">of {money(t.target)}</span>
          </div>
        </div>
        <div className={`font-display text-2xl font-bold tabular-nums ${t.reached ? 'text-gold-300' : 'text-white'}`}>{Math.round(t.percent)}%</div>
      </div>
      <div className="relative mt-3 h-3 rounded-full bg-white/10">
        <div className={`absolute inset-y-0 left-0 rounded-full ${t.reached ? 'bg-gold-400' : 'bg-go-400'} perf-grow`} style={{ width: `${pctAch}%` }} />
        {isCurrent && !t.reached && t.pacePercent > 0 && t.pacePercent < 100 && (
          <div className="absolute -top-1.5 -bottom-1.5 w-0.5 bg-white rounded" style={{ left: `${t.pacePercent}%` }} title={`Where you should be today: ${money(t.paceValue)}`}>
            <span className="absolute top-full mt-1 -translate-x-1/2 whitespace-nowrap text-[10px] text-ink-200">today's pace</span>
          </div>
        )}
      </div>
      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {t.reached ? (
          <span className="text-gold-200 font-semibold flex items-center gap-1.5"><Trophy className="h-4 w-4" /> Target reached{t.percent > 100 ? `, ${Math.round(t.percent - 100)}% over` : ''}</span>
        ) : (
          <>
            {isCurrent && (
              <span className={`flex items-center gap-1.5 font-semibold ${ahead ? 'text-go-300' : 'text-gold-200'}`}>
                {ahead ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                {ahead ? `${money(t.aheadBy)} ahead of pace` : `${money(-t.aheadBy)} behind pace`}
              </span>
            )}
            <span className="text-ink-100">{money(t.remaining)} to go{isCurrent && t.workingDaysLeft ? ` · ${t.workingDaysLeft} working days left` : ''}</span>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Hero ───────────────────────────────────────────────────────────────────────── */
function Hero({ r, isMe }) {
  const look = LEVEL_STYLE[r.level?.key] || LEVEL_STYLE.building;
  const up = nextLevel(r.score);
  const delta = r.score != null && r.compare.previousScore != null ? r.score - r.compare.previousScore : null;
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-ink-950 text-white p-5 sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl opacity-40" style={{ background: look.ring }} />
      <div className="relative grid gap-8 lg:grid-cols-[auto_1fr] lg:items-center">
        <div className="flex flex-col items-center lg:items-start">
          <ScoreDial score={r.score} level={r.level} />
          <div className="mt-1 flex flex-wrap items-center justify-center lg:justify-start gap-2">
            {r.level && <span className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ${look.chip}`}>{r.level.label}</span>}
            {delta != null && delta !== 0 && (
              <span className={`text-sm font-medium ${delta > 0 ? 'text-go-300' : 'text-stop-300'}`}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta)} vs {LAST_UNIT[r.unit] || 'last month'}</span>
            )}
          </div>
          {r.compare.isPersonalBest && <div className="mt-2 text-sm text-gold-200 flex items-center gap-1.5"><Star className="h-4 w-4 fill-current" /> {isMe ? 'Your best' : 'Best'} month in the last six</div>}
        </div>
        <div className="min-w-0 space-y-6">
          <div>
            <p className="font-display text-xl sm:text-2xl font-semibold leading-snug text-white max-w-[38ch]">{r.score == null ? (isMe ? `Your score starts with your first call, meeting or order ${THIS_UNIT[r.unit] || 'this month'}.` : `No calls, meetings or orders recorded ${THIS_UNIT[r.unit] || 'this month'}.`) : (isMe ? look.line : look.other)}</p>
            {up && <p className="mt-1.5 text-sm text-ink-200">{up.points} more point{up.points === 1 ? '' : 's'} to reach <span className="text-white font-medium">{up.label}</span>.</p>}
          </div>
          <TargetTrack t={r.target} isCurrent={r.month.isCurrent} unit={r.unit} />
          <div className="rounded-2xl bg-white text-ink-950 p-4 flex items-start gap-3 shadow-lg shadow-black/20">
            <span className="h-9 w-9 rounded-xl bg-gold-100 text-gold-700 flex items-center justify-center shrink-0"><Sparkles className="h-4 w-4" /></span>
            <div>
              <div className="text-xs font-semibold text-paper-500">{isMe ? 'Your next step' : `Next step for ${r.person.name.split(' ')[0]}`}</div>
              <div className="text-[15px] font-medium leading-snug">{r.nextStep}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── How the score is made ─────────────────────────────────────────────────────── */
function Factors({ factors }) {
  return (
    <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-ink-950">How your score is made</h2>
        <span className="hidden sm:inline text-xs text-paper-500">Points earned of each part's share</span>
      </div>
      <ul className="mt-4 divide-y divide-paper-100">
        {factors.map((f) => {
          const Icon = FACTOR_ICON[f.key] || Target;
          const tone = f.applies ? scoreTone(f.score) : 'paper';
          return (
            <li key={f.key} className={`py-3.5 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 ${f.applies ? '' : 'opacity-60'}`}>
              <span className={`h-9 w-9 rounded-xl flex items-center justify-center ${f.applies ? 'bg-ink-50 text-ink-700' : 'bg-paper-100 text-paper-400'}`}><Icon className="h-4 w-4" /></span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink-950">{f.label}</div>
                <div className="text-xs text-paper-500 truncate">{f.applies ? f.detail : `Not counted: ${f.detail.toLowerCase()}`}</div>
              </div>
              <div className="text-right tabular-nums">
                {f.applies ? (
                  <><span className={`text-sm font-bold ${TONE_TEXT[tone]}`}>{f.points}</span><span className="text-xs text-paper-400"> / {f.share}</span></>
                ) : <span className="text-xs text-paper-400">–</span>}
              </div>
              {f.applies && (
                <div className="col-start-2 col-span-2 h-1.5 rounded-full bg-paper-100 overflow-hidden" role="img" aria-label={`${f.label}: ${f.score}%`}>
                  <div className={`h-full rounded-full ${TONE_BAR[tone]} perf-grow`} style={{ width: `${f.score}%` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── Small building blocks ─────────────────────────────────────────────────────── */
function Card({ title, icon: Icon, children, className = '' }) {
  return (
    <section className={`rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6 ${className}`}>
      <h2 className="font-display text-lg font-semibold text-ink-950 flex items-center gap-2">{Icon && <Icon className="h-[18px] w-[18px] text-ink-500" />}{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Figure({ label, value, sub, tone }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-paper-500">{label}</div>
      <div className={`font-display text-2xl font-bold tabular-nums leading-tight ${tone || 'text-ink-950'}`}>{value}</div>
      {sub && <div className="text-xs text-paper-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function Meter({ value, max, tone = 'bg-ink-500', label }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-2 rounded-full bg-paper-100 overflow-hidden" role="img" aria-label={label}>
      <div className={`h-full rounded-full ${tone} perf-grow`} style={{ width: `${w}%` }} />
    </div>
  );
}

/* ── Sales & collections ───────────────────────────────────────────────────────── */
function SalesCard({ r }) {
  const c = r.collection;
  const outstanding = Math.max(0, r.sales.value - c.verified);
  return (
    <Card title="Sales and collections" icon={IndianRupee}>
      <div className="grid grid-cols-2 gap-4">
        <Figure label="Booked" value={money(r.sales.value)} sub={`${num(r.sales.orders)} order${r.sales.orders === 1 ? '' : 's'}`} />
        <Figure label="Collected (verified)" value={money(c.verified)} sub={c.pending ? `${money(c.pending)} waiting for verification` : `${num(c.receipts)} receipt${c.receipts === 1 ? '' : 's'}`} tone="text-go-700" />
      </div>
      <div className="mt-4 space-y-1.5">
        <div className="flex justify-between text-xs"><span className="text-paper-500">Collected of booked</span><span className="font-semibold tabular-nums text-ink-900">{r.sales.value ? Math.round((c.verified / r.sales.value) * 100) : 0}%</span></div>
        <Meter value={c.verified} max={r.sales.value} tone="bg-go-500" label="Collected of booked" />
        {outstanding > 0 && <div className="text-xs text-gold-700 font-medium">{money(outstanding)} still to collect</div>}
      </div>
      {r.sales.byType.length > 0 && (
        <div className="mt-5">
          <div className="text-xs font-semibold text-paper-500 mb-2">Orders by client type</div>
          <ul className="space-y-1.5">
            {r.sales.byType.map((t) => (
              <li key={t.type} className="flex items-center gap-2 text-sm">
                <span className="capitalize text-ink-950 font-medium">{t.type}</span>
                {t.countsToTarget && <span className="text-[10px] font-semibold rounded-full bg-go-50 text-go-700 px-1.5 py-0.5">counts to target</span>}
                <span className="ml-auto tabular-nums text-xs text-paper-500">{t.count} order{t.count === 1 ? '' : 's'}</span>
                <span className="tabular-nums font-semibold text-ink-950 w-20 text-right">{money(t.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.sales.pendingApproval > 0 && (
        <p className="mt-4 text-xs text-paper-500 flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {r.sales.pendingApproval} order{r.sales.pendingApproval === 1 ? ' is' : 's are'} waiting for approval and not counted yet.</p>
      )}
    </Card>
  );
}

/* ── Calls & leads ─────────────────────────────────────────────────────────────── */
function CallsCard({ r }) {
  const c = r.calling; const l = r.leads;
  return (
    <Card title="Calls and leads" icon={PhoneCall}>
      <div className="grid grid-cols-3 gap-3">
        <Figure label="Calls made" value={num(c.total)} sub={`${c.perDay} a day`} />
        <Figure label="Conversations" value={num(c.connected)} sub="Client answered" />
        <Figure label="Talk time" value={talkLine({ talk: c.talkSeconds, timed: c.timedCalls, about: c.aboutSeconds, picked: c.connected })} />
      </div>
      <div className="mt-4 space-y-1.5">
        <div className="flex justify-between text-xs"><span className="text-paper-500">Calls vs goal</span><span className="font-semibold tabular-nums text-ink-900">{num(c.total)} / {num(c.goal)}</span></div>
        <Meter value={c.total} max={c.goal} label="Calls against goal" />
      </div>
      <div className="mt-4 space-y-1.5">
        <div className="flex justify-between text-xs"><span className="text-paper-500">Assigned leads contacted</span><span className="font-semibold tabular-nums text-ink-900">{num(l.contacted)} / {num(l.assigned)}</span></div>
        <Meter value={l.contacted} max={l.assigned} tone="bg-go-500" label="Leads contacted" />
        {l.uncontacted > 0 && <div className="text-xs text-gold-700 font-medium">{num(l.uncontacted)} lead{l.uncontacted === 1 ? '' : 's'} still waiting for a first call</div>}
      </div>
      {c.toProspect > 0 && <p className="mt-4 text-xs text-paper-500">{c.toProspect} call{c.toProspect === 1 ? '' : 's'} turned into a prospect.</p>}
    </Card>
  );
}

/* ── Pipeline ──────────────────────────────────────────────────────────────────── */
function PipelineCard({ r }) {
  const p = r.pipeline;
  const rows = [
    { icon: Users, label: 'New prospects', value: p.prospectsAdded, sub: `${p.prospectsActive} active in your pipeline` },
    { icon: CheckCircle2, label: 'Deals won', value: p.prospectsWon, tone: 'text-go-700' },
    { icon: CalendarDays, label: 'Meetings held', value: p.meetingsHeld, sub: p.meetings ? `${p.meetings} booked${p.meetingsMissed ? `, ${p.meetingsMissed} missed` : ''}` : 'None booked' },
    { icon: Clock, label: 'Follow-ups done', value: p.followupsDone, sub: p.followups ? `of ${p.followups} due${p.followupsMissed ? `, ${p.followupsMissed} missed` : ''}` : 'None due' },
    { icon: FileText, label: 'Quotations sent', value: p.quotations },
  ];
  return (
    <Card title="Prospects and meetings" icon={TrendingUp}>
      <ul className="space-y-3">
        {rows.map((x) => (
          <li key={x.label} className="flex items-center gap-3">
            <span className="h-8 w-8 rounded-lg bg-paper-50 text-paper-500 flex items-center justify-center shrink-0"><x.icon className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-sm text-ink-950 font-medium">{x.label}</div>
              {x.sub && <div className="text-xs text-paper-500">{x.sub}</div>}
            </div>
            <div className={`font-display text-xl font-bold tabular-nums ${x.tone || 'text-ink-950'}`}>{num(x.value)}</div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ── Attendance calendar ───────────────────────────────────────────────────────── */
function AttendanceCard({ a, unit = 'month' }) {
  const lead = a.calendar.length ? a.calendar[0].weekday : 0;
  const legend = ['PRESENT', 'HALF_DAY', 'LEAVE', 'ABSENT', 'OFF'];
  return (
    <Card title="Attendance" icon={CalendarCheck}>
      {!a.tracked ? (
        <p className="text-sm text-paper-500">No attendance is recorded {THIS_UNIT[unit] || 'this month'}, so it is not part of the score.</p>
      ) : (
        <div className={`grid gap-5 sm:items-start ${a.calendar.length ? 'sm:grid-cols-[minmax(0,260px)_1fr]' : ''}`}>
          {a.calendar.length > 0 && (
          <div>
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-paper-400 mb-1">{WEEKDAYS.map((d, i) => <span key={i}>{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: lead }).map((_, i) => <span key={`b${i}`} />)}
              {a.calendar.map((d) => {
                const look = d.future ? { cls: 'bg-white ring-1 ring-paper-200 text-paper-300', label: 'Upcoming' } : (ATTENDANCE_LOOK[d.status] || { cls: 'bg-paper-50 text-paper-400 ring-1 ring-paper-200', label: 'Not marked' });
                return (
                  <span key={d.day} title={`${d.day}: ${look.label}${d.late ? `, late login${d.loginTime ? ` at ${d.loginTime}` : ''}` : ''}`} className={`relative aspect-square rounded-lg text-[11px] font-semibold flex items-center justify-center tabular-nums ${look.cls} ${d.today ? 'ring-2 ring-ink-950 ring-offset-1' : ''}`}>{d.day}{d.late && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-gold-500 ring-1 ring-white" />}</span>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
              {legend.map((k) => <span key={k} className="flex items-center gap-1 text-[11px] text-paper-500"><span className={`h-2.5 w-2.5 rounded ${ATTENDANCE_LOOK[k].cls.split(' ')[0]}`} />{ATTENDANCE_LOOK[k].label}</span>)}
              {a.lateDays > 0 && <span className="flex items-center gap-1 text-[11px] text-paper-500"><span className="h-1.5 w-1.5 rounded-full bg-gold-500" />Late login</span>}
            </div>
          </div>
          )}
          <div className={`grid grid-cols-2 gap-4 ${a.calendar.length ? '' : 'sm:grid-cols-4'}`}>
            <Figure label="Days present" value={`${a.workedDays}/${a.expectedDays}`} sub="working days so far" tone="text-go-700" />
            <Figure label="Late logins" value={a.lateDays || 0} sub={a.lateDays ? `avg ${a.avgLateMinutes} min late · half credit` : 'on time every day'} tone={a.lateDays ? 'text-gold-700' : undefined} />
            <Figure label="Current streak" value={`${a.streak} day${a.streak === 1 ? '' : 's'}`} sub={`Best: ${a.bestStreak}`} />
            <Figure label="Leave / absent" value={`${a.leaveDays} / ${a.absentDays}`} sub="days" />
          </div>
        </div>
      )}
    </Card>
  );
}

/* ── Six-month trend (one series, so no legend; hover for details) ─────────────── */
function TrendCard({ trend, title = 'Last six months', span = 'six months' }) {
  const [hover, setHover] = useState(null);
  const shown = hover ?? trend.length - 1;
  const t = trend[shown];
  const scored = trend.filter((m) => m.score != null);
  const best = scored.reduce((b, m) => (!b || m.score > b.score ? m : b), null);
  return (
    <Card title={title} icon={TrendingUp}>
      <div className="flex items-baseline justify-between gap-2 min-h-[44px]">
        <div>
          <div className="text-xs text-paper-500">{t.label}</div>
          <div className="font-display text-2xl font-bold tabular-nums text-ink-950">{t.score ?? '–'} <span className="text-sm font-medium text-paper-500">score</span></div>
        </div>
        <div className="text-right text-xs text-paper-500">Sales <span className="block font-display text-base font-bold text-ink-950 tabular-nums">{money(t.sales)}</span></div>
      </div>
      <div className="mt-3 h-44 lg:h-56 flex items-end gap-2 sm:gap-3 border-b border-paper-200" onMouseLeave={() => setHover(null)}>
        {trend.map((m, i) => {
          const tone = scoreTone(m.score);
          return (
            <button
              key={m.month}
              type="button"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${m.label}: score ${m.score ?? 'none'}, sales ${money(m.sales)}`}
              className="group relative flex-1 h-full flex items-end justify-center focus:outline-none"
            >
              <span className="absolute inset-x-0 text-center text-[11px] font-semibold tabular-nums text-paper-600" style={{ bottom: `calc(${Math.max(4, m.score ?? 4)}% + 4px)` }}>{m.score ?? ''}</span>
              <span
                className={`w-full max-w-[40px] rounded-t-[4px] transition-opacity ${m.score == null ? 'bg-paper-200' : TONE_BAR[tone]} ${shown === i ? 'opacity-100' : 'opacity-45 group-hover:opacity-80'} ${m.current ? 'ring-2 ring-offset-2 ring-ink-950/80' : ''}`}
                style={{ height: `${Math.max(4, m.score ?? 4)}%` }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2 sm:gap-3">
        {trend.map((m) => <span key={m.month} className={`flex-1 text-center text-[11px] ${m.current ? 'font-semibold text-ink-950' : 'text-paper-500'}`}>{m.label.slice(0, 3)}</span>)}
      </div>
      {scored.length > 1 && (
        <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl bg-paper-50 p-3.5">
          <Figure label="Average score" value={Math.round(scored.reduce((s, m) => s + m.score, 0) / scored.length)} />
          <Figure label="Best month" value={best.score} sub={best.label} tone="text-go-700" />
          <Figure label="Total sales" value={money(trend.reduce((s, m) => s + (m.sales || 0), 0))} sub={span} />
        </div>
      )}
    </Card>
  );
}

/* ── Badges ────────────────────────────────────────────────────────────────────── */
function Badges({ badges }) {
  if (!badges.length) return null;
  return (
    <section aria-label="Badges earned this month" className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 snap-x">
      {badges.map((b) => {
        const Icon = BADGE_ICON[b.key] || Award;
        return (
          <div key={b.key} className="snap-start shrink-0 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-gold-50 to-white ring-1 ring-gold-200 pl-3 pr-4 py-2.5">
            <span className="h-10 w-10 rounded-full bg-gold-400 text-white flex items-center justify-center shadow-sm shadow-gold-500/40"><Icon className="h-5 w-5" /></span>
            <div>
              <div className="text-sm font-semibold text-ink-950 whitespace-nowrap">{b.label}</div>
              <div className="text-xs text-paper-500 whitespace-nowrap">{b.detail}</div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ── Team ranking ──────────────────────────────────────────────────────────────── */
function Leaderboard({ rows, selected, onPick, loading }) {
  if (loading) return <Card title="Team ranking" icon={Trophy}><div className="h-40 rounded-2xl bg-paper-50 animate-pulse" /></Card>;
  if (!rows?.length) return null;
  const MEDAL = ['bg-gold-400 text-white', 'bg-paper-300 text-paper-900', 'bg-gold-700 text-white'];
  return (
    <Card title="Team ranking" icon={Trophy}>
      <ol className="space-y-1">
        {rows.map((p, i) => {
          const tone = scoreTone(p.score);
          return (
            <li key={p._id}>
              <button
                type="button"
                onClick={() => onPick(p._id)}
                className={`w-full grid grid-cols-[28px_auto_1fr_auto] items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-colors ${String(selected) === String(p._id) ? 'bg-ink-50 ring-1 ring-ink-200' : 'hover:bg-paper-50'}`}
              >
                <span className={`h-7 w-7 rounded-full text-xs font-bold flex items-center justify-center ${i < 3 && p.score != null ? MEDAL[i] : 'bg-paper-100 text-paper-500'}`}>{i + 1}</span>
                <UserAvatar name={p.name} photo={p.profileImage} size={36} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink-950 truncate">{p.name}</span>
                  <span className="block text-xs text-paper-500 truncate">{p.target ? `${Math.round(p.targetPercent || 0)}% of target · ` : ''}{money(p.sales)} sales · {num(p.calls)} calls</span>
                </span>
                <span className={`font-display text-xl font-bold tabular-nums ${TONE_TEXT[tone]}`}>{p.score ?? '–'}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/* ── Custom dates: totals for the chosen days and the change from the days before ── */
function PeriodSummary({ r }) {
  const prev = r.compare.previousScore;
  const delta = r.score != null && prev != null ? r.score - prev : null;
  return (
    <Card title={r.period?.label || 'Chosen dates'} icon={CalendarDays}>
      <p className="text-sm text-paper-500">{r.period?.days} day{r.period?.days === 1 ? '' : 's'}, compared with the {r.period?.days} days just before.</p>
      <div className="mt-4 flex items-end gap-4">
        <div>
          <div className="text-xs text-paper-500">Score</div>
          <div className="font-display text-4xl font-bold tabular-nums text-ink-950">{r.score ?? '–'}</div>
        </div>
        <div className="pb-1.5 text-sm">
          <div className="text-xs text-paper-500">Days before</div>
          <span className="font-semibold tabular-nums text-ink-950">{prev ?? '–'}</span>
          {delta != null && delta !== 0 && <span className={`ml-2 font-semibold ${delta > 0 ? 'text-go-700' : 'text-stop-700'}`}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta)}</span>}
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl bg-paper-50 p-3.5">
        <Figure label="Booked" value={money(r.sales.value)} sub={`${num(r.sales.orders)} order${r.sales.orders === 1 ? '' : 's'}`} />
        <Figure label="Collected" value={money(r.collection.verified)} sub="verified" tone="text-go-700" />
        <Figure label="Calls" value={num(r.calling.total)} sub={`${num(r.calling.connected)} conversations`} />
        <Figure label="Meetings held" value={num(r.pipeline.meetingsHeld)} sub={`${num(r.pipeline.followupsDone)} follow-ups done`} />
      </div>
    </Card>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────────────── */
export default function PerformanceDashboard() {
  const { user } = useAuth();
  const token = user?.token;
  const [period, setPeriod] = useState(() => ({ kind: 'month', month: monthKey() }));
  const q = periodQuery(period);
  const [person, setPerson] = useState('');

  // Leaders (management, HR, managers) open on the whole team; picking a person opens their report.
  const deskLeader = DESK_LEADER_ROLES.includes(user?.role);
  const people = useRemote('/performance/people', token);
  const teamView = deskLeader && !person;
  const subject = teamView ? null : (person || user?._id);
  const report = useRemote(subject ? `/performance/report?${q}&employee=${subject}&tz=${encodeURIComponent(TZ)}` : null, token);
  const team = useRemote(teamView || (people.data?.length || 0) > 1 ? `/performance/team?${q}&tz=${encodeURIComponent(TZ)}` : null, token);

  // Desk time (calls, meetings, breaks, lunch) is only for HR, management and managers.
  const desk = useRemote(deskLeader && subject ? `/performance/desk-time?${q}&employee=${subject}&tz=${encodeURIComponent(TZ)}` : null, token);
  const deskTeam = useRemote(deskLeader ? `/performance/desk-time/team?${q}&tz=${encodeURIComponent(TZ)}` : null, token);

  // The year section follows the chosen period until its own year arrows are used. In a new year with
  // nothing in it yet, it opens the last year that has sales.
  const periodYear = Number(period.year || String(period.month || period.from).slice(0, 4));
  const [yearPick, setYearPick] = useState(null);
  const yearPath = (y) => `/performance/year?year=${y}${subject ? `&employee=${subject}` : ''}&tz=${encodeURIComponent(TZ)}`;
  const asked = useRemote(yearPath(yearPick || periodYear), token);
  const nothing = !yearPick && asked.data && !asked.loading && asked.data.latestYear && asked.data.people.every((p) => p.months.every((m) => !m.value && !m.target));
  const older = useRemote(nothing ? yearPath(asked.data.latestYear) : null, token);
  const yearly = nothing ? older : asked;
  const changePeriod = (p) => { setPeriod(p); setYearPick(null); };
  const yearBoard = (roles, who) => {
    const people = (yearly.data?.people || []).filter((p) => !roles || roles.includes(p.role));
    return (
      <YearBoard d={yearly.data} people={people} loading={yearly.loading} error={yearly.error} who={who} year={{ moved: nothing ? periodYear : null }} onYear={setYearPick}
        onOpenMonth={(month) => { changePeriod({ kind: 'month', month }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} onPick={pick} canSetTarget={TARGET_SETTERS.includes(user?.role)} />
    );
  };

  const r = report.data;
  const isMe = String(subject) === String(user?._id);
  const pick = (id) => { setPerson(id); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const unitText = period.kind === 'year' ? 'this year' : period.kind === 'custom' ? 'in these dates' : 'this month';


  return (
    <div className="mx-auto max-w-[1280px] space-y-5 sm:space-y-6 pb-10">
      <style>{`
        .perf-dial { transition: stroke-dasharray 1.1s cubic-bezier(.2,.8,.2,1); }
        .perf-grow { transition: width .9s cubic-bezier(.2,.8,.2,1); }
        @media (prefers-reduced-motion: reduce) { .perf-dial, .perf-grow { transition: none; } }
      `}</style>

      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        {teamView ? (
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-[52px] w-[52px] shrink-0 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: 'linear-gradient(135deg, #393185 0%, #2559A7 55%, #1479C2 100%)' }}><Trophy className="h-6 w-6" /></span>
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950 truncate">Team performance</h1>
              <p className="text-sm text-paper-500 truncate">Everyone ranked by score. Click a person for their full report.</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 min-w-0">
            {deskLeader && (
              <button type="button" onClick={() => setPerson('')} className="h-11 shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 bg-white hover:bg-paper-50" aria-label="Back to the whole team">
                <ArrowRight className="h-4 w-4 rotate-180" />Team
              </button>
            )}
            <UserAvatar name={r?.person.name || user?.name} photo={r?.person.profileImage ?? (isMe ? user?.profileImage : null)} size={52} />
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950 truncate">{isMe ? 'My performance' : `${r?.person.name || '…'}`}</h1>
              <p className="text-sm text-paper-500 truncate">{r ? `${ROLE_LABEL(r.person.role)}${r.person.department ? ` · ${r.person.department}` : ''}` : 'Loading…'}</p>
            </div>
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
          {(people.data?.length || 0) > 1 && (
            <PersonPicker people={people.data} value={teamView ? '' : (subject || '')} me={user?._id} wholeTeam={deskLeader} onChange={(id) => setPerson(id)} />
          )}
          <PeriodPicker value={period} onChange={changePeriod} />
        </div>
      </header>

      {teamView && (
        <>
          <TeamOverview rows={team.data} loading={team.loading} error={team.error} truncated={team.extra?.truncated} onPick={pick} unitText={unitText} renderYear={(g) => yearBoard(g.roles, g.label)} />
          {deskTeam.data && <DeskTimeTeam d={deskTeam.data} loading={deskTeam.loading} selected={null} onPick={pick} unitText={unitText} />}
        </>
      )}

      {report.error && !report.loading && (
        <div className="rounded-2xl bg-stop-50 text-stop-700 p-4 text-sm flex items-center gap-2" role="alert"><AlertCircle className="h-4 w-4" /> {report.error}</div>
      )}

      {report.loading && !r && (
        <div className="space-y-5" aria-busy="true" aria-label="Loading performance">
          <div className="h-[360px] rounded-[28px] bg-ink-950/90 animate-pulse" />
          <div className="grid gap-5 lg:grid-cols-2"><div className="h-72 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-72 rounded-3xl bg-paper-100 animate-pulse" /></div>
        </div>
      )}

      {r && (
        <div className={`space-y-5 sm:space-y-6 transition-opacity ${report.loading ? 'opacity-60' : ''}`}>
          <Hero r={r} isMe={isMe} />
          <Badges badges={r.badges} />
          {yearBoard(null, isMe ? 'Your months' : r.person.name)}
          <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <Factors factors={r.factors} />
            {r.trend.length > 0 ? (
              <TrendCard trend={r.trend} title={r.period?.kind === 'year' ? `Score in ${r.period.label}` : 'Last six months'} span={r.period?.kind === 'year' ? r.period.label : 'six months'} />
            ) : (
              <PeriodSummary r={r} />
            )}
          </div>
          <div className="grid gap-5 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
            <SalesCard r={r} />
            <CallsCard r={r} />
            <PipelineCard r={r} />
          </div>
          <div className="grid gap-5 sm:gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <AttendanceCard a={r.attendance} unit={r.unit} />
            <Leaderboard rows={team.data} selected={subject} onPick={pick} loading={team.loading && !team.data} />
          </div>
          {deskLeader && (
            <>
              <DeskTimeCard d={desk.data} loading={desk.loading} error={desk.error} unitText={THIS_UNIT[r.unit] || 'in this period'} />
              <DeskTimeTeam d={deskTeam.data} loading={deskTeam.loading} selected={subject} onPick={pick} unitText={THIS_UNIT[r.unit] || 'in this period'} />
            </>
          )}
          <p className="text-xs text-paper-500 flex items-start gap-1.5">
            <ArrowRight className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            Score weights: sales {r.rules.weights.sales}, collections {r.rules.weights.collection}, attendance {r.rules.weights.attendance}, calls {r.rules.weights.calls}, leads {r.rules.weights.leads}, pipeline {r.rules.weights.pipeline}. Parts that don't apply to the chosen period are left out and the rest are scaled up. Only {r.rules.targetOrderTypes.join(' and ')} orders count toward the sales target.
          </p>
        </div>
      )}
    </div>
  );
}
