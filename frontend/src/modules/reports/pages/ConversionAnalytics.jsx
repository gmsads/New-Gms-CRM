import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Filter, Trophy, Timer, Repeat2, PhoneCall, Info, AlertTriangle, TrendingDown } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import DatePicker from '../../../components/ui/DatePicker';
import UserAvatar from '../../../components/common/UserAvatar';
import { LOGO_GRADIENT } from '../../../components/ui/brand';
import { todayKey } from '../../attendance/attendanceFormat';
import { money, num, ROLE_LABEL, MONTHS_SHORT } from '../../performance/pages/perfFormat';

// Conversion Analytics: of the prospects and leads that came in during the chosen dates,
// how far each one got (even if the order came later), where they dropped out, and why.

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function presetRange(kind) {
  const t = new Date();
  if (kind === 'last-month') return [ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), ymd(new Date(t.getFullYear(), t.getMonth(), 0))];
  if (kind === '90d') return [ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 89)), ymd(t)];
  if (kind === 'year') return [`${t.getFullYear()}-01-01`, ymd(t)];
  return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(t)];
}
const PRESETS = [['month', 'This month'], ['last-month', 'Last month'], ['90d', 'Last 90 days'], ['year', 'This year'], ['custom', 'Pick dates']];
const fmtDay = (k) => new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const pctText = (v) => (v == null ? '–' : `${v}%`);
const daysText = (v) => (v == null ? '–' : v < 1 ? 'Same day' : `${v} days`);
const monthLabel = (m) => `${MONTHS_SHORT[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

function Tile({ icon: Icon, label, value, sub, tone = 'ink' }) {
  const tones = { ink: 'text-ink-950', go: 'text-go-700', gold: 'text-gold-700' };
  return (
    <div className="rounded-2xl bg-white ring-1 ring-paper-200 p-4 min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</div>
      <div className={`font-display text-xl sm:text-[28px] leading-tight font-bold tabular-nums mt-1 truncate ${tones[tone]}`}>{value}</div>
      {sub && <div className="text-xs text-paper-500 mt-0.5">{sub}</div>}
    </div>
  );
}

/** A funnel as stacked horizontal bars: width = share of the first step. */
function Funnel({ steps, color, unit }) {
  const worst = useMemo(() => {
    let w = null;
    steps.forEach((s, i) => { if (i && steps[i - 1].count > 0 && (w == null || s.ofPrev < steps[w].ofPrev)) w = i; });
    return w;
  }, [steps]);
  return (
    <ol className="space-y-2.5">
      {steps.map((s, i) => (
        <li key={s.key}>
          {i > 0 && (
            <div className={`flex items-center gap-2 pl-2 pb-1 text-xs ${i === worst ? 'text-stop-700 font-semibold' : 'text-paper-500'}`}>
              <TrendingDown className="h-3.5 w-3.5" aria-hidden />
              {s.dropped > 0 ? `${num(s.dropped)} ${unit} stopped here` : 'No one stopped here'}
              {s.ofPrev != null && <span className="text-paper-400 font-normal">({pctText(s.ofPrev)} moved on)</span>}
              {i === worst && s.dropped > 0 && <span className="rounded-full bg-stop-50 px-2 py-0.5 ring-1 ring-stop-200">Biggest drop</span>}
            </div>
          )}
          <div className="grid grid-cols-[130px_1fr_64px] sm:grid-cols-[170px_1fr_72px] items-center gap-3">
            <span className="text-sm font-semibold text-ink-900 truncate">{s.label}</span>
            <div className="h-9 rounded-lg bg-paper-100 overflow-hidden" role="img" aria-label={`${s.label}: ${s.count}, ${pctText(s.ofStart)} of start`}>
              <div className="h-full rounded-lg flex items-center justify-end pr-2 text-xs font-semibold text-white" style={{ width: `${Math.max(s.ofStart || 0, s.count ? 3 : 0)}%`, background: color, opacity: 1 - i * 0.12 }}>
                {(s.ofStart || 0) >= 12 ? pctText(s.ofStart) : ''}
              </div>
            </div>
            <span className="text-right font-display text-lg font-bold tabular-nums text-ink-950">{num(s.count)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

function RateBar({ value }) {
  const v = value ?? 0;
  const c = v >= 40 ? '#23935F' : v >= 20 ? '#D99A1E' : '#C2544A';
  return (
    <div className="flex items-center gap-2 min-w-[120px]">
      <div className="h-2 flex-1 rounded-full bg-paper-100"><div className="h-2 rounded-full" style={{ width: `${Math.min(100, v)}%`, background: c }} /></div>
      <span className="w-12 text-right text-sm font-semibold tabular-nums text-ink-950">{pctText(value)}</span>
    </div>
  );
}

function Section({ title, sub, children, id }) {
  return (
    <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6" aria-labelledby={id}>
      <h2 id={id} className="font-display text-lg font-bold text-ink-950">{title}</h2>
      {sub && <p className="text-sm text-paper-500 mt-0.5 mb-4">{sub}</p>}
      {!sub && <div className="mb-4" />}
      {children}
    </section>
  );
}

export default function ConversionAnalytics() {
  const { user } = useAuth();
  const token = user?.token;
  const [preset, setPreset] = useState('month');
  const [[from, to], setRange] = useState(() => presetRange('month'));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    api.get(`/analytics/conversion?from=${from}&to=${to}`, token)
      .then((r) => { if (live) { setData(r.data); setError(''); } })
      .catch((e) => { if (live) setError(e.message || 'Could not load conversion analytics.'); });
    return () => { live = false; };
  }, [token, from, to, reload]);

  const choose = (k) => { setPreset(k); if (k !== 'custom') { setData(null); setRange(presetRange(k)); } };
  const d = data;
  const s = d?.summary;
  const sk = d?.funnel?.skipped;
  const skipLines = sk ? [
    sk.wonNoOrder && `${sk.wonNoOrder} prospects are marked "Won" but have no order, so they are not counted as sales.`,
    sk.orderNoQuote && `${sk.orderNoQuote} orders had no quotation recorded first.`,
    sk.orderNoMeeting && `${sk.orderNoMeeting} orders had no meeting recorded first.`,
  ].filter(Boolean) : [];
  const maxTrend = d ? Math.max(1, ...d.trend.map((t) => t.prospects)) : 1;

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><Filter className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">Conversion analytics</h1>
            <p className="text-sm text-paper-500">Prospects that came in from {fmtDay(from)} to {fmtDay(to)}, and how far each got</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-xl bg-paper-100 p-1" role="group" aria-label="Period">
            {PRESETS.map(([k, label]) => (
              <button key={k} type="button" onClick={() => choose(k)} aria-pressed={preset === k}
                className={`h-9 rounded-lg px-3 text-sm font-semibold ${preset === k ? 'bg-white text-ink-950 shadow-sm' : 'text-paper-600 hover:text-ink-900'}`}>{label}</button>
            ))}
          </div>
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </header>
      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-paper-600">
          From <DatePicker value={from} onChange={(v) => v && setRange([v, to])} max={to} className="w-44" />
          to <DatePicker value={to} onChange={(v) => v && setRange([from, v])} max={todayKey()} className="w-44" />
        </div>
      )}

      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}
      {!d && !error && <div className="space-y-4"><div className="h-28 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-80 rounded-3xl bg-paper-100 animate-pulse" /></div>}
      {d?.empty && <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-8 text-center text-sm text-paper-500">There is no sales team for you to see here.</div>}

      {d && !d.empty && (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Summary">
            <Tile icon={Trophy} label="Win rate" tone="go" value={pctText(s.winRate)} sub={`${num(s.won)} of ${num(s.prospects)} prospects ordered`} />
            <Tile icon={Filter} label="Won from these prospects" value={money(s.revenue)} sub={s.won ? `${money(s.avgOrder)} per customer on average` : 'No orders yet'} />
            <Tile icon={Timer} label="Time to first order" value={daysText(s.medianDaysToOrder)} sub={`typical (median); ${num(s.open)} still open`} />
            <Tile icon={Repeat2} label="Orders without a prospect" value={num(s.direct.orders)} sub={`${money(s.direct.value)} repeat or walk-in, not in the funnel`} />
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <Section id="sf" title="Sales funnel" sub="Each step counts prospects that reached it or went further.">
              {s.prospects ? <Funnel steps={d.funnel.steps} color="#2559A7" unit="prospects" /> : <p className="text-sm text-paper-500">No new prospects in these dates.</p>}
              {skipLines.length > 0 && (
                <ul className="mt-5 space-y-1.5 rounded-2xl bg-gold-50 px-4 py-3 text-sm text-gold-900">
                  {skipLines.map((t) => <li key={t} className="flex gap-2"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />{t}</li>)}
                </ul>
              )}
            </Section>

            <Section id="st" title="Waiting right now" sub="Open prospects from these dates, by the step they are on.">
              <ul className="space-y-3">
                {[
                  ['noMeeting', 'No meeting yet', 'Book a meeting or call back'],
                  ['meetingNoQuote', 'Met, no quotation', 'Send a quotation'],
                  ['quoteNoOrder', 'Quoted, no order', 'Follow up to close'],
                ].map(([k, label, hint]) => {
                  const x = d.stuck[k];
                  return (
                    <li key={k} className="rounded-2xl ring-1 ring-paper-200 p-4 flex items-center gap-4">
                      <span className="font-display text-3xl font-bold tabular-nums text-ink-950 w-12 text-center">{num(x.count)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-ink-950">{label}</div>
                        <div className="text-xs text-paper-500">{hint}{x.value ? `. Worth about ${money(x.value)}` : ''}</div>
                      </div>
                      {x.over14 > 0 && <span className="rounded-full bg-stop-50 px-2.5 py-1 text-xs font-semibold text-stop-700 ring-1 ring-stop-200 whitespace-nowrap">{x.over14} over 2 weeks</span>}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 text-sm text-paper-600">{num(s.lost)} lost, {num(s.open)} still open, {num(s.won)} won.</div>
            </Section>
          </div>

          <Section id="src" title="Which sources bring customers" sub="Prospects from these dates, by where they came from.">
            {d.sources.length ? (
              <div className="overflow-x-auto -mx-2">
                <table className="w-full min-w-[720px] text-sm">
                  <thead><tr className="text-left text-xs text-paper-500"><th className="px-2 py-2 font-semibold">Source</th><th className="px-2 py-2 font-semibold text-right">Prospects</th><th className="px-2 py-2 font-semibold text-right">Quoted</th><th className="px-2 py-2 font-semibold text-right">Won</th><th className="px-2 py-2 font-semibold text-right">Lost</th><th className="px-2 py-2 font-semibold text-right">Sales</th><th className="px-2 py-2 font-semibold">Win rate</th></tr></thead>
                  <tbody className="divide-y divide-paper-100">
                    {d.sources.map((r) => (
                      <tr key={r.source}>
                        <td className="px-2 py-2.5 font-semibold text-ink-950">{r.source}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.prospects)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.quotes)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.won)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.lost)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums font-semibold text-ink-950">{money(r.revenue)}</td>
                        <td className="px-2 py-2.5"><RateBar value={r.winRate} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm text-paper-500">No prospects in these dates.</p>}
          </Section>

          <Section id="ppl" title="Who converts best" sub="Prospects owned by each person, and how many became orders.">
            {d.people.length ? (
              <div className="overflow-x-auto -mx-2">
                <table className="w-full min-w-[720px] text-sm">
                  <thead><tr className="text-left text-xs text-paper-500"><th className="px-2 py-2 font-semibold">Person</th><th className="px-2 py-2 font-semibold text-right">Prospects</th><th className="px-2 py-2 font-semibold text-right">Met</th><th className="px-2 py-2 font-semibold text-right">Quoted</th><th className="px-2 py-2 font-semibold text-right">Won</th><th className="px-2 py-2 font-semibold text-right">Sales</th><th className="px-2 py-2 font-semibold">Win rate</th></tr></thead>
                  <tbody className="divide-y divide-paper-100">
                    {d.people.map((r) => (
                      <tr key={r.id || 'none'}>
                        <td className="px-2 py-2.5"><div className="flex items-center gap-2.5"><UserAvatar name={r.name} photo={r.photo} size={30} /><div className="min-w-0"><div className="font-semibold text-ink-950 truncate">{r.name}</div>{r.role && <div className="text-xs text-paper-500">{ROLE_LABEL(r.role)}</div>}</div></div></td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.prospects)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.meetings)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.quotes)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{num(r.won)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums font-semibold text-ink-950">{money(r.revenue)}</td>
                        <td className="px-2 py-2.5"><RateBar value={r.winRate} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm text-paper-500">No prospects in these dates.</p>}
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section id="lost" title="Why prospects were lost" sub="As written by the team, or from a rejected quotation.">
              {d.lostReasons.length ? (
                <ul className="space-y-3">
                  {d.lostReasons.map((r) => (
                    <li key={r.reason}>
                      <div className="flex justify-between gap-3 text-sm"><span className="font-semibold text-ink-950 truncate">{r.reason}</span><span className="tabular-nums text-paper-600 shrink-0">{num(r.count)}{r.value ? `, ${money(r.value)}` : ''}</span></div>
                      <div className="mt-1 h-2 rounded-full bg-paper-100"><div className="h-2 rounded-full bg-stop-500" style={{ width: `${(r.count / d.lostReasons[0].count) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-paper-500">No lost prospects in these dates.</p>}
            </Section>

            <Section id="trend" title="Win rate by month" sub="Prospects by the month they came in. Recent months are still closing.">
              <div className="flex items-end gap-3 h-48" role="list">
                {d.trend.map((t) => (
                  <div key={t.month} role="listitem" className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${monthLabel(t.month)}: ${t.won} of ${t.prospects} won`}>
                    <span className="text-xs font-semibold tabular-nums text-ink-950">{t.prospects ? pctText(t.winRate) : ''}</span>
                    <div className="w-full max-w-[44px] flex-1 flex flex-col justify-end">
                      <div className="w-full rounded-t-md bg-ink-100 relative" style={{ height: `${(t.prospects / maxTrend) * 100}%` }}>
                        <div className="absolute bottom-0 w-full rounded-t-md bg-go-600" style={{ height: `${t.prospects ? (t.won / t.prospects) * 100 : 0}%` }} />
                      </div>
                    </div>
                    <span className="text-[11px] text-paper-500">{monthLabel(t.month)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-4 text-xs text-paper-600">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-ink-100" />Prospects</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-go-600" />Won</span>
              </div>
            </Section>
          </div>

          {d.tele.leads > 0 && (
            <Section id="tele" title="Tele-calling funnel" sub="Leads that came in during these dates, and how far each got.">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <Funnel steps={d.tele.steps} color="#1A9E8F" unit="leads" />
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Tile icon={PhoneCall} label="Never called" value={num(d.tele.notCalled)} sub={d.tele.unassigned ? `${num(d.tele.unassigned)} not given to anyone` : 'all leads assigned'} />
                    <Tile icon={Timer} label="Lead to prospect" value={daysText(d.tele.medianDaysToProspect)} sub="typical (median)" />
                  </div>
                  {d.tele.lostReasons.length > 0 && (
                    <div className="rounded-2xl ring-1 ring-paper-200 p-4">
                      <div className="text-sm font-semibold text-ink-950 mb-2">Why leads said no</div>
                      <ul className="space-y-1.5 text-sm">
                        {d.tele.lostReasons.map((r) => <li key={r.reason} className="flex justify-between gap-3"><span className="text-ink-800 truncate">{r.reason}</span><span className="tabular-nums text-paper-600">{num(r.count)}</span></li>)}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </Section>
          )}

          <p className="flex items-start gap-1.5 text-xs text-paper-500"><Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />A prospect counts as won when an order is linked to it, even if the order came after these dates. Cancelled orders do not count. {d.scope.all ? 'Showing the whole company.' : `Showing your team (${d.scope.people} people).`}</p>
        </>
      )}
    </div>
  );
}
