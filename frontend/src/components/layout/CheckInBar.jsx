import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, MapPin, LocateFixed, X, AlertTriangle, Navigation, Building2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { getPosition } from '../../services/geo';
import { EXEMPT_ROLES, distance, lateText, clockOf } from '../../modules/attendance/attendanceFormat';

const hideKey = (uid, date) => `gms_checkin_hidden_${uid}_${date}`;

// Looks for today's check-in and, if there isn't one, checks the person in from their location.
// Runs once when the app opens after login. Office staff must be inside their branch fence;
// field roles can be anywhere.
export default function CheckInBar() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const token = user?.token;
  const exempt = !user || EXEMPT_ROLES.includes(user.role);
  const [s, setS] = useState({ phase: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (exempt || !token) return undefined;
    let live = true;
    const put = (v) => { if (live) setS(v); };
    api.get('/attendance/me/today', token)
      .then((r) => {
        const t = r.data;
        if (t.mode === 'EXEMPT' || ['LEAVE', 'HOLIDAY'].includes(t.record?.status)) return put({ phase: 'hidden' });
        if (t.record?.checkIn) return put({ phase: 'done', today: t, fresh: false });
        // Office staff with no branch can't check in anywhere: say so without asking for location.
        if (t.mode === 'OFFICE' && !t.branch) return put({ phase: 'error', today: t, error: { code: 'NO_BRANCH', message: 'You are not assigned to a branch yet. Ask HR to set your branch.' } });
        put({ phase: 'locating', today: t });
        return getPosition({ maximumAge: 0 })
          .then((fix) => api.post('/attendance/me/check-in', fix, token))
          .then((res) => put({ phase: 'done', today: { ...t, record: res.data.record, branch: res.data.branch || t.branch }, fresh: true }))
          .catch((e) => put({ phase: 'error', today: t, error: { code: e.code || e.data?.code, message: e.message } }));
      })
      .catch(() => put({ phase: 'hidden' }));
    return () => { live = false; };
  }, [token, exempt, attempt]);

  // A success note fades on its own; it can also be closed for the day.
  useEffect(() => {
    if (s.phase !== 'done' || !s.fresh) return undefined;
    const t = setTimeout(() => setS((x) => ({ ...x, fresh: false })), 6000);
    return () => clearTimeout(t);
  }, [s.phase, s.fresh]);

  if (exempt || s.phase === 'hidden' || s.phase === 'loading') return null;
  const t = s.today;
  const field = t?.mode === 'FIELD';
  // Once checked in, the confirmation stays on the dashboard only; other pages get their space back.
  if (s.phase === 'done' && !s.fresh && (pathname !== '/' || localStorage.getItem(hideKey(user._id, t.date)))) return null;
  const retry = () => { setS({ phase: 'locating', today: t }); setAttempt((n) => n + 1); };
  const hide = () => { localStorage.setItem(hideKey(user._id, t.date), '1'); setS((x) => ({ ...x, phase: 'hidden' })); };

  if (s.phase === 'locating') {
    return (
      <div role="status" className="mb-5 rounded-2xl bg-white ring-1 ring-ink-100 px-4 py-3 flex items-center gap-3">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-ink-50 text-ink-600">
          <span className="absolute inset-0 rounded-xl bg-ink-200/60 animate-ping" />
          <LocateFixed className="relative h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink-950">Checking you in…</div>
          <div className="text-xs text-paper-500">Finding your location{t?.branch && !field ? ` near ${t.branch.name}` : ''}. Allow location if your browser asks.</div>
        </div>
      </div>
    );
  }

  if (s.phase === 'done') {
    const r = t.record;
    const late = r.onTime === false;
    return (
      <div role="status" className={`mb-5 rounded-2xl px-4 py-3 flex items-center gap-3 ring-1 ${late ? 'bg-gold-50 ring-gold-200' : 'bg-go-50 ring-go-200'}`}>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${late ? 'bg-gold-500' : 'bg-go-500'}`}>
          {field ? <Navigation className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className={`text-sm font-semibold ${late ? 'text-gold-800' : 'text-go-800'}`}>
            {s.fresh ? 'Checked in' : 'You are checked in'} at {clockOf(r.checkIn.at)} · {late ? lateText(r.lateMinutes) : 'on time'}
          </div>
          <div className={`text-xs ${late ? 'text-gold-700' : 'text-go-700'}`}>
            {field
              ? 'Field day: your location stays on while you are logged in. Logging out records where you finished.'
              : `${t.branch?.name || 'Your branch'}${r.checkIn.distanceM != null ? ` · ${distance(r.checkIn.distanceM)} from the branch` : ''}`}
          </div>
        </div>
        <button type="button" onClick={hide} aria-label="Hide for today" className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center ${late ? 'text-gold-700 hover:bg-gold-100' : 'text-go-700 hover:bg-go-100'}`}><X className="h-4 w-4" /></button>
      </div>
    );
  }

  // Could not check in: say why and what to do.
  const e = s.error || {};
  const look = {
    OUTSIDE_FENCE: { icon: MapPin, title: 'You are outside your branch', body: `${e.message} You can keep working in the CRM; check in once you reach the branch.` },
    DENIED: { icon: LocateFixed, title: 'Turn on location to check in', body: e.message },
    UNAVAILABLE: { icon: LocateFixed, title: 'Location is off', body: e.message },
    TIMEOUT: { icon: LocateFixed, title: 'Could not find your location', body: e.message },
    ROUGH_LOCATION: { icon: LocateFixed, title: 'Location is too rough', body: e.message },
    NO_BRANCH: { icon: Building2, title: 'No branch set for you', body: e.message },
  }[e.code] || { icon: AlertTriangle, title: 'Could not check you in', body: e.message || 'Something went wrong. Try again.' };
  const Icon = look.icon;
  return (
    <div role="alert" className="mb-5 rounded-2xl bg-white ring-1 ring-gold-200 overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-50 text-gold-700"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-ink-950">{look.title}</div>
          <p className="text-sm text-paper-600 mt-0.5">{look.body}</p>
        </div>
      </div>
      {e.code !== 'NO_BRANCH' && (
        <div className="flex items-center justify-end gap-2 border-t border-paper-100 bg-paper-50 px-4 py-2.5">
          <span className="mr-auto text-xs text-paper-500">Not checked in yet</span>
          <button type="button" onClick={retry} className="h-9 rounded-xl bg-ink-700 px-4 text-sm font-semibold text-white hover:bg-ink-800">Try again</button>
        </div>
      )}
    </div>
  );
}
