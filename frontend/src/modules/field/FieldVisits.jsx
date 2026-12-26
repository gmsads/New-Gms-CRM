import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarClock, MapPin, RefreshCw, ShoppingBag, UserPlus, Footprints } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { visitApi } from '../../services/api';
import DatePicker from '../../components/ui/DatePicker';
import UserAvatar from '../../components/common/UserAvatar';
import { LOGO_GRADIENT } from '../../components/ui/brand';
import { todayKey } from '../attendance/attendanceFormat';
import LeafletMap from '../reports/components/LeafletMap';
import VisitPhoto from './VisitPhoto';
import { outcomeOf, visitDate, visitTime } from './visitFormat';

const KEY = /^\d{4}-\d{2}-\d{2}$/;
const longDay = (k) => new Date(`${k}T00:00:00+05:30`).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = (k) => visitDate(`${k}T00:00:00+05:30`);

const Tile = ({ icon: Icon, label, value }) => (
  <div className="min-w-0 rounded-2xl bg-white p-3.5 ring-1 ring-paper-200">
    <div className="flex items-center gap-1.5 text-xs text-paper-600"><Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{label}</span></div>
    <div className="mt-0.5 font-display text-2xl font-bold tabular-nums text-ink-950">{value}</div>
  </div>
);

function VisitCard({ v, n, showDay, showPerson }) {
  const out = outcomeOf(v.outcome, v.made);
  const when = [showDay && visitDate(v.day, { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }), v.time ? visitTime(v.time) : v.made ? 'Time not recorded' : v.slot].filter(Boolean).join(', ');
  return (
    <li className="relative flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-paper-200 focus-within:ring-2 focus-within:ring-ink-400 hover:bg-paper-50 sm:gap-4 sm:p-4">
      <VisitPhoto src={v.photos[0]} alt={`Visit to ${v.business}`} link={false} className="h-24 w-24 shrink-0 rounded-xl sm:h-28 sm:w-32" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <h3 className="min-w-0 break-words text-sm font-semibold text-ink-950 sm:text-base">
            <Link to={`/visits/${v.id}`} className="outline-none after:absolute after:inset-0">{n ? `${n}. ` : ''}{v.business}</Link>
          </h3>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${out.chip}`}>{out.label}</span>
        </div>
        <p className="mt-0.5 text-xs text-paper-600">{[when, showPerson && v.person?.name].filter(Boolean).join(', ')}</p>
        <p className="mt-1 flex items-start gap-1 text-xs text-paper-600"><MapPin className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden /><span className="line-clamp-2">{v.place || 'No place saved'}</span></p>
        {(v.remark || v.purpose) && <p className="mt-1 line-clamp-2 text-sm text-ink-900">{v.remark || v.purpose}</p>}
        {v.prospectId && <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-go-700"><UserPlus className="h-3.5 w-3.5" aria-hidden />Now a prospect</p>}
      </div>
    </li>
  );
}

// Every field visit of a day (or a period), with photo, time, place and outcome.
export default function FieldVisits() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const from = KEY.test(params.get('from') || '') ? params.get('from') : todayKey();
  const to = KEY.test(params.get('to') || '') ? params.get('to') : from;
  const person = params.get('person') || '';
  const [reload, setReload] = useState(0);
  const key = [from, to, person, reload].join();
  const [state, setState] = useState({ key: '', data: null, error: '' });

  useEffect(() => {
    let live = true;
    visitApi.made({ from, to, ...(person ? { person } : {}) }, user?.token)
      .then((r) => { if (live) setState({ key, data: r.data, error: '' }); })
      .catch((e) => { if (live) setState({ key, data: null, error: e.message || 'Could not load the visits.' }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (next) => setParams(() => {
    const all = { from, to, person, ...next };
    const q = new URLSearchParams({ from: all.from });
    if (all.to !== all.from) q.set('to', all.to);
    if (all.person) q.set('person', all.person);
    return q;
  }, { replace: true });

  const loading = state.key !== key;
  const d = loading ? null : state.data;
  const markers = useMemo(() => (d ? d.visits.map((v, i) => ({ v, n: i + 1 })).filter(({ v }) => v.lat != null)
    .map(({ v, n }) => ({ lat: v.lat, lng: v.lng, label: n, color: outcomeOf(v.outcome, v.made).color, title: `${n}. ${v.business}${v.person ? `, ${v.person.name}` : ''}`, onClick: () => navigate(`/visits/${v.id}`) })) : []), [d, navigate]);
  const oneDay = from === to;
  const chosen = d?.people.find((p) => p.id === person);
  const title = oneDay ? (from === todayKey() ? `Today, ${longDay(from)}` : longDay(from)) : `${shortDay(from)} to ${shortDay(to)}`;

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 pb-10">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm" style={{ background: LOGO_GRADIENT }}><Footprints className="h-6 w-6" aria-hidden /></span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px]">Field visits</h1>
            <p className="text-sm text-paper-500">{title}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DatePicker range from={from} to={to} max={todayKey()} onChange={(r) => { if (r.from) change({ from: r.from, to: r.to || r.from }); }} className="min-w-0 flex-1 lg:w-64 lg:flex-none" />
          <button type="button" onClick={() => setReload((n) => n + 1)} aria-label="Refresh" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </header>

      {!loading && state.error && <p role="alert" className="rounded-2xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{state.error}</p>}
      {loading && <div className="space-y-4" aria-label="Loading visits"><div className="h-20 animate-pulse rounded-2xl bg-paper-100" /><div className="h-80 animate-pulse rounded-3xl bg-paper-100" /></div>}

      {d && (
        <>
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" aria-label="Totals">
            <Tile icon={Footprints} label="Visits made" value={d.total} />
            <Tile icon={UserPlus} label="Became prospects" value={d.prospects} />
            <Tile icon={ShoppingBag} label="Orders confirmed" value={d.orders} />
            <Tile icon={CalendarClock} label="Still to visit" value={d.planned} />
          </section>

          {d.people.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Show visits of">
              {[{ id: '', name: 'Everyone', visits: d.people.reduce((s, p) => s + p.visits, 0) }, ...d.people].map((p) => (
                <button key={p.id || 'all'} type="button" aria-pressed={person === p.id} onClick={() => change({ person: p.id })}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${person === p.id ? 'bg-ink-700 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>
                  {p.id && <UserAvatar name={p.name} photo={p.photo} size={24} />}{p.name}<span className={`tabular-nums ${person === p.id ? 'text-white/80' : 'text-paper-500'}`}>{p.visits}</span>
                </button>
              ))}
            </div>
          )}

          <div className={`grid gap-5 ${markers.length ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}`}>
            {markers.length > 0 && (
              <section aria-label="Map of visits" className="lg:order-2">
                <LeafletMap markers={markers} height={window.innerWidth < 1024 ? 260 : 480} fitKey={key} />
                {markers.length < d.visits.length && <p className="mt-2 text-xs text-paper-500">{d.visits.length - markers.length} of {d.visits.length} visits have no map point saved.</p>}
              </section>
            )}
            <section aria-label="Visits" className="min-w-0 space-y-2.5">
              {d.visits.length === 0 && (
                <p className="rounded-3xl bg-white p-8 text-center text-sm text-paper-500 ring-1 ring-paper-200">{chosen ? `${chosen.name} has` : 'There are'} no visits recorded {oneDay ? 'on this day' : 'in these dates'}.{chosen || !oneDay ? '' : ' Pick another day above.'}</p>
              )}
              <ul className="space-y-2.5">{d.visits.map((v, i) => <VisitCard key={v.id} v={v} n={i + 1} showDay={!oneDay} showPerson={!person} />)}</ul>
              {d.limited && <p className="text-xs text-paper-500">Showing the newest {d.visits.length} of {d.total}. Pick fewer days to see the rest.</p>}
              {d.plannedVisits.length > 0 && (
                <>
                  <h2 className="pt-3 font-display text-lg font-bold text-ink-950">Planned, not recorded yet</h2>
                  <ul className="space-y-2.5">{d.plannedVisits.map((v) => <VisitCard key={v.id} v={v} showDay={!oneDay} showPerson={!person} />)}</ul>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
