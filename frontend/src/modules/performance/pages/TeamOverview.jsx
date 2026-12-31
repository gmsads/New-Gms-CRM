import { useMemo, useState } from 'react';
import { ChevronRight, AlertTriangle, Phone, Wallet, Target, CalendarX, UserX } from 'lucide-react';
import UserAvatar from '../../../components/common/UserAvatar';
import { money, num, scoreTone, ROLE_LABEL, LEVELS } from './perfFormat';

// Team performance for leaders: the whole team on one screen, ranked, with the reasons
// behind each score. Clicking a person opens their full report.

const GROUPS = [
  { key: 'sales', label: 'Sales team', roles: ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'FIELD_EXEC', 'TELE_EXEC', 'TELECALLER', 'TELE_SALES'] },
  { key: 'field', label: 'Field', roles: ['FIELD_EXEC'] },
  { key: 'tele', label: 'Tele sales', roles: ['TELE_EXEC', 'TELECALLER', 'TELE_SALES'] },
  { key: 'all', label: 'Everyone', roles: null },
];
const SORTS = [
  { key: 'score', label: 'Score', get: (r) => r.score ?? -1 },
  { key: 'target', label: 'Target %', get: (r) => r.targetPercent ?? -1 },
  { key: 'sales', label: 'Sales', get: (r) => r.sales },
  { key: 'collected', label: 'Collected', get: (r) => r.collected },
  { key: 'calls', label: 'Calls', get: (r) => r.calls },
];
const LEVEL_COLOR = { star: '#D99A1E', strong: '#23935F', building: '#2559A7', push: '#C2544A' };
const TONE_PILL = {
  gold: 'bg-gold-50 text-gold-800 ring-gold-200', go: 'bg-go-50 text-go-800 ring-go-200',
  ink: 'bg-ink-50 text-ink-800 ring-ink-200', stop: 'bg-stop-50 text-stop-800 ring-stop-200', paper: 'bg-paper-50 text-paper-500 ring-paper-200',
};
const cellColor = (f) => (!f?.applies ? '#EEF0F5' : f.score >= 90 ? '#23935F' : f.score >= 75 ? '#7CC39F' : f.score >= 50 ? '#E9C46A' : '#D9776D');

function TargetBar({ r }) {
  if (!r.target) return <span className="text-xs text-paper-400">No target</span>;
  const pct = Math.min(100, r.targetPercent || 0);
  const pace = Math.min(100, ((r.pace?.value || 0) / r.target) * 100);
  const ahead = (r.pace?.aheadBy || 0) >= 0;
  return (
    <div className="min-w-[150px]">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold tabular-nums text-ink-950">{Math.round(r.targetPercent || 0)}%</span>
        <span className="text-paper-500">of {money(r.target)}</span>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-paper-100" role="img" aria-label={`${Math.round(r.targetPercent || 0)}% of target, ${ahead ? 'ahead of' : 'behind'} pace`}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: ahead ? '#23935F' : '#C2544A' }} />
        <span className="absolute -top-1 -bottom-1 w-0.5 rounded bg-ink-900" style={{ left: `${pace}%` }} title="Where they should be by today" />
      </div>
      <div className={`mt-1 text-[11px] ${ahead ? 'text-go-700' : 'text-stop-700'}`}>
        {ahead ? `${money(r.pace.aheadBy)} ahead of pace` : r.pace?.neededPerDay ? `Needs ${money(r.pace.neededPerDay)}/day` : `${money(-r.pace.aheadBy)} behind`}
      </div>
    </div>
  );
}

function Factors({ factors }) {
  return (
    <div className="flex gap-1" role="list" aria-label="Score parts">
      {(factors || []).map((f) => (
        <span key={f.key} role="listitem" className="h-6 w-6 rounded-md flex items-center justify-center text-[9px] font-bold text-white/95"
          style={{ background: cellColor(f), color: f.applies ? undefined : '#A1A7B8' }}
          title={`${f.label}: ${f.applies ? `${f.score}%` : 'not counted'}`}>
          {f.applies ? f.score : '–'}
        </span>
      ))}
    </div>
  );
}

// Who needs a word today, and why: the single most useful reason per person.
function reasonsFor(rows) {
  const out = [];
  rows.forEach((r) => {
    if (r.target && (r.pace?.aheadBy || 0) < 0) out.push({ r, icon: Target, weight: -r.pace.aheadBy, text: `${money(-r.pace.aheadBy)} behind target pace`, sub: r.pace.neededPerDay ? `Needs ${money(r.pace.neededPerDay)} a day for ${r.pace.daysLeft} days` : 'Target period is over' });
    else if (r.sales > 0 && r.collected / r.sales < 0.5) out.push({ r, icon: Wallet, weight: r.sales - r.collected, text: `Only ${Math.round((r.collected / r.sales) * 100)}% collected`, sub: `${money(r.sales - r.collected)} booked is not in yet` });
    else if (r.leadsUncontacted >= 10) out.push({ r, icon: Phone, weight: r.leadsUncontacted * 1000, text: `${num(r.leadsUncontacted)} leads never called`, sub: `Out of ${num(r.leadsAssigned)} assigned` });
    else if (r.attendance?.tracked && (r.attendance.absent || 0) >= 2) out.push({ r, icon: UserX, weight: r.attendance.absent * 1000, text: `Absent ${r.attendance.absent} days`, sub: `${r.attendance.worked} of ${r.attendance.expected} days worked` });
    else if (r.attendance?.tracked && (r.attendance.late || 0) >= 3) out.push({ r, icon: CalendarX, weight: r.attendance.late * 500, text: `Late ${r.attendance.late} days`, sub: 'Each late day counts half' });
  });
  return out.sort((a, b) => b.weight - a.weight).slice(0, 5);
}

export default function TeamOverview({ rows, loading, error, truncated, onPick, unitText, renderYear }) {
  const available = useMemo(() => GROUPS.filter((g) => !g.roles || (rows || []).some((r) => g.roles.includes(r.role))), [rows]);
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState('score');
  const g = available.find((x) => x.key === group) || available[0] || GROUPS[3];

  const shown = useMemo(() => {
    const s = SORTS.find((x) => x.key === sort) || SORTS[0];
    return (rows || []).filter((r) => !g.roles || g.roles.includes(r.role)).sort((a, b) => s.get(b) - s.get(a) || b.sales - a.sales);
  }, [rows, g, sort]);

  if (error) return <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>;
  if (loading && !rows) {
    return <div className="space-y-5" aria-busy="true"><div className="h-56 rounded-[28px] bg-ink-950/90 animate-pulse" /><div className="h-96 rounded-3xl bg-paper-100 animate-pulse" /></div>;
  }
  if (!rows?.length) return <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-8 text-center text-sm text-paper-500">No team members to show yet. People appear here once they are added under HR.</div>;

  const scored = shown.filter((r) => r.score != null);
  const avg = scored.length ? Math.round(scored.reduce((s, r) => s + r.score, 0) / scored.length) : null;
  const sales = shown.reduce((s, r) => s + (r.sales || 0), 0);
  const collected = shown.reduce((s, r) => s + (r.collected || 0), 0);
  const target = shown.reduce((s, r) => s + (r.target || 0), 0);
  const paceValue = shown.reduce((s, r) => s + (r.target ? r.pace?.value || 0 : 0), 0);
  // Only order types that count toward targets, the same rule as each person's own %.
  const targetSales = shown.reduce((s, r) => s + (r.target ? (r.target * (r.targetPercent || 0)) / 100 : 0), 0);
  const levels = LEVELS.map((l) => ({ ...l, n: scored.filter((r) => r.level?.key === l.key).length }));
  const behind = shown.filter((r) => r.target && (r.pace?.aheadBy || 0) < 0).length;
  const attention = reasonsFor(shown);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Team at a glance */}
      <section className="relative overflow-hidden rounded-[28px] bg-ink-950 text-white p-5 sm:p-7" aria-label="Team summary" aria-busy={loading}>
        {loading && <p role="status" className="relative mb-4 text-sm font-semibold text-gold-200">Updating the figures…</p>}
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-30 blur-3xl" style={{ background: 'radial-gradient(circle, #1479C2, transparent 70%)' }} />
        <div className={`relative grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center ${loading ? 'opacity-30' : ''}`}>
          <div className="flex items-center gap-5">
            <div>
              <div className="text-sm text-ink-200">Team score</div>
              <div className="font-display text-6xl font-bold tabular-nums leading-none mt-1">{avg ?? '–'}</div>
              <div className="text-xs text-ink-300 mt-2">average of {scored.length} {scored.length === 1 ? 'person' : 'people'}</div>
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <div>
              <div className="text-sm text-ink-200">Sales {unitText}</div>
              <div className="font-display text-3xl font-bold tabular-nums">{money(sales)}</div>
              {target > 0 ? (
                <>
                  <div className="relative mt-2 h-2 rounded-full bg-white/10">
                    <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (targetSales / target) * 100)}%`, background: targetSales >= paceValue ? '#46AF7E' : '#EA7070' }} />
                    <span className="absolute -top-1 -bottom-1 w-0.5 rounded bg-white" style={{ left: `${Math.min(100, (paceValue / target) * 100)}%` }} title="Where the team should be by today" />
                  </div>
                  <div className="mt-1.5 text-xs text-ink-200">{Math.round((targetSales / target) * 100)}% of {money(target)} target</div>
                </>
              ) : <div className="mt-2 text-xs text-ink-300">No targets set</div>}
            </div>
            <div>
              <div className="text-sm text-ink-200">Collected</div>
              <div className="font-display text-3xl font-bold tabular-nums">{money(collected)}</div>
              <div className="mt-2 text-xs text-ink-200">{sales ? `${Math.round((collected / sales) * 100)}% of sales booked` : 'Nothing booked yet'}</div>
            </div>
            <div>
              <div className="text-sm text-ink-200">Where people stand</div>
              <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={levels.map((l) => `${l.n} ${l.label}`).join(', ')}>
                {levels.map((l) => (l.n ? <span key={l.key} style={{ width: `${(l.n / Math.max(1, scored.length)) * 100}%`, background: LEVEL_COLOR[l.key] }} className="h-full border-r-2 border-ink-950 last:border-0" /> : null))}
              </div>
              <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-ink-100">
                {levels.map((l) => <li key={l.key} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLOR[l.key] }} />{l.label} <b className="ml-auto tabular-nums">{l.n}</b></li>)}
              </ul>
            </div>
          </div>
        </div>
        {behind > 0 && !loading && <div className="relative mt-5 text-sm text-ink-100">{behind} of {shown.filter((r) => r.target).length} people with a target are behind pace.</div>}
      </section>

      {renderYear?.(g)}

      {/* Who needs a word */}
      {attention.length > 0 && (
        <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="att-h">
          <h2 id="att-h" className="flex items-center gap-2 font-display text-lg font-bold text-ink-950 mb-3"><AlertTriangle className="h-4.5 w-4.5 text-gold-600" />Needs a word</h2>
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {attention.map(({ r, icon: Icon, text, sub }) => (
              <li key={r._id}>
                <button type="button" onClick={() => onPick(r._id)} className="w-full flex items-center gap-3 rounded-2xl p-3 ring-1 ring-paper-200 text-left hover:bg-paper-50">
                  <UserAvatar name={r.name} photo={r.profileImage} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink-950 truncate">{r.name}</span>
                    <span className="flex items-center gap-1 text-xs text-stop-700"><Icon className="h-3.5 w-3.5 shrink-0" />{text}</span>
                    <span className="block text-[11px] text-paper-500 truncate">{sub}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-paper-400" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Ranking */}
      <section className={`rounded-3xl bg-white ring-1 ring-paper-200 ${loading ? 'opacity-40' : ''}`} aria-labelledby="rank-h">
        <div className="flex flex-col gap-3 p-5 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="rank-h" className="font-display text-lg font-bold text-ink-950">Ranking</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-paper-100 p-1" role="tablist" aria-label="Team">
              {available.map((x) => (
                <button key={x.key} type="button" role="tab" aria-selected={g.key === x.key} onClick={() => setGroup(x.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${g.key === x.key ? 'bg-white text-ink-950 shadow-sm' : 'text-paper-600 hover:text-ink-900'}`}>{x.label}</button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-paper-600">Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-8 rounded-lg border border-paper-200 bg-white px-2 text-xs font-semibold text-ink-950 focus:outline-none focus:ring-2 focus:ring-ink-300">
                {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          </div>
        </div>

        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-paper-500 border-y border-paper-100">
                <th className="pl-5 pr-2 py-2 font-medium w-10">#</th>
                <th className="px-3 py-2 font-medium">Person</th>
                <th className="px-3 py-2 font-medium">Score</th>
                <th className="px-3 py-2 font-medium">Target</th>
                <th className="px-3 py-2 font-medium text-right">Sales</th>
                <th className="px-3 py-2 font-medium text-right">Collected</th>
                <th className="px-3 py-2 font-medium text-right">Calls</th>
                <th className="px-3 py-2 font-medium text-right">Meetings</th>
                <th className="px-3 py-2 font-medium text-right">Days</th>
                <th className="px-3 py-2 font-medium" title="Sales, collections, attendance, calls, leads, pipeline">Score parts</th>
                <th className="pr-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => {
                const tone = scoreTone(r.score);
                const a = r.attendance || {};
                return (
                  <tr key={r._id} onClick={() => onPick(r._id)} className="border-b border-paper-100 last:border-0 cursor-pointer hover:bg-paper-50">
                    <td className="pl-5 pr-2 py-3 text-xs font-bold text-paper-500 tabular-nums">{i + 1}</td>
                    <td className="px-3 py-3">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onPick(r._id); }} className="flex items-center gap-3 text-left">
                        <UserAvatar name={r.name} photo={r.profileImage} size={36} />
                        <span><span className="block font-semibold text-ink-950">{r.name}</span><span className="block text-xs text-paper-500">{ROLE_LABEL(r.role)}</span></span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ring-1 ${TONE_PILL[tone]}`}>
                        <b className="font-display text-base tabular-nums">{r.score ?? '–'}</b>
                        {r.level && <span className="text-[11px] font-semibold">{r.level.label}</span>}
                      </span>
                    </td>
                    <td className="px-3 py-3"><TargetBar r={r} /></td>
                    <td className="px-3 py-3 text-right tabular-nums"><div className="font-semibold text-ink-950">{money(r.sales)}</div><div className="text-xs text-paper-500">{num(r.orders)} orders</div></td>
                    <td className="px-3 py-3 text-right tabular-nums"><div className="font-semibold text-ink-950">{money(r.collected)}</div>{r.pending > 0 && <div className="text-xs text-gold-700">{money(r.pending)} to check</div>}</td>
                    <td className="px-3 py-3 text-right tabular-nums"><div className="text-ink-950">{num(r.calls)}</div><div className="text-xs text-paper-500">{num(r.connected)} talked</div></td>
                    <td className="px-3 py-3 text-right tabular-nums"><div className="text-ink-950">{num(r.meetingsHeld)}</div><div className="text-xs text-paper-500">{num(r.won)} won</div></td>
                    <td className="px-3 py-3 text-right tabular-nums">{a.tracked ? <><div className="text-ink-950">{a.worked}/{a.expected}</div>{a.late > 0 && <div className="text-xs text-gold-700">{a.late} late</div>}</> : <span className="text-xs text-paper-400">–</span>}</td>
                    <td className="px-3 py-3"><Factors factors={r.factors} /></td>
                    <td className="pr-5 py-3"><ChevronRight className="h-4 w-4 text-paper-400" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ul className="lg:hidden divide-y divide-paper-100">
          {shown.map((r, i) => {
            const tone = scoreTone(r.score);
            return (
              <li key={r._id}>
                <button type="button" onClick={() => onPick(r._id)} className="w-full px-5 py-4 text-left space-y-3 hover:bg-paper-50">
                  <div className="flex items-center gap-3">
                    <span className="w-5 text-xs font-bold text-paper-500 tabular-nums">{i + 1}</span>
                    <UserAvatar name={r.name} photo={r.profileImage} size={36} />
                    <span className="min-w-0 flex-1"><span className="block font-semibold text-ink-950 truncate">{r.name}</span><span className="block text-xs text-paper-500">{ROLE_LABEL(r.role)}</span></span>
                    <span className={`rounded-full px-2.5 py-1 ring-1 font-display font-bold tabular-nums ${TONE_PILL[tone]}`}>{r.score ?? '–'}</span>
                  </div>
                  <TargetBar r={r} />
                  <div className="grid grid-cols-4 gap-2 text-center text-[11px] text-paper-500">
                    {[['Sales', money(r.sales)], ['Collected', money(r.collected)], ['Calls', num(r.calls)], ['Meetings', num(r.meetingsHeld)]].map(([k, v]) => <div key={k}><div className="text-sm font-semibold text-ink-950 tabular-nums">{v}</div>{k}</div>)}
                  </div>
                  <Factors factors={r.factors} />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 border-t border-paper-100 text-[11px] text-paper-500">
          <span>Score parts, left to right: sales, collections, attendance, calls, leads, pipeline.</span>
          {[['90+', '#23935F'], ['75+', '#7CC39F'], ['50+', '#E9C46A'], ['Below 50', '#D9776D'], ['Not counted', '#EEF0F5']].map(([l, c]) => <span key={l} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm ring-1 ring-black/5" style={{ background: c }} />{l}</span>)}
          {truncated && <span className="text-gold-700">Showing the first people only.</span>}
        </div>
      </section>
    </div>
  );
}
