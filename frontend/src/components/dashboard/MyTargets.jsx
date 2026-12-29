// "Your targets" at the top of a person's own dashboard: whatever has been set for them, how far
// they are, and what is needed each day to get there. It loads on its own, so it shows even when
// nothing has been sold yet, and it does not change with the dashboard's year or month.
import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, RefreshCw, Target } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { targetApi } from '../../services/api';
import { formatINRConcise } from '../../utils/numberFormatters';

const KIND = {
  'Revenue Target': { name: 'Sales', money: true },
  'Collection Target': { name: 'Collection', money: true },
  'Client Visits Target': { name: 'Client visits', one: 'visit', many: 'visits' },
  'Appointments Target': { name: 'Meetings', one: 'meeting', many: 'meetings' },
  'Calls Target': { name: 'Calls', one: 'call', many: 'calls' },
  'Quotations Target': { name: 'Quotations', one: 'quotation', many: 'quotations' },
  'Follow-Up Target': { name: 'Follow-ups', one: 'follow-up', many: 'follow-ups' },
  'Conversion Target': { name: 'Conversions' },
  'Team Performance Target': { name: 'Team performance' },
};
const kindOf = (t) => KIND[t.type] || { name: t.title };
const amount = (t, v) => (kindOf(t).money ? formatINRConcise(Math.round(v)) : Math.round(v).toLocaleString('en-IN'));
const withUnit = (t, v) => { const k = kindOf(t); return `${amount(t, v)}${k.many ? ` ${Math.round(v) === 1 ? k.one : k.many}` : ''}`; };
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

const read = (t) => {
  const left = Math.max(0, t.goal - t.done);
  const reached = left === 0;
  const gap = t.done - t.expected;
  return {
    left, reached, gap,
    pct: Math.floor((t.done / t.goal) * 100),
    mark: Math.min(100, (t.expected / t.goal) * 100),
    perDay: kindOf(t).money ? left / t.daysLeft : Math.ceil(left / t.daysLeft),
    // Typed-in progress says nothing about today, so only counted targets are judged on pace.
    paced: !reached && t.counted && t.expected > 0,
    behind: !reached && t.counted && Math.round(gap) < 0,
  };
};
const leftText = (t) => (t.daysLeft === 1 ? 'Last day today' : `${days(t.daysLeft)} left`);

function Track({ t, dark, className = 'h-3' }) {
  const r = read(t);
  const fill = r.reached ? 'from-[#4ADE80] to-[#22C55E]' : dark ? 'from-[#4BE3FF] to-[#38BDF8]' : 'from-[#4BE3FF] to-[#0E8FC6]';
  return (
    <div className="relative" role="progressbar" aria-valuenow={Math.min(100, r.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${kindOf(t).name} target, ${r.pct}% done`}>
      <div className={`${className} overflow-hidden rounded-full ${dark ? 'bg-white/15' : 'bg-slate-200/80'}`}>
        <div className={`h-full rounded-full bg-gradient-to-r ${fill} transition-[width] duration-500 motion-reduce:transition-none`} style={{ width: `${Math.min(100, Math.max(r.pct, t.done > 0 ? 2 : 0))}%` }} />
      </div>
      {r.paced && <span aria-hidden className={`absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full ${dark ? 'bg-white' : 'bg-slate-700'}`} style={{ left: `${r.mark}%` }} />}
    </div>
  );
}

const Fact = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-xs text-indigo-100">{label}</dt>
    <dd className="mt-0.5 text-lg font-semibold tabular-nums text-white sm:text-xl">{value}</dd>
  </div>
);

function Lead({ t, field, alone }) {
  const r = read(t);
  const pace = r.reached ? 'Target reached. Well done.'
    : !t.counted ? 'Progress is updated by the person who set it.'
    : r.behind ? `${withUnit(t, -r.gap)} behind an even pace`
    : Math.round(r.gap) > 0 ? `${withUnit(t, r.gap)} ahead of an even pace` : 'On pace';
  return (
    <article className={`grid min-w-0 gap-5 rounded-3xl bg-gradient-to-br from-[#26357D] via-[#304294] to-[#393185] p-5 text-white shadow-[0_18px_40px_-20px_rgba(48,66,148,0.9)] sm:p-6 ${alone ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-8' : 'xl:col-span-2'}`}>
      <div className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-white">{kindOf(t).name} target</h3>
          <p className="mt-0.5 break-words text-sm text-indigo-100">{t.title}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${r.reached ? 'bg-green-300 text-green-950' : 'bg-white/15 text-white'}`}>{r.reached ? 'Reached' : leftText(t)}</span>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p className="tabular-nums"><span className="text-4xl font-bold leading-none sm:text-5xl">{amount(t, t.done)}</span><span className="ml-2 text-base text-indigo-100">of {withUnit(t, t.goal)}</span></p>
        <p className="text-2xl font-semibold tabular-nums">{r.pct}%</p>
      </div>
      <div className="mt-4"><Track t={t} dark /></div>
      <p className="mt-3 flex items-center gap-2 text-sm font-medium text-white">
        {r.reached ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-300" aria-hidden /> : t.counted && <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${r.behind ? 'bg-amber-300' : 'bg-green-300'}`} />}
        {pace}
      </p>
      {r.paced && <p className="mt-1 text-xs text-indigo-100">The white line is where an even pace would be by today.</p>}
      </div>

      <div className={`border-t border-white/15 pt-4 ${alone ? 'lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0' : ''}`}>
      <dl className={`grid grid-cols-3 gap-3 ${alone ? 'lg:grid-cols-2 lg:gap-y-4' : ''}`}>
        <Fact label="Still to go" value={r.reached ? 'Nothing' : amount(t, r.left)} />
        <Fact label="Needed a day" value={r.reached ? '–' : amount(t, r.perDay)} />
        <Fact label="Ends" value={day(t.endDate)} />
      </dl>
      {(t.notes || t.setBy || (field && kindOf(t).money)) && (
        <div className="mt-4 space-y-1 text-xs text-indigo-100">
          {t.notes && <p className="break-words text-sm text-white">{t.notes}</p>}
          {field && t.type === 'Revenue Target' && <p>Counts half the value of every order from clients you met.</p>}
          {t.setBy && <p>Set by {t.setBy}</p>}
        </div>
      )}
      </div>
    </article>
  );
}

function Row({ t }) {
  const r = read(t);
  return (
    <li className="rounded-2xl border border-white/80 bg-white/75 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-semibold text-slate-900">{kindOf(t).name}</span>
        <span className="shrink-0 text-sm tabular-nums text-slate-700"><b className="text-slate-900">{amount(t, t.done)}</b> of {amount(t, t.goal)}</span>
      </div>
      <div className="mt-2.5"><Track t={t} className="h-2" /></div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-slate-700">
        {r.reached ? <span className="inline-flex items-center gap-1 font-semibold text-green-800"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />Reached</span>
          : <span>{withUnit(t, r.perDay)} a day needed{r.behind ? ', behind pace' : ''}</span>}
        <span>{leftText(t)}</span>
      </p>
    </li>
  );
}

const Next = ({ t }) => (
  <li className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/50 p-4">
    <CalendarClock className="h-5 w-5 shrink-0 text-indigo-700" aria-hidden />
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold text-slate-900">{kindOf(t).name}: {withUnit(t, t.goal)}</span>
      <span className="block text-xs text-slate-700">{t.startsIn === 1 ? 'Starts tomorrow' : `Starts in ${days(t.startsIn)}`}, {day(t.startDate)} to {day(t.endDate)}</span>
    </span>
  </li>
);

/** showEmpty: say so when nothing is set (sales people); other roles see the panel only when they have a target. */
export default function MyTargets({ showEmpty = false, className = '' }) {
  const { user } = useAuth();
  const [state, setState] = useState({ rows: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user?.token) return undefined;
    let live = true;
    const load = () => targetApi.mine(user.token)
      .then((r) => { if (live) setState({ rows: r?.data || [], error: '' }); })
      .catch((e) => { if (live) setState((s) => ({ ...s, error: e?.message || 'Please try again.' })); });
    load();
    // A target set while this page was in the background shows on coming back to it.
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => { live = false; document.removeEventListener('visibilitychange', back); };
  }, [user?.token, attempt]);

  const { rows, error } = state;
  if (!rows) {
    if (error) {
      return (
        <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 ${className}`}>
          <span>Your targets could not be loaded. {error}</span>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-amber-100"><RefreshCw className="h-4 w-4" aria-hidden />Try again</button>
        </div>
      );
    }
    return showEmpty ? <div role="status" aria-label="Loading your targets" className={`h-24 animate-pulse rounded-3xl bg-white/60 motion-reduce:animate-none ${className}`} /> : null;
  }
  if (!rows.length) {
    return showEmpty ? (
      <p className={`flex items-center gap-3 rounded-2xl border border-white/80 bg-white/60 px-4 py-3 text-sm text-slate-700 ${className}`}>
        <Target className="h-5 w-5 shrink-0 text-indigo-700" aria-hidden />No target is set for you yet. It shows here as soon as your admin or manager sets one.
      </p>
    ) : null;
  }

  const running = rows.filter((t) => t.started);
  const next = rows.filter((t) => !t.started);
  // Money first, and one still to reach before one already done.
  const lead = [...running].sort((a, b) => read(a).reached - read(b).reached || Boolean(kindOf(b).money) - Boolean(kindOf(a).money))[0];
  const rest = running.filter((t) => t !== lead);
  const side = rest.length + next.length > 0;
  return (
    <section aria-label="Your targets" className={`min-w-0 ${className}`}>
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Your targets</h2>
      <div className={`grid min-w-0 items-start gap-4 ${lead && side ? 'xl:grid-cols-3' : ''}`}>
        {lead && <Lead t={lead} field={user?.role === 'FIELD_EXEC'} alone={!side} />}
        {side && (
          <ul className={`grid min-w-0 gap-3 sm:grid-cols-2 ${lead ? 'xl:grid-cols-1' : ''}`}>
            {rest.map((t) => <Row key={t.id} t={t} />)}
            {next.map((t) => <Next key={t.id} t={t} />)}
          </ul>
        )}
      </div>
    </section>
  );
}
