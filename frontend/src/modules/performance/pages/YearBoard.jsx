// A year of targets and sales, for one person or the whole team: chart, year card, month cards
// and (for a team) everyone's months side by side. Figures come from /performance/year.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, IndianRupee, MessageCircle, Phone, Target, UserPlus } from 'lucide-react';
import UserAvatar from '../../../components/common/UserAvatar';
import { money, num, BANDS, bandOf, TYPE_GROUPS, addUp, percentText, reached, MONTHS_SHORT, ROLE_LABEL } from './perfFormat';

const TARGET_BAR = '#A9C6E8';
const NO_TARGET_BAR = '#8D97AD';
const monthName = (key) => `${MONTHS_SHORT[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;
const orders = (n) => `${num(n)} ${n === 1 ? 'order' : 'orders'}`;

/** A round number at or above n, for the top of the chart. */
const niceTop = (n) => {
  if (n <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(n));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((x) => x * unit).find((x) => x >= n);
};

/** Progress that passes through the colour steps. Reaches 100% at the end, or 200% once the target is passed. */
function BandBar({ percent, className = 'h-3' }) {
  const scale = percent > 100 ? 200 : 100;
  const upTo = Math.min(percent || 0, scale);
  const parts = BANDS.map((b, i) => ({ ...b, start: i ? BANDS[i - 1].max : 0, end: Math.min(b.max, upTo) })).filter((b) => b.end > b.start);
  return (
    <div className={`relative overflow-hidden rounded-full bg-paper-100 ${className}`} role="img" aria-label={percent == null ? 'No target set' : `${percentText(percent)} of target`}>
      {parts.map((b) => <span key={b.label} className="absolute inset-y-0 border-r-2 border-white last:border-0" style={{ left: `${(b.start / scale) * 100}%`, width: `${((b.end - b.start) / scale) * 100}%`, background: b.solid }} />)}
    </div>
  );
}

function PercentChip({ percent }) {
  if (percent == null) return <span className="rounded-lg bg-paper-100 px-2 py-0.5 text-xs font-semibold text-paper-600">No target set</span>;
  const b = bandOf(percent);
  return <span className="rounded-lg px-2 py-0.5 text-sm font-bold tabular-nums" style={{ background: b.tint, color: b.text }}>{percentText(percent)}</span>;
}

/* ── Chart: target and achieved, side by side for each month ───────────────────── */
function MonthChart({ months, thisMonth, selected, onSelect }) {
  const [hover, setHover] = useState(null);
  const bar = reached;
  const top = niceTop(Math.max(...months.map((m) => Math.max(m.target, bar(m)))));
  const at = months.find((m) => m.key === (hover || selected));
  const future = at.key > thisMonth;
  return (
    <div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-paper-50 px-4 py-3 sm:grid-cols-4 lg:grid-cols-[1.1fr_1fr_1fr_1fr_1fr]" aria-live="polite">
        <div className="col-span-2 flex items-center gap-2 sm:col-span-4 lg:col-span-1">
          <dt className="font-display text-lg font-bold text-ink-950">{monthName(at.key)}</dt>
          <dd>{future ? <span className="text-xs font-semibold text-paper-500">Upcoming</span> : <PercentChip percent={at.percent} />}</dd>
        </div>
        {[['Target', at.target ? money(at.target) : 'Not set'], ['Achieved', money(bar(at))], ['All sales', money(at.value)], ['Orders', num(at.orders)]].map(([k, v]) => (
          <div key={k}><dt className="text-xs text-paper-500">{k}</dt><dd className="font-display text-base font-bold tabular-nums text-ink-950">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-6 flex">
        <div className="relative w-12 shrink-0 text-right text-[11px] tabular-nums text-paper-500" aria-hidden="true">
          {[1, 0.75, 0.5, 0.25, 0].map((f) => <span key={f} className="absolute right-2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(1 - f) * 100}%` }}>{f ? money(top * f) : '₹0'}</span>)}
        </div>
        <div className="relative h-56 min-w-0 flex-1 sm:h-64" onMouseLeave={() => setHover(null)}>
          {[0, 25, 50, 75, 100].map((y) => <span key={y} aria-hidden="true" className={`absolute inset-x-0 border-t ${y === 100 ? 'border-paper-300' : 'border-paper-100'}`} style={{ top: `${y}%` }} />)}
          <div className="absolute inset-0 flex">
            {months.map((m) => {
              const got = bar(m);
              const high = Math.max(m.target, got) / top;
              return (
                <button key={m.key} type="button" onClick={() => onSelect(m.key)} onMouseEnter={() => setHover(m.key)} onFocus={() => setHover(m.key)} onBlur={() => setHover(null)}
                  aria-pressed={selected === m.key} aria-label={`${monthName(m.key)}: ${m.target ? `target ${money(m.target)}, ` : 'no target, '}achieved ${money(got)}`}
                  className={`relative flex h-full flex-1 items-end justify-center gap-0.5 rounded-t-lg px-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 sm:gap-1 ${at.key === m.key ? 'bg-ink-500/[0.07]' : ''}`}>
                  {m.percent != null && m.key <= thisMonth && <span className="absolute inset-x-0 text-center text-[10px] font-bold tabular-nums sm:text-xs" style={{ bottom: `calc(${high * 100}% + 3px)`, color: bandOf(m.percent).text }}>{Math.round(m.percent)}%</span>}
                  <span className="w-full max-w-[20px] rounded-t" style={{ height: `${(m.target / top) * 100}%`, background: TARGET_BAR }} />
                  <span className="w-full max-w-[20px] rounded-t" style={{ height: `${(got / top) * 100}%`, minHeight: got ? 2 : 0, background: m.percent == null ? NO_TARGET_BAR : bandOf(m.percent).solid }} />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex pl-12" aria-hidden="true">
        {months.map((m) => <span key={m.key} className={`flex h-9 flex-1 items-start justify-center pt-2 text-[11px] sm:h-7 sm:text-xs ${m.key === thisMonth ? 'font-bold text-ink-950' : 'text-paper-600'}`}><span className="-rotate-45 sm:rotate-0">{MONTHS_SHORT[Number(m.key.slice(5)) - 1]}</span></span>)}
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-paper-600">
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: TARGET_BAR }} />Target</li>
        <li className="font-semibold text-ink-900">Achieved:</li>
        {BANDS.map((b) => <li key={b.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: b.solid }} />{b.label}</li>)}
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NO_TARGET_BAR }} />No target set</li>
      </ul>
    </div>
  );
}

/** New and Retail sales that no target covers. */
const outside = (x) => Math.round(x.achieved - reached(x));

const Line = ({ label, value, strong }) => (
  <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
    <dt className="text-paper-600">{label}</dt>
    <dd className={`text-right tabular-nums ${strong ? 'font-display text-lg font-bold text-ink-950' : 'font-semibold text-ink-950'}`}>{value}</dd>
  </div>
);

function TypeLines({ types }) {
  const rows = TYPE_GROUPS.filter((g) => types[g.key]);
  if (!rows.length) return <p className="py-2 text-sm text-paper-500">No orders.</p>;
  return (
    <ul className="divide-y divide-paper-100">
      {rows.map((g) => (
        <li key={g.key} className="flex items-baseline gap-2 py-1.5 text-sm">
          <span className="text-ink-950">{g.label}</span>
          <span className="ml-auto text-xs tabular-nums text-paper-500">{orders(types[g.key].count)}</span>
          <span className="w-20 text-right font-semibold tabular-nums text-ink-950">{money(types[g.key].value)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ── One month ─────────────────────────────────────────────────────────────────── */
function MonthCard({ m, current, onOpen, canSetTarget }) {
  const [more, setMore] = useState(false);
  return (
    <article className="flex flex-col rounded-2xl bg-white p-4 ring-1 ring-paper-200 sm:p-5" aria-label={monthName(m.key)}>
      <header className="flex items-center justify-between gap-2">
        <h4 className="font-display text-base font-bold text-ink-950">{monthName(m.key)}{current && <span className="ml-2 text-xs font-semibold text-paper-500">so far</span>}</h4>
        <PercentChip percent={m.percent} />
      </header>
      <BandBar percent={m.percent} className="mt-3 h-2.5" />
      <dl className="mt-2 divide-y divide-paper-100">
        <Line label="Target" value={m.target ? money(m.target) : canSetTarget ? <Link to="/operations/targets" className="font-semibold text-ink-600 underline underline-offset-2">Set a target</Link> : 'Not set'} />
        <Line label="Achieved" value={money(reached(m))} strong />
        <Line label="All sales" value={`${money(m.value)}, ${orders(m.orders)}`} />
      </dl>
      {more && (
        <div className="border-t border-paper-100">
          <dl className="divide-y divide-paper-100">
            {outside(m) > 0 && <Line label="New and Retail without a target" value={money(outside(m))} />}
            <Line label="Received on New and Retail" value={money(m.received)} />
            <Line label="Still due on New and Retail" value={money(m.due)} />
            {m.settled > 0 && <Line label="Settled (given up)" value={money(m.settled)} />}
            <Line label="New prospects" value={num(m.prospects)} />
            <Line label="Calls made" value={num(m.calls)} />
          </dl>
          <h5 className="mt-2 text-xs font-semibold text-paper-600">Orders by type</h5>
          <TypeLines types={m.types} />
        </div>
      )}
      <footer className="mt-auto flex items-center justify-between pt-2 text-sm font-semibold text-ink-700">
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex min-h-[44px] items-center gap-1">{more ? 'Less' : 'More'}<ChevronDown className={`h-4 w-4 transition-transform ${more ? 'rotate-180' : ''}`} /></button>
        <button type="button" onClick={() => onOpen(m.key)} className="flex min-h-[44px] items-center gap-1">Full report<ArrowRight className="h-4 w-4" /></button>
      </footer>
    </article>
  );
}

/* ── Team: every person, every month ───────────────────────────────────────────── */
function PeopleMonths({ people, thisMonth, onPick }) {
  const [all, setAll] = useState(false);
  const rows = people.map((p) => ({ ...p, total: addUp(p.months) })).filter((p) => p.total.target || p.total.value)
    .sort((a, b) => (b.total.percent ?? -1) - (a.total.percent ?? -1) || b.total.value - a.total.value);
  const shown = all ? rows : rows.slice(0, 12);
  const quiet = people.length - rows.length;
  return (
    <section className="rounded-3xl bg-white p-4 ring-1 ring-paper-200 sm:p-6" aria-labelledby="pm-h">
      <h3 id="pm-h" className="font-display text-lg font-bold text-ink-950">Every person, month by month</h3>
      <p className="mt-0.5 text-sm text-paper-500">Percent of target reached. Grey amounts are sales in a month without a target. Click a person for their full report.</p>
      <ul className="mt-4 divide-y divide-paper-100">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p.id)} className="grid w-full gap-x-4 gap-y-2 rounded-xl px-1 py-3 text-left hover:bg-paper-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-300 lg:grid-cols-[210px_minmax(0,1fr)_120px] lg:items-center">
              <span className="flex min-w-0 items-center gap-3">
                <UserAvatar name={p.name} photo={p.profileImage} size={36} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink-950">{p.name}</span><span className="block truncate text-xs text-paper-500">{ROLE_LABEL(p.role)}</span></span>
                <span className="lg:hidden"><PercentChip percent={p.total.percent} /></span>
              </span>
              <span className="grid grid-cols-6 gap-1 lg:grid-cols-12">
                {p.months.map((c) => {
                  const pc = c.target ? ((c.achieved || 0) / c.target) * 100 : null;
                  const later = c.key > thisMonth;
                  const b = pc != null && !later ? bandOf(pc) : null;
                  return (
                    <span key={c.key} className="rounded-lg px-0.5 py-1 text-center" style={{ background: b?.tint || '#F6F7FA' }} title={`${monthName(c.key)}: ${c.target ? `${money(c.achieved)} of ${money(c.target)}` : `${money(c.value)} sales, no target`}`}>
                      <span className="block text-[10px] leading-tight text-paper-600">{MONTHS_SHORT[Number(c.key.slice(5)) - 1]}</span>
                      <span className="block truncate text-xs font-bold leading-snug tabular-nums" style={{ color: b?.text || '#616880' }}>{b ? `${Math.round(pc)}%` : !later && c.value ? money(c.value).replace(' ', '') : '–'}</span>
                    </span>
                  );
                })}
              </span>
              <span className="flex items-baseline justify-between gap-2 lg:block lg:text-right">
                <span className="hidden lg:inline"><PercentChip percent={p.total.percent} /></span>
                <span className="block text-xs tabular-nums text-paper-600 lg:mt-1">{p.total.target ? `${money(p.total.toTarget)} of ${money(p.total.target)}` : `${money(p.total.value)} sales`}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {rows.length > 12 && <button type="button" onClick={() => setAll(!all)} className="min-h-[44px] rounded-xl px-4 font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">{all ? 'Show the first 12' : `Show all ${rows.length}`}</button>}
        {quiet > 0 && <span className="text-paper-500">{quiet} {quiet === 1 ? 'person has' : 'people have'} no target and no sales this year.</span>}
      </div>
    </section>
  );
}

/* ── The whole section ─────────────────────────────────────────────────────────── */
/** d: the answer of /performance/year. `people` narrows a team to the ones on screen. */
export default function YearBoard({ d, people, loading, error, year, onYear, onOpenMonth, onPick, canSetTarget, who }) {
  const [chosen, setChosen] = useState(null);
  const [all, setAll] = useState(false);
  if (error) return <div role="alert" className="rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{error}</div>;
  if (!d) return <div className="h-96 animate-pulse rounded-3xl bg-paper-100" aria-busy="true" aria-label="Loading the year" />;

  const team = !d.person;
  const months = people[0]?.months.map((c, i) => ({ key: c.key, ...addUp(people.map((p) => p.months[i])) })) || [];
  if (!months.length) return null;
  const total = addUp(people.flatMap((p) => p.months));
  const now = new Date().getFullYear();
  const empty = !total.value && !total.target;
  const lastShown = [...months].reverse().find((m) => m.key <= d.thisMonth && (m.value || m.target));
  const selected = months.some((m) => m.key === chosen) ? chosen : (months.find((m) => m.key === d.thisMonth) || lastShown || months[0]).key;
  const cards = [...months].reverse().filter((m) => m.key <= d.thisMonth && (m.value || m.target || m.prospects || m.calls || m.key === d.thisMonth));
  const withTarget = months.filter((m) => m.target);
  const salary = d.person?.salary;
  const step = 'grid h-11 w-11 place-items-center rounded-xl ring-1 ring-paper-200 bg-white text-ink-800 hover:bg-paper-50 disabled:text-paper-300';
  const activity = [[UserPlus, 'New prospects', total.prospects], [Phone, 'Calls made', total.calls], [MessageCircle, 'WhatsApp messages sent', total.messages]];

  return (
    <div className={`space-y-5 transition-opacity sm:space-y-6 ${loading ? 'opacity-60' : ''}`} data-testid="year-board">
      <section className="rounded-3xl bg-white p-4 ring-1 ring-paper-200 sm:p-6" aria-labelledby="yb-h">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="yb-h" className="font-display text-xl font-bold text-ink-950">Target and achieved in {d.year}</h2>
            <p className="mt-0.5 text-sm text-paper-500">{who}{team ? ', people working here now' : ''}. Only New and Retail orders count toward the target.</p>
          </div>
          <div className="flex items-center gap-2" role="group" aria-label="Year">
            <button type="button" className={step} onClick={() => onYear(d.year - 1)} disabled={d.year <= 2015} aria-label={`Show ${d.year - 1}`}><ChevronLeft className="h-4 w-4" /></button>
            <span className="min-w-[52px] text-center font-display text-lg font-bold tabular-nums text-ink-950">{d.year}</span>
            <button type="button" className={step} onClick={() => onYear(d.year + 1)} disabled={d.year >= now} aria-label={`Show ${d.year + 1}`}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
        {year.moved && <p className="mb-4 rounded-xl bg-ink-50 px-3.5 py-2.5 text-sm text-ink-800">{year.moved} has no sales or targets yet, so this shows {d.year}.</p>}
        {empty ? (
          <div className="rounded-2xl bg-paper-50 px-5 py-10 text-center text-sm text-paper-600">
            <p>No targets or sales in {d.year}. The chart fills as orders are booked and targets are set.</p>
            {canSetTarget && <Link to="/operations/targets" className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-ink-800 px-4 font-semibold text-white"><Target className="h-4 w-4" />Set targets</Link>}
          </div>
        ) : <MonthChart months={months} thisMonth={d.thisMonth} selected={selected} onSelect={setChosen} />}
      </section>

      {!empty && (
        <>
          <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <section className="rounded-3xl bg-white p-4 ring-1 ring-paper-200 sm:p-6" aria-labelledby="yt-h">
              <div className="flex items-center justify-between gap-3">
                <h3 id="yt-h" className="font-display text-lg font-bold text-ink-950">Year target</h3>
                <PercentChip percent={total.percent} />
              </div>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-3xl font-bold tabular-nums text-ink-950">{money(reached(total))}</span>
                <span className="text-sm text-paper-600">{total.target ? `achieved, target ${money(total.target)}` : 'achieved, no target set'}</span>
              </div>
              <BandBar percent={total.percent} className="mt-3 h-4" />
              {outside(total) > 0 && <p className="mt-2 text-sm text-paper-600">Another {money(outside(total))} of New and Retail sales came {team ? 'from people or months' : 'in months'} without a target.</p>}
              <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
                <dl className="divide-y divide-paper-100">
                  <Line label="All sales" value={money(total.value)} strong />
                  <Line label="Received on New and Retail" value={money(total.received)} />
                  <Line label="Still due on New and Retail" value={money(total.due)} />
                  {total.settled > 0 && <Line label="Settled (given up)" value={money(total.settled)} />}
                </dl>
                <div>
                  <h4 className="pt-2 text-xs font-semibold text-paper-600">{orders(total.orders)}, by type</h4>
                  <TypeLines types={total.types} />
                </div>
              </div>
            </section>
            <section className="rounded-3xl bg-white p-4 ring-1 ring-paper-200 sm:p-6" aria-labelledby="ya-h">
              <h3 id="ya-h" className="font-display text-lg font-bold text-ink-950">{team ? 'Team activity' : 'Details and activity'}</h3>
              <dl className="mt-2 divide-y divide-paper-100">
                {!team && <Line label="Joined on" value={d.person.dateOfJoining ? new Date(d.person.dateOfJoining).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not entered'} />}
                <Line label="Average target a month" value={withTarget.length ? money(total.target / withTarget.length) : 'Not set'} />
                {salary && <Line label={<span className="inline-flex items-center gap-1.5"><IndianRupee className="h-3.5 w-3.5" />Salary paid in {d.year}</span>} value={salary.months ? `${money(salary.paid)} for ${salary.months} ${salary.months === 1 ? 'month' : 'months'}` : 'None yet'} />}
                {activity.map(([Icon, k, v]) => <Line key={k} label={<span className="inline-flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" />{k}</span>} value={num(v)} />)}
              </dl>
            </section>
          </div>

          {team && <PeopleMonths people={people} thisMonth={d.thisMonth} onPick={onPick} />}

          <section aria-labelledby="mb-h">
            <h3 id="mb-h" className="mb-3 font-display text-lg font-bold text-ink-950">Month by month</h3>
            <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {(all ? cards : cards.slice(0, 3)).map((m) => <MonthCard key={m.key} m={m} current={m.key === d.thisMonth} onOpen={onOpenMonth} canSetTarget={canSetTarget} />)}
            </div>
            {cards.length > 3 && <button type="button" onClick={() => setAll(!all)} className="mt-4 min-h-[44px] rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">{all ? 'Show the latest 3 months' : `Show all ${cards.length} months`}</button>}
          </section>
        </>
      )}
    </div>
  );
}
