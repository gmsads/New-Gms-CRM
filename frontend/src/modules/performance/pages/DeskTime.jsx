import { useState } from 'react';
import { Timer, Users, ChevronDown } from 'lucide-react';
import UserAvatar from '../../../components/common/UserAvatar';
import { DESK_COLORS, duration, dayLabel, ROLE_LABEL } from './perfFormat';

const NOW_LOOK = {
  Available: 'bg-go-50 text-go-700 ring-go-200',
  Calling: 'bg-ink-50 text-ink-700 ring-ink-200',
  'After Call Work': 'bg-ink-50 text-ink-700 ring-ink-200',
  Meeting: 'bg-ink-50 text-ink-800 ring-ink-200',
  Break: 'bg-gold-50 text-gold-700 ring-gold-200',
  Lunch: 'bg-stop-50 text-stop-700 ring-stop-200',
  Offline: 'bg-paper-100 text-paper-600 ring-paper-200',
};

function NowChip({ status }) {
  if (!status) return null;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${NOW_LOOK[status] || NOW_LOOK.Offline}`}>Now: {status}</span>;
}

// One bar split by time spent in each state; each part has a gap so neighbours stay apart.
function SplitBar({ parts, totals, total, height = 'h-3', label }) {
  if (!total) return <div className={`${height} rounded-full bg-paper-100`} role="img" aria-label={`${label}: no desk time`} />;
  return (
    <div className={`${height} flex gap-[2px] rounded-full overflow-hidden bg-paper-100`} role="img" aria-label={`${label}: ${parts.filter((p) => totals[p.key]).map((p) => `${p.label} ${duration(totals[p.key])}`).join(', ')}`}>
      {parts.filter((p) => totals[p.key] > 0).map((p) => (
        <div key={p.key} title={`${p.label}: ${duration(totals[p.key])}`} className="h-full perf-grow" style={{ width: `${(totals[p.key] / total) * 100}%`, background: DESK_COLORS[p.key] }} />
      ))}
    </div>
  );
}

/* ── One person's desk time ─────────────────────────────────────────────────────── */
export function DeskTimeCard({ d, loading, error, unitText }) {
  const [allDays, setAllDays] = useState(false);
  const longest = Math.max(1, ...(d?.daysList || []).map((x) => x.onDesk));
  return (
    <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink-950 flex items-center gap-2"><Timer className="h-[18px] w-[18px] text-ink-500" />Desk time</h2>
          <p className="text-sm text-paper-500 mt-0.5">Time on calls, meetings, breaks and lunch {unitText}, from the Lead Desk status bar.</p>
        </div>
        {d?.daysList?.[0]?.status && <NowChip status={d.daysList[0].status} />}
      </div>

      {error && <p className="mt-4 text-sm text-stop-700" role="alert">{error}</p>}
      {loading && !d && <div className="mt-4 h-40 rounded-2xl bg-paper-100 animate-pulse" aria-busy="true" />}

      {d && (d.days === 0 ? (
        <p className="mt-4 rounded-2xl bg-paper-50 p-4 text-sm text-paper-600">No desk time recorded {unitText}. It starts when they pick a status on the Lead Desk bar.</p>
      ) : (
        <div className={`mt-5 space-y-5 ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div><div className="text-xs text-paper-500">On the desk</div><div className="font-display text-2xl font-bold tabular-nums text-ink-950">{duration(d.onDesk)}</div><div className="text-xs text-paper-500">{d.days} {d.days === 1 ? 'day' : 'days'}</div></div>
            <div><div className="text-xs text-paper-500">Working</div><div className="font-display text-2xl font-bold tabular-nums text-ink-700">{duration(d.working)}</div><div className="text-xs text-paper-500">calls, meetings, ready</div></div>
            <div><div className="text-xs text-paper-500">Away</div><div className="font-display text-2xl font-bold tabular-nums text-gold-700">{duration(d.away)}</div><div className="text-xs text-paper-500">break, lunch, idle</div></div>
            <div><div className="text-xs text-paper-500">Average a day</div><div className="font-display text-2xl font-bold tabular-nums text-ink-950">{duration(d.perDay)}</div><div className="text-xs text-paper-500">on the desk</div></div>
          </div>

          <SplitBar parts={d.parts} totals={d.totals} total={d.onDesk} label="Desk time" />

          <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {d.parts.filter((p) => p.key !== 'Idle' || d.totals.Idle > 0).map((p) => (
              <li key={p.key} className="flex items-center gap-3 text-sm">
                <span className="h-3 w-3 rounded-[4px] shrink-0" style={{ background: DESK_COLORS[p.key] }} />
                <span className="flex-1 min-w-0 text-paper-700">{p.label}</span>
                <span className="font-semibold tabular-nums text-ink-950">{duration(d.totals[p.key])}</span>
                <span className="whitespace-nowrap text-right text-xs tabular-nums text-paper-500 sm:w-28">{d.onDesk ? Math.round((d.totals[p.key] / d.onDesk) * 100) : 0}%<span className="hidden sm:inline"> · {duration(d.days ? d.totals[p.key] / d.days : 0)}/day</span></span>
              </li>
            ))}
          </ul>

          <div>
            <h3 className="text-sm font-semibold text-ink-950 mb-2">Day by day</h3>
            <ul className="divide-y divide-paper-100">
              {(allDays ? d.daysList : d.daysList.slice(0, 7)).map((day) => (
                <li key={day.date} className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm">
                  <span className="text-paper-700 truncate">{dayLabel(day.date)}</span>
                  {/* Bar length is the day's desk time against the longest day, so a short day looks short. */}
                  <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-1 sm:col-start-2">
                    <div style={{ width: `${Math.max(2, (day.onDesk / longest) * 100)}%` }}>
                      <SplitBar parts={d.parts} totals={day.totals} total={day.onDesk} height="h-2" label={dayLabel(day.date)} />
                    </div>
                  </div>
                  <span className="text-right tabular-nums whitespace-nowrap">
                    <span className="font-semibold text-ink-950">{duration(day.onDesk)}</span>
                    <span className="text-xs text-paper-500"> · calls {duration(day.totals.Calling)}<span className="hidden sm:inline"> · break {duration(day.totals.Break + day.totals.Lunch)}</span></span>
                  </span>
                </li>
              ))}
            </ul>
            {d.daysList.length > 7 && (
              <button type="button" onClick={() => setAllDays((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-ink-700 hover:text-ink-900">
                {allDays ? 'Show fewer days' : `Show all ${d.daysList.length} days`}
                <ChevronDown className={`h-4 w-4 transition-transform ${allDays ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

/* ── Everyone the leader can see ───────────────────────────────────────────────── */
const COLS = [
  { key: 'Calling', label: 'Calls' },
  { key: 'Meeting', label: 'Meetings' },
  { key: 'Break', label: 'Break' },
  { key: 'Lunch', label: 'Lunch' },
];

export function DeskTimeTeam({ d, loading, selected, onPick, unitText }) {
  const rows = d?.rows || [];
  if (!loading && rows.length <= 1) return null;
  return (
    <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6">
      <h2 className="font-display text-lg font-semibold text-ink-950 flex items-center gap-2"><Users className="h-[18px] w-[18px] text-ink-500" />Team desk time</h2>
      <p className="text-sm text-paper-500 mt-0.5">Who spent how long on calls, meetings, breaks and lunch {unitText}. Pick a person to see their days.</p>
      {loading && !rows.length && <div className="mt-4 h-40 rounded-2xl bg-paper-100 animate-pulse" aria-busy="true" />}
      {rows.length > 0 && (
        <div className={`mt-4 ${loading ? 'opacity-60' : ''}`}>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-paper-500">
                  <th className="py-2 pr-3 font-medium">Person</th>
                  <th className="py-2 px-3 font-medium text-right">On the desk</th>
                  {COLS.map((c) => <th key={c.key} className="py-2 px-3 font-medium text-right">{c.label}</th>)}
                  <th className="py-2 pl-3 font-medium w-[22%]">Split</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-100">
                {rows.map((r) => (
                  <tr key={r._id} onClick={() => onPick(r._id)} className={`cursor-pointer hover:bg-paper-50 ${String(selected) === String(r._id) ? 'bg-ink-50/60' : ''}`}>
                    <td className="py-2.5 pr-3">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onPick(r._id); }} className="flex items-center gap-2.5 text-left min-w-0">
                        <UserAvatar name={r.name} photo={r.profileImage} size={32} />
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink-950 truncate">{r.name}</span>
                          <span className="flex items-center gap-1.5 text-xs text-paper-500">{ROLE_LABEL(r.role)}{r.status && <NowChip status={r.status} />}</span>
                        </span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-ink-950">{r.days ? duration(r.onDesk) : <span className="text-paper-400 font-normal">Not used</span>}</td>
                    {COLS.map((c) => <td key={c.key} className="py-2.5 px-3 text-right tabular-nums text-paper-700">{r.days ? duration(r.totals[c.key]) : '–'}</td>)}
                    <td className="py-2.5 pl-3"><SplitBar parts={d.parts} totals={r.totals} total={r.onDesk} height="h-2" label={r.name} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Phone list */}
          <ul className="md:hidden divide-y divide-paper-100">
            {rows.map((r) => (
              <li key={r._id}>
                <button type="button" onClick={() => onPick(r._id)} className={`w-full py-3 text-left ${String(selected) === String(r._id) ? 'bg-ink-50/60 -mx-2 px-2 rounded-xl' : ''}`}>
                  <div className="flex items-center gap-2.5">
                    <UserAvatar name={r.name} photo={r.profileImage} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-ink-950 truncate">{r.name}</div>
                      <div className="text-xs text-paper-500">{r.days ? `${duration(r.onDesk)} on the desk` : 'Not used'}</div>
                    </div>
                    {r.status && <NowChip status={r.status} />}
                  </div>
                  {r.days > 0 && (
                    <>
                      <div className="mt-2"><SplitBar parts={d.parts} totals={r.totals} total={r.onDesk} height="h-2" label={r.name} /></div>
                      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-paper-500">
                        {COLS.map((c) => <span key={c.key}>{c.label} <b className="font-semibold text-ink-950 tabular-nums">{duration(r.totals[c.key])}</b></span>)}
                      </div>
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
