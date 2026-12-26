import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Footprints } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { visitApi } from '../../services/api';
import { Card } from '../admin/components/AdminCharts';
import UserAvatar from '../../components/common/UserAvatar';
import { todayKey } from '../attendance/attendanceFormat';
import VisitPhoto from './VisitPhoto';
import { dayVisitsPath, visitTime } from './visitFormat';

/** Today's field visits on the admin and manager dashboards: how many, by whom, and the newest ones. */
export default function FieldVisitsCard({ person, className = '' }) {
  const { user } = useAuth();
  const [state, setState] = useState({ person: undefined, data: null, error: false });
  const day = todayKey();
  useEffect(() => {
    let live = true;
    visitApi.made({ from: day, brief: 1, ...(person ? { person } : {}) }, user?.token)
      .then((r) => { if (live) setState({ person, data: r.data, error: false }); })
      .catch(() => { if (live) setState({ person, data: null, error: true }); });
    return () => { live = false; };
  }, [person, day, user?.token]);

  const ready = state.person === person && (state.data || state.error);
  const d = ready ? state.data : null;
  const people = d && !person ? d.people.filter((p) => p.visits > 0) : [];
  return (
    <Card className={className} icon={Footprints} tint="#0891B2" title="Field visits today" subtitle={person ? 'Client visits you made' : 'Who visited clients, and where'}
      action={<Link to={dayVisitsPath({ from: day, person })} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-indigo-700 hover:underline">All visits<ChevronRight className="h-4 w-4" aria-hidden /></Link>}>
      {!ready ? <div className="h-24 animate-pulse rounded-2xl bg-slate-200/50" aria-label="Loading visits" /> : state.error ? <p className="text-sm text-slate-600">The visits could not be loaded. Refresh the page to try again.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div className="min-w-0">
            <Link to={dayVisitsPath({ from: day, person })} className="inline-flex items-baseline gap-2 rounded-lg hover:underline" aria-label={`${d.total} field visits today, see them all`}>
              <span className="text-4xl font-bold tabular-nums text-slate-900">{d.total}</span><span className="text-sm text-slate-700">{d.total === 1 ? 'visit made' : 'visits made'}</span>
            </Link>
            <p className="mt-1 text-xs text-slate-600">{[`${d.prospects} became prospects`, `${d.orders} orders`, `${d.planned} still to visit`].join(', ')}</p>
            {people.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {people.slice(0, 6).map((p) => (
                  <li key={p.id}><Link to={dayVisitsPath({ from: day, person: p.id })} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/80 bg-white/70 px-3 text-sm font-medium text-slate-900 hover:bg-white">
                    <UserAvatar name={p.name} photo={p.photo} size={24} />{p.name}<b className="tabular-nums">{p.visits}</b>
                  </Link></li>
                ))}
              </ul>
            )}
          </div>
          {d.visits.length === 0 ? <p className="self-center text-sm text-slate-600">No visits recorded yet today.</p> : (
            <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
              {d.visits.map((v) => (
                <li key={v.id} className="min-w-0"><Link to={`/visits/${v.id}`} className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/60 p-2 hover:bg-white">
                  <VisitPhoto src={v.photos[0]} alt="" link={false} className="h-14 w-14 shrink-0 rounded-xl" />
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{v.business}</span><span className="block truncate text-xs text-slate-600">{[!person && v.person?.name, v.time && visitTime(v.time)].filter(Boolean).join(', ')}</span><span className="block truncate text-xs text-slate-600">{v.place}</span></span>
                </Link></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
