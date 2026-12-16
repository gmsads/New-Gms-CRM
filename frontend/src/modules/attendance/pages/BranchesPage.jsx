import { useEffect, useMemo, useState } from 'react';
import { MapPin, Plus, Pencil, Users, Clock, Crosshair, ExternalLink, Search, Check, AlertTriangle, LocateFixed, Building2 } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import Modal from '../../../components/ui/Modal';
import UserAvatar from '../../../components/common/UserAvatar';
import { LOGO_GRADIENT } from '../../../components/ui/brand';
import { getPosition } from '../../../services/geo';
import { distance, mapsLink, parseCoords, clock } from '../attendanceFormat';
import { ROLE_LABEL } from '../../performance/pages/perfFormat';

const EMPTY = { name: '', code: '', city: '', address: '', lat: '', lng: '', radiusMeters: 200, startTime: '09:30', graceMinutes: 15, isActive: true };
const GRACE = [0, 5, 10, 15, 20, 30, 45, 60];

// A small picture of the fence: the branch pin and its check-in ring, drawn to the radius.
function FenceArt({ radius, size = 120 }) {
  const ring = 18 + Math.min(1, Math.log10(Math.max(radius, 50) / 50) / Math.log10(40)) * 34;
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <defs>
        <radialGradient id="fenceFill" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#1479C2" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#2559A7" stopOpacity="0.08" />
        </radialGradient>
      </defs>
      {[0, 1, 2, 3].map((i) => <line key={`h${i}`} x1="0" x2="120" y1={15 + i * 30} y2={15 + i * 30} stroke="#E2E5EE" strokeWidth="1" />)}
      {[0, 1, 2, 3].map((i) => <line key={`v${i}`} y1="0" y2="120" x1={15 + i * 30} x2={15 + i * 30} stroke="#E2E5EE" strokeWidth="1" />)}
      <circle cx="60" cy="60" r={ring} fill="url(#fenceFill)" stroke="#2559A7" strokeWidth="1.5" strokeDasharray="4 3" />
      <path d="M60 42c-6.6 0-12 5.2-12 11.7C48 62.5 60 74 60 74s12-11.5 12-20.3C72 47.2 66.6 42 60 42z" fill="#393185" />
      <circle cx="60" cy="53.5" r="4.2" fill="#fff" />
    </svg>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink-950">{label}</span>
      {hint && <span className="block text-xs text-paper-500 mt-0.5">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}
const input = 'h-11 w-full rounded-xl border border-paper-200 bg-white px-3 text-sm text-ink-950 placeholder:text-paper-400 focus:outline-none focus:ring-2 focus:ring-ink-300';

/* ── Add / edit a branch ───────────────────────────────────────────────────────── */
function BranchForm({ initial, token, onSaved, onClose }) {
  const [f, setF] = useState(initial);
  const [paste, setPaste] = useState('');
  const [locating, setLocating] = useState(false);
  const [fixNote, setFixNote] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const hasLoc = f.lat !== '' && f.lng !== '' && Number.isFinite(Number(f.lat)) && Number.isFinite(Number(f.lng));

  const useHere = () => {
    setLocating(true); setFixNote(''); setErr('');
    getPosition({ maximumAge: 0 })
      .then((p) => { setF((x) => ({ ...x, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) })); setFixNote(`Set from this device, accurate to about ${p.accuracy} m.`); })
      .catch((e) => setErr(e.message))
      .finally(() => setLocating(false));
  };
  const onPaste = (v) => {
    setPaste(v);
    const c = parseCoords(v);
    if (c) { setF((x) => ({ ...x, lat: c.lat.toFixed(6), lng: c.lng.toFixed(6) })); setFixNote('Set from the link you pasted.'); }
  };

  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) { setErr('Give the branch a name.'); return; }
    if (!hasLoc) { setErr('Set where the branch is: use your current location or paste a Google Maps link.'); return; }
    setSaving(true); setErr('');
    const body = { name: f.name, code: f.code, city: f.city, address: f.address, radiusMeters: Number(f.radiusMeters), startTime: f.startTime, graceMinutes: Number(f.graceMinutes), isActive: f.isActive, location: { lat: Number(f.lat), lng: Number(f.lng) } };
    (f._id ? api.patch(`/branches/${f._id}`, body, token) : api.post('/branches', body, token))
      .then(() => onSaved(f._id ? 'Branch updated.' : 'Branch added.'))
      .catch((x) => setErr(x.message || 'Could not save the branch.'))
      .finally(() => setSaving(false));
  };

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field label="Branch name"><input className={input} value={f.name} onChange={set('name')} placeholder="e.g. Hyderabad – Madhapur" maxLength={80} /></Field>
        <Field label="Short code"><input className={`${input} uppercase`} value={f.code} onChange={set('code')} placeholder="HYD1" maxLength={12} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field label="City"><input className={input} value={f.city} onChange={set('city')} placeholder="Hyderabad" maxLength={60} /></Field>
        <Field label="Address"><input className={input} value={f.address} onChange={set('address')} placeholder="Building, street, area" maxLength={300} /></Field>
      </div>

      <section className="rounded-2xl bg-paper-50 ring-1 ring-paper-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-ink-950">Where the branch is</div>
            <div className="text-xs text-paper-500">Stand inside the branch and use your location, or paste a Google Maps link.</div>
          </div>
          {hasLoc && <a href={mapsLink(f.lat, f.lng)} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-ink-700 hover:text-ink-900">Check on map <ExternalLink className="h-3.5 w-3.5" /></a>}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button type="button" onClick={useHere} disabled={locating} className="h-11 shrink-0 inline-flex items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-60" style={{ background: LOGO_GRADIENT }}>
            <LocateFixed className={`h-4 w-4 ${locating ? 'animate-pulse' : ''}`} />{locating ? 'Finding you…' : 'Use my current location'}
          </button>
          <input className={input} value={paste} onChange={(e) => onPaste(e.target.value)} placeholder="Paste a Google Maps link, or 17.4486, 78.3908" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude"><input className={`${input} tabular-nums`} inputMode="decimal" value={f.lat} onChange={set('lat')} placeholder="17.448600" /></Field>
          <Field label="Longitude"><input className={`${input} tabular-nums`} inputMode="decimal" value={f.lng} onChange={set('lng')} placeholder="78.390800" /></Field>
        </div>
        {fixNote && <p className="text-xs text-go-700 flex items-center gap-1"><Check className="h-3.5 w-3.5" />{fixNote}</p>}
      </section>

      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_8.5rem] items-center">
        <Field label="Check-in fence" hint="Office staff can check in only within this distance of the branch.">
          <div className="flex items-center gap-3">
            <input type="range" min="50" max="1000" step="25" value={f.radiusMeters} onChange={set('radiusMeters')} className="flex-1 accent-[#2559A7]" aria-label="Fence size in metres" />
            <span className="w-16 text-right text-sm font-semibold tabular-nums text-ink-950">{distance(Number(f.radiusMeters))}</span>
          </div>
        </Field>
        <div className="hidden sm:flex justify-center"><FenceArt radius={Number(f.radiusMeters)} size={104} /></div>
      </div>

      <div className="grid gap-4 grid-cols-2">
        <Field label="Day starts at" hint="Logins after this count as late."><input type="time" className={input} value={f.startTime} onChange={set('startTime')} required /></Field>
        <Field label="Grace" hint="Still on time within this.">
          <select className={input} value={f.graceMinutes} onChange={set('graceMinutes')}>
            {GRACE.map((g) => <option key={g} value={g}>{g ? `${g} minutes` : 'None'}</option>)}
          </select>
        </Field>
      </div>

      {f._id && (
        <label className="flex items-center gap-3 rounded-xl ring-1 ring-paper-200 px-3 py-2.5">
          <input type="checkbox" checked={f.isActive} onChange={set('isActive')} className="h-4 w-4 accent-[#2559A7]" />
          <span className="text-sm text-ink-950">Branch is open <span className="text-paper-500">(closed branches stop accepting check-ins)</span></span>
        </label>
      )}

      {err && <p role="alert" className="rounded-xl bg-stop-50 text-stop-700 text-sm px-3 py-2 flex items-start gap-2"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />{err}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-semibold text-paper-700 hover:bg-paper-100">Cancel</button>
        <button type="submit" disabled={saving} className="h-11 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-60" style={{ background: LOGO_GRADIENT }}>{saving ? 'Saving…' : f._id ? 'Save changes' : 'Add branch'}</button>
      </div>
    </form>
  );
}

/* ── Choose who belongs to a branch ───────────────────────────────────────────── */
function AssignPeople({ branch, branches, token, onSaved, onClose }) {
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api.get('/branches/people', token).then((r) => { if (live) setPeople(r.data || []); }).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [token]);
  const nameOf = useMemo(() => new Map(branches.map((b) => [String(b._id), b.name])), [branches]);
  const here = (p) => String(p.homeBranch || '') === String(branch._id);
  const list = (people || [])
    .filter((p) => (show === 'none' ? !p.homeBranch : show === 'here' ? here(p) : true))
    .filter((p) => !q || `${p.name} ${p.role} ${p.department || ''}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pickedHere = (people || []).filter((p) => picked.has(p._id) && here(p)).length;
  const send = (branchId) => {
    setBusy(true); setErr('');
    api.patch('/branches/assign', { userIds: [...picked], branchId }, token)
      .then((r) => onSaved(branchId ? `${r.data.updated} moved to ${branch.name}.` : `${r.data.updated} removed from ${branch.name}.`))
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1"><Search className="h-4 w-4 text-paper-400 absolute left-3 top-1/2 -translate-y-1/2" /><input className={`${input} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" /></div>
        <div className="flex rounded-xl bg-paper-100 p-1 text-sm">
          {[['all', 'Everyone'], ['none', 'No branch'], ['here', 'In this branch']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setShow(k)} className={`flex-1 sm:flex-none whitespace-nowrap rounded-lg px-3 py-1.5 font-medium ${show === k ? 'bg-white text-ink-900 shadow-sm' : 'text-paper-600'}`}>{l}</button>
          ))}
        </div>
      </div>
      {!people && !err && <div className="h-48 rounded-2xl bg-paper-100 animate-pulse" />}
      {people && (
        <ul className="max-h-[46vh] overflow-y-auto divide-y divide-paper-100 rounded-2xl ring-1 ring-paper-200">
          {list.length === 0 && <li className="p-6 text-center text-sm text-paper-500">No one matches.</li>}
          {list.map((p) => (
            <li key={p._id}>
              <label className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-paper-50">
                <input type="checkbox" checked={picked.has(p._id)} onChange={() => toggle(p._id)} className="h-4 w-4 accent-[#2559A7]" />
                <UserAvatar name={p.name} photo={p.profileImage} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-950 truncate">{p.name}</span>
                  <span className="block text-xs text-paper-500 truncate">{ROLE_LABEL(p.role)}{p.department ? ` · ${p.department}` : ''}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${here(p) ? 'bg-ink-50 text-ink-700 ring-ink-200' : p.homeBranch ? 'bg-paper-100 text-paper-600 ring-paper-200' : 'bg-gold-50 text-gold-700 ring-gold-200'}`}>
                  {p.homeBranch ? nameOf.get(String(p.homeBranch)) || 'Other branch' : 'No branch'}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="rounded-xl bg-stop-50 text-stop-700 text-sm px-3 py-2">{err}</p>}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
        <span className="text-sm text-paper-500">{picked.size ? `${picked.size} selected` : 'Tick the people who work from this branch.'}</span>
        <div className="flex gap-2 justify-end">
          {pickedHere > 0 && <button type="button" disabled={busy} onClick={() => send(null)} className="h-11 rounded-xl px-4 text-sm font-semibold text-stop-700 hover:bg-stop-50 disabled:opacity-60">Remove from branch</button>}
          <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-semibold text-paper-700 hover:bg-paper-100">Close</button>
          <button type="button" disabled={busy || !picked.size} onClick={() => send(branch._id)} className="h-11 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-50" style={{ background: LOGO_GRADIENT }}>{busy ? 'Saving…' : `Move to ${branch.name}`}</button>
        </div>
      </div>
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────────────────── */
export default function BranchesPage() {
  const { user } = useAuth();
  const token = user?.token;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState(null);
  const [assign, setAssign] = useState(null);
  const [toast, setToast] = useState('');
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    let live = true;
    api.get('/branches?all=1', token)
      .then((r) => { if (live) { setData(r); setError(''); } })
      .catch((e) => { if (live) setError(e.message || 'Could not load branches.'); });
    return () => { live = false; };
  }, [token, reload]);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const all = data?.data || [];
  const branches = all.filter((b) => showClosed || b.isActive);
  const assigned = all.reduce((s, b) => s + b.people, 0);
  const done = (msg) => { setForm(null); setAssign(null); setToast(msg); setReload((n) => n + 1); };
  const edit = (b) => setForm({ ...EMPTY, ...b, lat: String(b.location.lat), lng: String(b.location.lng) });

  return (
    <div className="mx-auto max-w-[1180px] space-y-6 pb-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: LOGO_GRADIENT }}><Building2 className="h-6 w-6" /></span>
          <div>
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink-950">Branches</h1>
            <p className="text-sm text-paper-500">Each branch has a check-in fence. Office staff can only check in inside their own branch.</p>
          </div>
        </div>
        <button type="button" onClick={() => setForm({ ...EMPTY })} className="h-11 inline-flex items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-sm" style={{ background: LOGO_GRADIENT }}><Plus className="h-4 w-4" />Add branch</button>
      </header>

      {toast && <div role="status" className="rounded-2xl bg-go-50 text-go-700 ring-1 ring-go-200 px-4 py-3 text-sm font-medium flex items-center gap-2"><Check className="h-4 w-4" />{toast}</div>}
      {error && <div role="alert" className="rounded-2xl bg-stop-50 text-stop-700 px-4 py-3 text-sm">{error}</div>}

      {data && (
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-white ring-1 ring-paper-200 p-4"><div className="text-xs text-paper-500">Open branches</div><div className="font-display text-2xl font-bold tabular-nums text-ink-950">{all.filter((b) => b.isActive).length}</div></div>
          <div className="rounded-2xl bg-white ring-1 ring-paper-200 p-4"><div className="text-xs text-paper-500">People assigned</div><div className="font-display text-2xl font-bold tabular-nums text-ink-950">{assigned}</div></div>
          <div className={`rounded-2xl p-4 ring-1 ${data.unassigned ? 'bg-gold-50 ring-gold-200' : 'bg-white ring-paper-200'}`}>
            <div className={`text-xs ${data.unassigned ? 'text-gold-700' : 'text-paper-500'}`}>Without a branch</div>
            <div className={`font-display text-2xl font-bold tabular-nums ${data.unassigned ? 'text-gold-700' : 'text-ink-950'}`}>{data.unassigned}</div>
            {data.unassigned > 0 && <div className="text-[11px] text-gold-700 mt-0.5 hidden sm:block">Office staff without a branch can't check in.</div>}
          </div>
        </div>
      )}

      {!data && !error && <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-64 rounded-3xl bg-paper-100 animate-pulse" />)}</div>}

      {data && all.length === 0 && (
        <div className="rounded-3xl bg-white ring-1 ring-paper-200 p-8 sm:p-12 text-center">
          <div className="mx-auto w-fit"><FenceArt radius={200} size={140} /></div>
          <h2 className="font-display text-xl font-semibold text-ink-950 mt-2">Add your first branch</h2>
          <p className="text-sm text-paper-500 mt-1 max-w-md mx-auto">Set where the branch is and how far its fence reaches. Then assign people so they can check in when they log in.</p>
          <button type="button" onClick={() => setForm({ ...EMPTY })} className="mt-5 h-11 inline-flex items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white" style={{ background: LOGO_GRADIENT }}><Plus className="h-4 w-4" />Add branch</button>
        </div>
      )}

      {branches.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {branches.map((b) => (
            <article key={b._id} className={`rounded-3xl bg-white ring-1 ring-paper-200 overflow-hidden flex flex-col ${b.isActive ? '' : 'opacity-70'}`}>
              <div className="relative h-32 flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #EFF4FB, #DDE8F6)' }}>
                <FenceArt radius={b.radiusMeters} size={124} />
                <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-ink-800 ring-1 ring-ink-100 flex items-center gap-1"><Crosshair className="h-3.5 w-3.5" />{distance(b.radiusMeters)} fence</span>
                {!b.isActive && <span className="absolute right-3 top-3 rounded-full bg-paper-700 px-2.5 py-1 text-xs font-semibold text-white">Closed</span>}
                {b.isActive && b.code && <span className="absolute right-3 top-3 rounded-full bg-ink-800 px-2.5 py-1 text-xs font-semibold text-white">{b.code}</span>}
              </div>
              <div className="p-5 flex-1 flex flex-col">
                <h2 className="font-display text-lg font-semibold text-ink-950">{b.name}</h2>
                <p className="text-sm text-paper-500 mt-0.5 line-clamp-2">{[b.address, b.city].filter(Boolean).join(', ') || 'No address added'}</p>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-paper-50 p-3"><dt className="text-xs text-paper-500 flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Day starts</dt><dd className="font-semibold text-ink-950 mt-0.5">{clock(b.startTime)}</dd><dd className="text-[11px] text-paper-500">{b.graceMinutes ? `+${b.graceMinutes} min grace` : 'No grace'}</dd></div>
                  <div className="rounded-xl bg-paper-50 p-3"><dt className="text-xs text-paper-500 flex items-center gap-1"><Users className="h-3.5 w-3.5" />People</dt><dd className="font-semibold text-ink-950 mt-0.5">{b.people}</dd><dd className="text-[11px] text-paper-500">check in here</dd></div>
                </dl>
                <div className="mt-auto pt-4 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setAssign(b)} className="h-10 flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white" style={{ background: LOGO_GRADIENT }}><Users className="h-4 w-4" />People</button>
                  <button type="button" onClick={() => edit(b)} className="h-10 inline-flex items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50"><Pencil className="h-4 w-4" />Edit</button>
                  <a href={mapsLink(b.location.lat, b.location.lng)} target="_blank" rel="noreferrer" className="h-10 inline-flex items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50" aria-label={`Open ${b.name} in Google Maps`}><MapPin className="h-4 w-4" />Map</a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {all.some((b) => !b.isActive) && (
        <button type="button" onClick={() => setShowClosed((v) => !v)} className="text-sm font-semibold text-ink-700 hover:text-ink-900">{showClosed ? 'Hide closed branches' : `Show closed branches (${all.filter((b) => !b.isActive).length})`}</button>
      )}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?._id ? `Edit ${form.name}` : 'Add a branch'}>
        {form && <BranchForm initial={form} token={token} onSaved={done} onClose={() => setForm(null)} />}
      </Modal>
      <Modal open={!!assign} onClose={() => setAssign(null)} title={assign ? `People at ${assign.name}` : ''}>
        {assign && <AssignPeople branch={assign} branches={all} token={token} onSaved={done} onClose={() => setAssign(null)} />}
      </Modal>
    </div>
  );
}
