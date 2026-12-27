import { useEffect, useMemo, useState } from 'react';
import { dial } from '../../modules/calls/openCall';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Camera, CalendarClock, CheckCircle2, MapPin, MessageCircle, Navigation, Phone, UserPlus, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { visitApi } from '../../services/api';
import UserAvatar from '../../components/common/UserAvatar';
import LeafletMap from '../reports/components/LeafletMap';
import { ROLE_LABEL } from '../performance/pages/perfFormat';
import MakeProspectDialog from './MakeProspectDialog';
import VisitPhoto from './VisitPhoto';
import { directionsLink, outcomeOf, phoneDigits, prospectPath, visitDate, visitTime, waLink } from './visitFormat';

const CARD = 'rounded-3xl bg-white ring-1 ring-paper-200 p-5 sm:p-6';
const BTN = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold';
const LINE = `${BTN} bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50`;
const Fact = ({ label, children }) => (
  <div className="min-w-0"><dt className="text-xs text-paper-500">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium text-ink-950">{children || '–'}</dd></div>
);

// One field visit: who was met, where, the photo, what happened, and what to do next.
export default function VisitDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState({ id: null, v: null, error: '' });
  const [reload, setReload] = useState(0);
  const [making, setMaking] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    let live = true;
    visitApi.detail(id, user?.token)
      .then((r) => { if (live) setState({ id, v: r.data, error: '' }); })
      .catch((e) => { if (live) setState({ id, v: null, error: e.message || 'Could not load this visit.' }); });
    return () => { live = false; };
  }, [id, user?.token, reload]);

  const v = state.id === id ? state.v : null;
  const markers = useMemo(() => (v?.lat != null ? [{ lat: v.lat, lng: v.lng, label: '', color: outcomeOf(v.outcome, v.made).color, title: v.business }] : []), [v]);
  const back = () => (location.key === 'default' ? navigate('/') : navigate(-1));

  const top = <button type="button" onClick={back} className={LINE}><ArrowLeft className="h-4 w-4" aria-hidden />Back</button>;
  if (state.id === id && state.error) return <div className="mx-auto max-w-[1100px] space-y-4">{top}<p role="alert" className="rounded-2xl bg-stop-50 p-4 text-sm text-stop-800">{state.error}</p></div>;
  if (!v) return <div className="mx-auto max-w-[1100px] space-y-4">{top}<div className="h-96 animate-pulse rounded-3xl bg-paper-100" aria-label="Loading the visit" /></div>;

  const out = outcomeOf(v.outcome, v.made);
  const phone = phoneDigits(v.phone);
  const p = v.prospect;
  return (
    <div className="mx-auto max-w-[1100px] space-y-4 pb-10 sm:space-y-5">
      {top}
      {note && <p role="status" className="flex items-center gap-2 rounded-2xl bg-go-50 px-4 py-3 text-sm text-go-800"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />{note}</p>}

      <header className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words font-display text-2xl font-bold tracking-tight text-ink-950 sm:text-[28px]">{v.business}</h1>
            <p className="mt-1 text-sm text-paper-600">{[v.contact !== v.business && v.contact, v.phone].filter(Boolean).join(', ') || 'No contact saved'}</p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${out.chip}`}>{out.label}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {v.canRecord && <Link to={`/field?record=${v.id}`} className={`${BTN} bg-ink-700 text-white hover:bg-ink-800`}><Camera className="h-4 w-4" aria-hidden />Record this visit</Link>}
          {v.canConvert && !(p && !p.open) && <button type="button" onClick={() => setMaking(true)} className={`${BTN} bg-ink-700 text-white hover:bg-ink-800`}><UserPlus className="h-4 w-4" aria-hidden />{p ? 'Add to prospect' : 'Make prospect'}</button>}
          {p?.open && <Link to={prospectPath(user, p.phone, p.ownerId)} className={LINE}><UserRound className="h-4 w-4" aria-hidden />Open prospect</Link>}
          {phone.length === 10 && <a href={`tel:${phone}`} onClick={dial} className={LINE}><Phone className="h-4 w-4" aria-hidden />Call</a>}
          {phone.length === 10 && <a href={waLink(phone)} target="_blank" rel="noopener noreferrer" className={LINE}><MessageCircle className="h-4 w-4" aria-hidden />WhatsApp</a>}
          {(v.lat != null || v.place) && <a href={directionsLink(v)} target="_blank" rel="noopener noreferrer" className={LINE}><Navigation className="h-4 w-4" aria-hidden />Directions</a>}
        </div>
        {p && <p className="mt-3 text-sm text-paper-600">{p.linked ? `This visit became a prospect${p.owner ? ` with ${p.owner}` : ''}.` : p.open ? `This number is already a prospect${p.owner ? ` with ${p.owner}` : ''}. Add this visit to it.` : `This number is already a prospect with ${p.owner || 'another executive'}.`}</p>}
      </header>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className={CARD} aria-labelledby="v-what">
          <h2 id="v-what" className="font-display text-lg font-bold text-ink-950">{v.made ? 'What happened' : 'The plan'}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
            <Fact label="Date">{visitDate(v.day)}</Fact>
            <Fact label="Time">{v.time ? visitTime(v.time) : v.made ? 'Not recorded' : v.slot}</Fact>
            <Fact label="Purpose">{v.purpose}</Fact>
            <Fact label="Next follow-up">{visitDate(v.followUpDate)}</Fact>
            <div className="col-span-2"><Fact label="Remark">{v.remark || 'No remark added'}</Fact></div>
          </dl>
          {v.savedLater && <p className="mt-4 rounded-xl bg-gold-50 px-3 py-2 text-xs text-gold-900">Added later, on {visitDate(v.savedAt)}.</p>}
          {v.person && (
            <div className="mt-5 flex items-center gap-3 border-t border-paper-100 pt-4">
              <UserAvatar name={v.person.name} photo={v.person.photo} size={40} />
              <div className="min-w-0"><div className="truncate text-sm font-semibold text-ink-950">{v.person.name}</div><div className="text-xs text-paper-500">{ROLE_LABEL(v.person.role)}</div></div>
            </div>
          )}
        </section>

        <section className={CARD} aria-labelledby="v-photo">
          <h2 id="v-photo" className="font-display text-lg font-bold text-ink-950">Photo</h2>
          <div className="mt-4 grid gap-3">
            {v.photos.length ? v.photos.map((src, i) => <VisitPhoto key={src} src={src} alt={`Photo ${i + 1} from the visit to ${v.business}`} className="max-h-[420px] min-h-40 w-full rounded-2xl" />)
              : <p className="rounded-2xl bg-paper-50 px-4 py-8 text-center text-sm text-paper-500">{v.made ? 'No photo was saved with this visit.' : 'The photo is taken when the visit is recorded.'}</p>}
          </div>
        </section>
      </div>

      <section className={CARD} aria-labelledby="v-place">
        <h2 id="v-place" className="font-display text-lg font-bold text-ink-950">Place</h2>
        <p className="mt-1 flex items-start gap-1.5 text-sm text-paper-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{v.place || 'No place saved'}</p>
        {markers.length > 0
          ? <div className="mt-4"><LeafletMap markers={markers} height={300} fitKey={v.id} />{v.savedLater && <p className="mt-2 text-xs text-paper-500">Where the visit was saved from.</p>}</div>
          : v.made && <p className="mt-3 text-xs text-paper-500">The exact map point was not saved with this visit.</p>}
      </section>

      {v.otherVisits.length > 0 && (
        <section className={CARD} aria-labelledby="v-other">
          <h2 id="v-other" className="font-display text-lg font-bold text-ink-950">Other visits to this client</h2>
          <ul className="mt-2 divide-y divide-paper-100">
            {v.otherVisits.map((o) => {
              const x = outcomeOf(o.outcome, o.made);
              return (
                <li key={o.id}><Link to={`/visits/${o.id}`} className="flex min-h-12 items-center gap-3 py-2.5 hover:bg-paper-50">
                  <CalendarClock className="h-4 w-4 shrink-0 text-paper-400" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-ink-950">{visitDate(o.day)}</span><span className="block truncate text-xs text-paper-500">{[o.person?.name, o.remark || o.purpose].filter(Boolean).join(', ')}</span></span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${x.chip}`}>{x.label}</span>
                </Link></li>
              );
            })}
          </ul>
        </section>
      )}

      {making && <MakeProspectDialog visit={v} onClose={() => setMaking(false)} onDone={(r) => { setMaking(false); setNote(r.joined || r.already ? 'This visit is now part of the prospect.' : 'Prospect made from this visit.'); setReload((n) => n + 1); }} />}
    </div>
  );
}
