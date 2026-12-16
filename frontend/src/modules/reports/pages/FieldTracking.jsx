import { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw, MapPin, Navigation, Building2, Briefcase, WifiOff, Battery, ArrowLeft, Route, Clock, CheckCircle2, XCircle, Info, Phone,
} from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import DatePicker from '../../../components/ui/DatePicker';
import UserAvatar from '../../../components/common/UserAvatar';
import { LOGO_GRADIENT } from '../../../components/ui/brand';
import { todayKey } from '../../attendance/attendanceFormat';
import { ROLE_LABEL } from '../../performance/pages/perfFormat';
import LeafletMap from '../components/LeafletMap';

// Field Tracking: where field staff are now, and where each one went on a day.
// Built from the phone's location pings, which are sent only while the CRM is open on the phone.

const time = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '–');
const dur = (m) => { const v = Math.round(m || 0); const h = Math.floor(v / 60); return h ? `${h}h ${v % 60}m` : `${v}m`; };
const dayName = (key) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
const initials = (n) => (n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

const STATUS = {
  moving: { label: 'Moving', color: '#1479C2', chip: 'bg-[#E6F1FA] text-[#0F5E99] ring-[#B9D8F0]' },
  stopped: { label: 'At a place', color: '#23935F', chip: 'bg-go-50 text-go-700 ring-go-200' },
  offline: { label: 'No location', color: '#858CA3', chip: 'bg-paper-100 text-paper-600 ring-paper-200' },
};
const KIND = {
  client: { label: 'Client', color: '#23935F', icon: Briefcase },
  office: { label: 'Office', color: '#2559A7', icon: Building2 },
  unknown: { label: 'Other place', color: '#D99A1E', icon: MapPin },
};

function Tile({ icon: Icon, label, value, sub }) {
  return (
    <div className="rounded-2xl bg-white ring-1 ring-paper-200 p-3.5 min-w-0">
      <div className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</div>
      <div className="font-display text-2xl font-bold tabular-nums text-ink-950 mt-0.5 truncate">{value}</div>
      {sub && <div className="text-[11px] text-paper-500 truncate">{sub}</div>}
    </div>
  );
}

function statusLine(r, isToday) {
  if (!r.tracked) return isToday ? 'No location yet today' : 'No location that day';
  if (r.status === 'stopped') return `At ${r.at?.name || 'a place'} since ${time(r.at?.since)}`;
  if (r.status === 'moving') return 'On the move';
  return isToday ? `Last seen ${time(r.lastSeen)}` : `Seen ${time(r.firstSeen)} to ${time(r.lastSeen)}`;
}

/* ── Board: everyone ───────────────────────────────────────────────────────── */
function Board({ data, onPick }) {
  const tracked = data.people.filter((p) => p.tracked);
  const counts = { moving: 0, stopped: 0, offline: 0 };
  tracked.forEach((p) => { counts[p.status] += 1; });
  const markers = useMemo(() => tracked.map((p) => ({
    lat: p.last.lat, lng: p.last.lng, label: initials(p.name), color: STATUS[p.status].color,
    title: `${p.name}: ${statusLine(p, data.isToday)}`, onClick: () => onPick(p.id),
  })), [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" aria-label="Team summary">
        <Tile icon={Navigation} label={data.isToday ? 'Moving now' : 'Tracked'} value={data.isToday ? counts.moving : tracked.length} sub={`of ${data.people.length} field staff`} />
        <Tile icon={MapPin} label={data.isToday ? 'At a place now' : 'Client visits'} value={data.isToday ? counts.stopped : tracked.reduce((s, p) => s + p.clientVisits, 0)} sub={data.isToday ? 'stopped 5 min or more' : 'stops at client sites'} />
        <Tile icon={Route} label="Distance" value={`${tracked.reduce((s, p) => s + (p.km || 0), 0).toFixed(1)} km`} sub="all field staff" />
        <Tile icon={WifiOff} label="No location" value={data.people.length - counts.moving - counts.stopped} sub={data.isToday ? 'app closed, or no signal' : 'not tracked or offline'} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {tracked.length ? <LeafletMap markers={markers} height={520} fitKey={data.date} />
            : <div className="h-[320px] rounded-2xl bg-paper-50 ring-1 ring-paper-200 flex items-center justify-center text-sm text-paper-500 px-6 text-center">No locations {data.isToday ? 'yet today' : 'on this day'}. Locations come in while field staff have the CRM open on their phone.</div>}
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-paper-600">
            {Object.entries(STATUS).map(([k, s]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.label}</span>)}
          </div>
        </div>
        <ul className="space-y-2 lg:max-h-[560px] lg:overflow-y-auto lg:pr-1" aria-label="Field staff">
          {data.people.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p.id)} className="w-full text-left rounded-2xl p-3.5 ring-1 ring-paper-200 bg-white hover:bg-paper-50">
                <div className="flex items-center gap-3">
                  <UserAvatar name={p.name} photo={p.photo} size={38} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="font-semibold text-ink-950 truncate">{p.name}</span>
                      {p.tracked && <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${STATUS[p.status].chip}`}>{STATUS[p.status].label}</span>}</div>
                    <div className="text-xs text-paper-500 truncate">{statusLine(p, data.isToday)}</div>
                  </div>
                </div>
                {p.tracked && (
                  <div className="mt-2.5 grid grid-cols-4 gap-1 text-center">
                    {[['km', p.km], ['Stops', p.stops], ['Clients', p.clientVisits], ['No signal', dur(p.gapMinutes)]].map(([k, v]) => <div key={k}><div className="text-sm font-semibold tabular-nums text-ink-950">{v}</div><div className="text-[10px] text-paper-500">{k}</div></div>)}
                  </div>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ── One person's day ──────────────────────────────────────────────────────── */
function Day({ d, onBack, showBack }) {
  const s = d.summary;
  const { markers, lines } = useMemo(() => {
    const mk = [];
    let n = 0;
    d.items.forEach((x) => {
      if (x.type !== 'stop') return;
      n += 1;
      mk.push({ lat: x.lat, lng: x.lng, label: n, color: KIND[x.kind].color, title: `${n}. ${x.name}, ${time(x.from)} to ${time(x.to)} (${dur(x.minutes)})` });
    });
    const ln = d.items.filter((x) => x.type === 'travel').map((x) => ({ points: x.path, color: '#2559A7' }));
    d.items.filter((x) => x.type === 'gap').forEach((g) => ln.push({ points: [g.fromPt, g.toPt], color: '#858CA3', dashed: true }));
    return { markers: mk, lines: ln };
  }, [d]);

  // Stop numbers, the same on the map and in the list.
  const stopNo = useMemo(() => d.items.map((x, i) => (x.type === 'stop' ? d.items.slice(0, i + 1).filter((y) => y.type === 'stop').length : null)), [d]);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        {showBack && <button type="button" onClick={onBack} className="h-11 inline-flex items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 bg-white hover:bg-paper-50"><ArrowLeft className="h-4 w-4" />All staff</button>}
        <UserAvatar name={d.person.name} photo={d.person.photo} size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold text-ink-950 truncate">{d.person.name}</h2>
          <div className="text-sm text-paper-500">{ROLE_LABEL(d.person.role)}{s.tracked ? `. First seen ${time(s.firstSeen)}, last ${time(s.lastSeen)}` : ''}</div>
        </div>
        {d.person.phone && <a href={`tel:${d.person.phone}`} className="h-11 inline-flex items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 bg-white hover:bg-paper-50"><Phone className="h-4 w-4" />Call</a>}
      </div>

      {!s.tracked ? (
        <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-8 text-center text-sm text-paper-500">No location {d.isToday ? 'yet today' : 'on this day'}. Locations come in while the CRM is open on their phone.</div>
      ) : (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5" aria-label="Day summary">
            <Tile icon={Route} label="Distance" value={`${s.km} km`} sub={`${dur(s.travelMinutes)} travelling`} />
            <Tile icon={Briefcase} label="Client visits" value={s.clientVisits} sub={`${dur(s.clientMinutes)} at clients`} />
            <Tile icon={Building2} label="In office" value={dur(s.officeMinutes)} sub="at a branch" />
            <Tile icon={MapPin} label="Stops" value={s.stops} sub={`${dur(s.stopMinutes)} in total`} />
            <Tile icon={WifiOff} label="No location" value={dur(s.gapMinutes)} sub="app closed or no signal" />
            <Tile icon={Battery} label="Battery" value={s.last.battery != null ? `${s.last.battery}%` : '–'} sub={`at ${time(s.lastSeen)}`} />
          </section>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div>
              <LeafletMap markers={markers} lines={lines} height={500} fitKey={`${d.person.id}-${d.date}`} />
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-paper-600">
                {Object.values(KIND).map((k) => <span key={k.label} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: k.color }} />{k.label}</span>)}
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#2559A7]" />Route</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-[#858CA3]" />No location</span>
              </div>
            </div>

            <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="tl-h">
              <h3 id="tl-h" className="font-display text-lg font-bold text-ink-950 mb-4">The day, in order</h3>
              <ol>
                {d.items.map((x, i) => {
                  if (x.type === 'stop') {
                    const k = KIND[x.kind];
                    return (
                      <li key={i} className="grid grid-cols-[28px_1fr] gap-3 pb-4">
                        <span className="h-7 w-7 rounded-full text-white text-xs font-bold flex items-center justify-center" style={{ background: k.color }}>{stopNo[i]}</span>
                        <div className="min-w-0">
                          <div className="flex items-baseline justify-between gap-2"><span className="font-semibold text-ink-950 truncate">{x.name}</span><span className="text-sm font-semibold tabular-nums text-ink-950 shrink-0">{dur(x.minutes)}</span></div>
                          <div className="text-xs text-paper-500">{k.label}, {time(x.from)} to {time(x.to)}. <a className="underline hover:text-ink-800" href={mapsLink(x.lat, x.lng)} target="_blank" rel="noreferrer">Open in Maps</a></div>
                        </div>
                      </li>
                    );
                  }
                  if (x.type === 'travel') {
                    return (
                      <li key={i} className="grid grid-cols-[28px_1fr] gap-3 pb-4">
                        <span className="flex justify-center"><Navigation className="h-4 w-4 text-[#2559A7] mt-0.5" /></span>
                        <div className="text-sm text-paper-600">Travelled {x.km} km in {dur(x.minutes)} <span className="text-xs text-paper-400">({time(x.from)} to {time(x.to)})</span></div>
                      </li>
                    );
                  }
                  return (
                    <li key={i} className="grid grid-cols-[28px_1fr] gap-3 pb-4">
                      <span className="flex justify-center"><WifiOff className="h-4 w-4 text-paper-500 mt-0.5" /></span>
                      <div className="text-sm text-paper-600">No location for {dur(x.minutes)} <span className="text-xs text-paper-400">({time(x.from)} to {time(x.to)})</span>
                        <div className="text-xs text-paper-400">{x.sameSpot ? 'Same place before and after.' : 'Moved somewhere in between.'}</div></div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>
        </>
      )}

      {d.planned.length > 0 && (
        <section className="rounded-3xl bg-white ring-1 ring-paper-200 p-5" aria-labelledby="pl-h">
          <h3 id="pl-h" className="font-display text-lg font-bold text-ink-950 mb-3">Meetings planned for the day</h3>
          <ul className="divide-y divide-paper-100">
            {d.planned.map((a) => (
              <li key={a.id} className="py-2.5 flex items-center gap-3">
                {a.visited ? <CheckCircle2 className="h-5 w-5 text-go-600 shrink-0" /> : <XCircle className={`h-5 w-5 shrink-0 ${a.located ? 'text-stop-500' : 'text-paper-300'}`} />}
                <div className="min-w-0 flex-1"><div className="font-semibold text-ink-950 truncate">{a.name}</div><div className="text-xs text-paper-500 truncate">{[a.time, a.venue].filter(Boolean).join(', ')}</div></div>
                <div className="text-xs text-right shrink-0">{a.visited ? <span className="text-go-700">Was there {time(a.arrived)}, {dur(a.minutes)}</span> : a.located ? <span className="text-stop-700">No stop near the meeting spot</span> : <span className="text-paper-400">Meeting location not recorded</span>}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.skipped > 0 && <p className="text-xs text-paper-500">{d.skipped} inaccurate location readings were left out.</p>}
    </div>
  );
}

export default function FieldTracking() {
  const { user } = useAuth();
  const token = user?.token;
  const [date, setDate] = useState(todayKey);
  const [who, setWho] = useState('');
  const [board, setBoard] = useState(null);
  const [day, setDay] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    api.get(`/timeline/field-board?date=${date}`, token)
      .then((r) => {
        if (!live) return;
        setBoard(r.data); setError('');
        if (r.data.people.length === 1) setWho(r.data.people[0].id); // an executive sees only their own day
      })
      .catch((e) => { if (live) setError(e.message || 'Could not load field tracking.'); });
    return () => { live = false; };
  }, [token, date, reload]);

  useEffect(() => {
    if (!who) return undefined;
    let live = true;
    api.get(`/timeline/field-day/${who}?date=${date}`, token)
      .then((r) => { if (live) { setDay(r.data); setError(''); } })
      .catch((e) => { if (live) setError(e.message || 'Could not load the day.'); });
    return () => { live = false; };
  }, [token, who, date, reload]);

  // Today refreshes itself every minute while open.
  useEffect(() => {
    if (!board?.isToday) return undefined;
    const t = setInterval(() => setReload((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, [board?.isToday]);

  const solo = board?.people.length === 1;
  const pick = (id) => { setDay(null); setWho(id); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><Navigation className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">Field tracking</h1>
            <p className="text-sm text-paper-500">{board ? `${dayName(board.date)}${board.isToday ? ', live' : ''}` : 'Where field staff went and how long they stayed'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DatePicker value={date} onChange={(v) => v && setDate(v)} max={todayKey()} className="w-44" />
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-11 w-11 rounded-xl ring-1 ring-paper-200 bg-white flex items-center justify-center text-ink-700 hover:bg-paper-50" aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </header>

      <div className="flex items-start gap-2 rounded-2xl bg-ink-50 px-4 py-3 text-sm text-ink-800">
        <Info className="h-4 w-4 mt-0.5 shrink-0" />
        <span>Location is recorded about once a minute while the CRM is open on the phone, with location allowed. When the app is closed, the phone is off or there is no signal, the day shows "No location" for that time.</span>
      </div>

      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}
      {!board && !error && <div className="space-y-4"><div className="h-24 rounded-3xl bg-paper-100 animate-pulse" /><div className="h-[480px] rounded-3xl bg-paper-100 animate-pulse" /></div>}
      {board && !board.people.length && <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-8 text-center text-sm text-paper-500">There are no field or sales staff for you to track.</div>}

      {board && board.people.length > 0 && (who
        ? (day ? <Day d={day} showBack={!solo} onBack={() => { setWho(''); setDay(null); }} /> : <div className="h-[480px] rounded-3xl bg-paper-100 animate-pulse" />)
        : <Board data={board} onPick={pick} />)}
      {board && <p className="flex items-center gap-1.5 text-xs text-paper-500"><Clock className="h-3.5 w-3.5" />A stop is {board.rules.STOP_MIN_MINUTES} minutes or more within {board.rules.STOP_RADIUS_M} m. Gaps over {board.rules.GAP_MINUTES} minutes count as no location.</p>}
    </div>
  );
}
