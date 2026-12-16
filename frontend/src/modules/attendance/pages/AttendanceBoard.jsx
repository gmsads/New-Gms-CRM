import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Search, Navigation, Building2, LogOut, RefreshCw, Settings2, Clock } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import UserAvatar from '../../../components/common/UserAvatar';
import DatePicker from '../../../components/ui/DatePicker';
import { LOGO_GRADIENT } from '../../../components/ui/brand';
import { STATE_LOOK, BRANCH_ADMIN_ROLES, distance, mapsLink, clock, clockOf, lateText, todayKey } from '../attendanceFormat';
import { ROLE_LABEL } from '../../performance/pages/perfFormat';

// Tiles double as filters. "In the field" overlaps the others (a field person is also on time or late).
const TILES = [
  { key: 'onTime', label: 'On time', states: ['ON_TIME', 'MARKED'], color: '#23935F' },
  { key: 'late', label: 'Late', states: ['LATE'], color: '#D99A1E' },
  { key: 'notIn', label: 'Not checked in', short: 'Not in', states: ['NOT_IN', 'ABSENT'], color: '#858CA3' },
  { key: 'leave', label: 'On leave', states: ['LEAVE', 'HOLIDAY'], color: '#2559A7' },
  { key: 'field', label: 'In the field', field: true, color: '#1479C2' },
];

function Chip({ state, late }) {
  const look = STATE_LOOK[state] || STATE_LOOK.NOT_IN;
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${look.chip}`}>{state === 'LATE' && late ? lateText(late) : look.label}</span>;
}

function Where({ r }) {
  if (!r.checkIn) return <span className="text-paper-400">—</span>;
  const c = r.checkIn;
  return (
    <a href={mapsLink(c.lat, c.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink-700 hover:text-ink-900 font-medium" aria-label={`Check-in spot of ${r.name} on Google Maps`}>
      {r.mode === 'FIELD' ? <Navigation className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
      {r.mode === 'FIELD' ? 'Field' : c.distanceM != null ? `${distance(c.distanceM)} from branch` : 'Map'}
    </a>
  );
}

export default function AttendanceBoard() {
  const { user } = useAuth();
  const token = user?.token;
  const [date, setDate] = useState(todayKey);
  const [branch, setBranch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ date, ...(branch ? { branch } : {}) });
    api.get(`/attendance/board?${qs}`, token)
      .then((r) => { if (live) { setData(r.data); setError(''); } })
      .catch((e) => { if (live) setError(e.message || 'Could not load attendance.'); });
    return () => { live = false; };
  }, [token, date, branch, reload]);

  // Today keeps itself fresh while the page is open.
  useEffect(() => {
    if (!data?.isToday) return undefined;
    const t = setInterval(() => setReload((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, [data?.isToday]);

  const tile = TILES.find((t) => t.key === filter);
  const rows = useMemo(() => (data?.rows || [])
    .filter((r) => !tile || (tile.field ? r.mode === 'FIELD' && r.checkIn : tile.states.includes(r.state)))
    .filter((r) => !q || `${r.name} ${r.role} ${r.branch?.name || ''}`.toLowerCase().includes(q.toLowerCase())), [data, tile, q]);
  const c = data?.counts;
  const inNow = c ? c.onTime + c.late : 0;
  const expected = c ? c.total - c.leave : 0;
  const canSetup = BRANCH_ADMIN_ROLES.includes(user?.role);

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><Clock className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">Attendance</h1>
            <p className="text-sm text-paper-500">Checked in by location at login. Late is after branch start time plus grace.</p>
          </div>
        </div>
        <div className="flex flex-wrap lg:flex-nowrap lg:shrink-0 items-center gap-2">
          <DatePicker value={date} onChange={(v) => v && setDate(v)} max={todayKey()} className="w-44" />
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="h-11 rounded-xl border border-paper-200 bg-white px-3 text-sm text-ink-950 focus:outline-none focus:ring-2 focus:ring-ink-300" aria-label="Branch">
            <option value="">All branches</option>
            {(data?.branches || []).map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
            <option value="none">No branch set</option>
          </select>
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
          {canSetup && <Link to="/attendance/branches" className="h-11 inline-flex items-center gap-2 rounded-xl px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 bg-white hover:bg-paper-50"><Settings2 className="h-4 w-4" />Branches</Link>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}
      {!data && !error && <div className="space-y-4"><div className="h-36 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-96 rounded-3xl bg-paper-100 animate-pulse" /></div>}

      {data && (
        <>
          {/* Headline: who is in, against who is expected */}
          <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
              <div className="lg:w-64 shrink-0">
                <div className="text-sm text-paper-500">{data.isToday ? 'In today' : `In on ${new Date(`${data.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}</div>
                <div className="font-display text-4xl font-bold tabular-nums text-ink-950">{inNow}<span className="text-xl text-paper-400 font-semibold"> / {expected}</span></div>
                <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-paper-100" role="img" aria-label={`${c.onTime} on time, ${c.late} late, ${c.notIn} not in`}>
                  {[['onTime', '#23935F'], ['late', '#D99A1E']].map(([k, col]) => (expected ? <span key={k} style={{ width: `${(c[k] / expected) * 100}%`, background: col }} className="h-full border-r-2 border-white last:border-0" /> : null))}
                </div>
              </div>
              <div className="grid flex-1 grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-2.5">
                {TILES.map((t) => {
                  const on = filter === t.key;
                  return (
                    <button key={t.key} type="button" onClick={() => setFilter(on ? '' : t.key)} aria-pressed={on}
                      className={`text-left rounded-2xl p-2.5 sm:p-3.5 ring-1 transition ${on ? 'ring-2 ring-ink-500 bg-ink-50' : 'ring-paper-200 hover:bg-paper-50'}`}>
                      <div className="flex items-center gap-1.5 text-[11px] sm:text-xs leading-tight text-paper-600"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.color }} /><span className="sm:hidden">{t.short || t.label}</span><span className="hidden sm:inline">{t.label}</span></div>
                      <div className="font-display text-xl sm:text-2xl font-bold tabular-nums text-ink-950 mt-1">{c[t.key]}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="rounded-3xl bg-white ring-1 ring-paper-200 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between px-4 sm:px-5 py-4 border-b border-paper-100">
              <div className="text-sm font-semibold text-ink-950">{tile ? tile.label : 'Everyone'} <span className="text-paper-500 font-normal">({rows.length})</span></div>
              <div className="relative sm:w-72"><Search className="h-4 w-4 text-paper-400 absolute left-3 top-1/2 -translate-y-1/2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, role or branch" className="h-10 w-full rounded-xl border border-paper-200 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ink-300" /></div>
            </div>

            {rows.length === 0 && <div className="p-10 text-center text-sm text-paper-500">{data.rows.length ? 'No one matches this filter.' : 'No people to show for this branch.'}</div>}

            {/* Desktop table */}
            {rows.length > 0 && (
              <table className="hidden md:table w-full text-sm" data-keep-table>
                <thead><tr className="text-left text-xs text-paper-500 bg-paper-50">
                  <th className="px-5 py-2.5 font-medium">Person</th><th className="px-3 py-2.5 font-medium">Branch</th><th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Logged in</th><th className="px-3 py-2.5 font-medium">Where</th><th className="px-5 py-2.5 font-medium text-right">Logged out</th>
                </tr></thead>
                <tbody className="divide-y divide-paper-100">
                  {rows.map((r) => (
                    <tr key={r._id} className="hover:bg-paper-50/60">
                      <td className="px-5 py-3"><div className="flex items-center gap-3"><UserAvatar name={r.name} photo={r.profileImage} size={34} /><div className="min-w-0"><div className="font-semibold text-ink-950 truncate">{r.name}</div><div className="text-xs text-paper-500 truncate">{ROLE_LABEL(r.role)}{r.mode === 'FIELD' ? ' · field role' : ''}</div></div></div></td>
                      <td className="px-3 py-3">{r.branch ? <span className="inline-flex items-center gap-1 text-ink-900"><Building2 className="h-3.5 w-3.5 text-paper-400" />{r.branch.name}</span> : <span className="text-gold-700 text-xs font-medium">Not set</span>}</td>
                      <td className="px-3 py-3"><Chip state={r.state} late={r.lateMinutes} /></td>
                      <td className="px-3 py-3 tabular-nums text-ink-950">{r.checkIn ? clockOf(r.checkIn.at) : r.loginTime ? clock(r.loginTime) : '—'}</td>
                      <td className="px-3 py-3"><Where r={r} /></td>
                      <td className="px-5 py-3 text-right tabular-nums text-paper-600">{r.checkOut ? <span className="inline-flex items-center gap-1"><LogOut className="h-3.5 w-3.5" />{clockOf(r.checkOut.at)}{r.workHours != null && <span className="text-paper-400"> · {r.workHours}h</span>}</span> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Phone list */}
            {rows.length > 0 && (
              <ul className="md:hidden divide-y divide-paper-100">
                {rows.map((r) => (
                  <li key={r._id} className="px-4 py-3.5 flex items-start gap-3">
                    <UserAvatar name={r.name} photo={r.profileImage} size={38} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2"><div className="font-semibold text-ink-950 truncate">{r.name}</div><Chip state={r.state} late={r.lateMinutes} /></div>
                      <div className="text-xs text-paper-500 truncate">{ROLE_LABEL(r.role)} · {r.branch?.name || 'No branch'}</div>
                      {r.checkIn && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="tabular-nums text-ink-950 font-medium">In {clockOf(r.checkIn.at)}</span>
                          {r.checkOut && <span className="tabular-nums text-paper-600">Out {clockOf(r.checkOut.at)}</span>}
                          <Where r={r} />
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
