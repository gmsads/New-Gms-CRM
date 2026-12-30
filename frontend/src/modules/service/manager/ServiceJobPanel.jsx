import { useEffect, useRef, useState } from 'react';
import { dial } from '../../../modules/calls/openCall';
import { X, ArrowRightLeft, Camera, AlertTriangle, Check, Clock3, Phone, MapPin, Truck, Users, UserRound, Wrench, PenLine, CalendarClock, Loader2, Building2 } from 'lucide-react';
import { PeopleLines } from '../../../components/common/OrderPeople';
import { serviceApi } from '../../../services/api';
import { STAGES, stageInfo, dueText, clientName, DELAY_REASONS, PHOTO_TYPES, when, visitText, nextStep, money, canTransfer } from './svcFormat';

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const primary = `${btn} bg-ink-700 text-white hover:bg-ink-800`;
const quiet = `${btn} bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50`;
const field = 'h-11 w-full rounded-xl border border-paper-200 bg-white px-3 text-sm text-ink-950 placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100';

function StagePill({ stage }) {
  const s = stageInfo(stage);
  return <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${s.tone}`}><s.Icon className="h-3.5 w-3.5" aria-hidden="true" />{s.label}</span>;
}

function Progress({ stage }) {
  const at = STAGES.findIndex((s) => s.key === stage);
  return (
    <ol className="grid grid-cols-5 gap-1.5" aria-label="Where this job is">
      {STAGES.map((s, i) => (
        <li key={s.key} className="min-w-0">
          <span className={`block h-1.5 rounded-full ${i < at || stage === 'done' ? 'bg-go-500' : i === at ? 'bg-ink-600' : 'bg-paper-200'}`} />
          <span className={`mt-1 block truncate text-[11px] ${i === at ? 'font-semibold text-ink-900' : 'text-paper-500'}`} aria-current={i === at ? 'step' : undefined}>{s.short}</span>
        </li>
      ))}
    </ol>
  );
}

function Section({ title, children, aside }) {
  return (
    <section className="border-t border-paper-100 px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-ink-950">{title}</h3>{aside}</div>
      {children}
    </section>
  );
}

/** Book or change a visit: date, time, who goes, vehicle, site. */
function ScheduleForm({ job, res, me, isExec, busy, onSave, onCancel }) {
  // Tomorrow at 10:00 unless a visit is already booked.
  const [start] = useState(() => { if (job.schedule) return new Date(job.schedule); const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; });
  const [date, setDate] = useState(localDate(start));
  const [time, setTime] = useState(localTime(start));
  const [fitter, setFitter] = useState(job.fitter?._id || '');
  const [labour, setLabour] = useState((job.labour || []).map((l) => l._id));
  const [vehicle, setVehicle] = useState(job.vehicle?._id || '');
  const [vendor, setVendor] = useState(job.vendor?._id || '');
  const [site, setSite] = useState(job.site || '');
  const [note, setNote] = useState(job.scheduleNote || '');
  const toggle = (id) => setLabour((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const submit = (e) => {
    e.preventDefault();
    onSave({ scheduleDate: new Date(`${date}T${time || '10:00'}`).toISOString(), serviceExecutiveId: fitter || null, labourIds: labour, vehicleId: vehicle || null, vendorId: vendor || null, siteAddress: site, note });
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className="mb-1 block text-xs font-semibold text-paper-600">Date</span><input type="date" required value={date} min={job.stage === 'waiting' ? localDate(new Date()) : undefined} onChange={(e) => setDate(e.target.value)} className={field} /></label>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-paper-600">Time</span><input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={field} /></label>
      </div>
      {!isExec && <label className="block">
        <span className="mb-1 block text-xs font-semibold text-paper-600">Who goes</span>
        <select value={fitter} onChange={(e) => setFitter(e.target.value)} className={field}>
          <option value="">Nobody from the team</option>
          <option value={me._id}>Me ({me.name})</option>
          {fitter && fitter !== me._id && !res.fitters.some((p) => p._id === fitter) && <option value={fitter}>{job.fitter?.name}</option>}
          {res.fitters.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
        </select>
      </label>}
      {res.labour.length > 0 && (
        <fieldset>
          <legend className="mb-1 text-xs font-semibold text-paper-600">Labour</legend>
          <div className="flex flex-wrap gap-1.5">
            {res.labour.map((l) => {
              const on = labour.includes(l._id);
              return (
                <button key={l._id} type="button" aria-pressed={on} onClick={() => toggle(l._id)}
                  className={`h-9 rounded-full px-3 text-xs font-semibold ring-1 ${on ? 'bg-ink-700 text-white ring-ink-700' : 'bg-white text-ink-800 ring-paper-200 hover:bg-paper-50'}`}>
                  {on && <Check className="-ml-0.5 mr-1 inline h-3.5 w-3.5" aria-hidden="true" />}{l.name}{l.skill ? <span className={on ? 'text-white/70' : 'text-paper-400'}> · {l.skill}</span> : null}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-paper-600">Vehicle</span>
          <select value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={field}>
            <option value="">No vehicle</option>
            {res.vehicles.map((v) => <option key={v._id} value={v._id}>{v.vehicleNumber}{v.driverName ? ` (${v.driverName})` : ''}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-paper-600">Vendor (optional)</span>
          <select value={vendor} onChange={(e) => setVendor(e.target.value)} className={field}>
            <option value="">No vendor</option>
            {res.vendors.map((v) => <option key={v._id} value={v._id}>{v.name}{v.city ? `, ${v.city}` : ''}</option>)}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-paper-600">Site address</span>
        <textarea value={site} onChange={(e) => setSite(e.target.value)} rows={2} maxLength={300} placeholder="Where the work happens" className={`${field} h-auto py-2`} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-paper-600">Note for the crew (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="For example: bring the tall ladder" className={field} />
      </label>
      <p className="text-xs text-paper-500">{isExec ? 'The salesperson gets an alert.' : 'The person going and the salesperson get an alert.'}</p>
      <div className={`grid gap-2 ${onCancel ? 'grid-cols-2' : ''}`}>
        {onCancel && <button type="button" onClick={onCancel} className={quiet}>Cancel</button>}
        <button type="submit" disabled={!!busy} className={primary}><CalendarClock className="h-4 w-4" aria-hidden="true" />{busy === 'schedule' ? 'Saving…' : job.schedule ? 'Save visit' : 'Book visit'}</button>
      </div>
    </form>
  );
}

/** Side panel (bottom sheet on phones) with one service job. */
export default function ServiceJobPanel({ job: summary, token, res, me, role = 'manager', onClose, onChanged, onTransfer }) {
  const isExec = role === 'exec';
  const [job, setJob] = useState(summary);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [editVisit, setEditVisit] = useState(false);
  const [delayOpen, setDelayOpen] = useState(false);
  const [reason, setReason] = useState('Site Not Ready');
  const [delayNote, setDelayNote] = useState('');
  const [acceptedBy, setAcceptedBy] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const fileRef = useRef(null);
  const photoType = useRef('BEFORE');
  const closeRef = useRef(onClose);
  const panel = useRef(null);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    let live = true;
    serviceApi.job(summary.orderId, summary.itemIndex, token).then((r) => { if (live) setJob(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [summary.orderId, summary.itemIndex, token]);

  useEffect(() => {
    panel.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const run = async (name, call) => {
    setBusy(name); setMsg(null);
    try {
      const r = await call();
      setJob(r.data); onChanged(r.data);
      setMsg({ ok: true, text: r.message || 'Saved.' });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e.message || 'Could not save. Try again.' });
      return false;
    } finally { setBusy(''); }
  };
  const id = [job.orderId, job.itemIndex];
  const schedule = async (body) => { if (await run('schedule', () => serviceApi.schedule(...id, body, token))) setEditVisit(false); };
  const start = () => run('start', () => serviceApi.start(...id, token));
  const signoff = () => run('signoff', () => serviceApi.signoff(...id, token));
  const complete = () => {
    if (acceptedBy.trim().length < 2) { setMsg({ ok: false, text: 'Write the name of the person who accepted the work.' }); return; }
    run('complete', () => serviceApi.complete(...id, { confirmedBy: acceptedBy.trim(), note: closeNote.trim() }, token));
  };
  const markDelay = async () => {
    if (reason === 'Other' && delayNote.trim().length < 3) { setMsg({ ok: false, text: 'Say what is holding it up.' }); return; }
    if (await run('delay', () => serviceApi.delay(...id, { reason, note: delayNote.trim() }, token))) { setDelayOpen(false); setDelayNote(''); }
  };
  const clearDelay = () => run('clear', () => serviceApi.clearDelay(...id, token));
  const pickPhoto = (type) => { photoType.current = type; fileRef.current?.click(); };
  const addPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) { setMsg({ ok: false, text: 'Pick a photo (JPG or PNG).' }); return; }
    run(`photo-${photoType.current}`, () => serviceApi.addPhoto(...id, photoType.current, file, token));
  };

  const due = dueText(job);
  const step = nextStep(job, role);
  const done = job.stage === 'done';
  const canPhoto = !done && job.stage !== 'waiting';
  const showForm = job.stage === 'waiting' || editVisit;
  const mapUrl = job.site ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.site)}` : null;
  const paidPct = job.payment?.total ? Math.round(((job.payment.paid + (job.payment.settled || 0)) / job.payment.total) * 100) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-ink-950/40 sm:items-stretch" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="svc-title"
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl outline-none sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none">
        <div className="px-5 pb-4 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs text-paper-500">{job.orderNumber}</p>
              <h2 id="svc-title" className="mt-0.5 text-lg font-bold leading-snug text-ink-950">{job.description}</h2>
              <p className="mt-0.5 truncate text-sm text-paper-600">{clientName(job)}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-paper-500 hover:bg-paper-100"><X className="h-5 w-5" /></button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StagePill stage={job.stage} />
            <span className={`text-sm ${due.tone}`}>{due.text}{due.date && due.text !== due.date ? <span className="font-normal text-paper-400"> ({due.date})</span> : null}</span>
          </div>
          <div className="mt-4"><Progress stage={job.stage} /></div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {job.delayed && (
            <div className="px-5 pb-4">
              <div className="flex gap-2 rounded-xl bg-gold-50 px-3 py-2.5 text-sm text-gold-900">
                <Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1"><b className="font-semibold">Delayed: {job.delayed.reason}.</b> {job.delayed.note}<span className="block text-xs text-gold-700">Since {when(job.delayed.at)}</span></span>
                <button type="button" onClick={clearDelay} disabled={!!busy} className="h-9 shrink-0 self-center rounded-lg bg-white px-3 text-xs font-semibold text-gold-900 ring-1 ring-gold-200 hover:bg-gold-100 disabled:opacity-50">{busy === 'clear' ? 'Clearing…' : 'Back on track'}</button>
              </div>
            </div>
          )}

          {!isExec && canTransfer(job) && (
            <div className="flex items-center justify-between gap-3 border-t border-paper-100 px-5 py-3">
              <p className="flex min-w-0 items-center gap-2 text-sm text-ink-900"><UserRound className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" /><span className="truncate">{job.fitter ? `With ${job.fitter.name}` : 'Nobody has this job yet'}</span></p>
              <button type="button" onClick={() => onTransfer(job)} disabled={!!busy} className={`${quiet} shrink-0`}><ArrowRightLeft className="h-4 w-4" aria-hidden="true" />Transfer</button>
            </div>
          )}
          {job.withProduction && !done && <p className="mx-5 mb-3 rounded-xl bg-paper-50 px-3 py-2 text-sm text-paper-700">Printed and checked. Collect it from production.</p>}
          {isExec && job.stage === 'signoff' && <p className="mx-5 mb-4 rounded-xl bg-paper-50 px-3 py-2.5 text-sm text-ink-900">Sent for sign-off. The manager closes the job once the client accepts it.</p>}

          {/* Next step */}
          {(step || done) && (
            <section className="border-t border-paper-100 bg-paper-50/60 px-5 py-4">
              <h3 className="mb-3 text-sm font-semibold text-ink-950">{done ? 'Finished' : showForm ? (job.schedule ? 'Change the visit' : 'Book the visit') : 'Next step'}</h3>
              {showForm && res && <ScheduleForm job={job} res={res} me={me} isExec={isExec} busy={busy} onSave={schedule} onCancel={job.stage !== 'waiting' ? () => setEditVisit(false) : null} />}
              {showForm && !res && <p className="flex items-center gap-2 text-sm text-paper-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading your team…</p>}
              {!showForm && job.stage === 'scheduled' && (
                <div className="space-y-2">
                  <p className="text-sm text-paper-600">When the crew reaches the site, start the work and take a before photo.</p>
                  <button type="button" onClick={start} disabled={!!busy} className={`${primary} w-full`}><Wrench className="h-4 w-4" aria-hidden="true" />{busy === 'start' ? 'Starting…' : 'Start work'}</button>
                </div>
              )}
              {job.stage === 'onsite' && !showForm && (
                <div className="space-y-2">
                  <p className="text-sm text-paper-600">{job.ready.before && job.ready.after ? 'Photos are in. Ask the client to check the work and accept it.' : `Add ${[!job.ready.before && 'a before photo', !job.ready.after && 'an after photo'].filter(Boolean).join(' and ')}. Then ask the client to sign off.`}</p>
                  <button type="button" onClick={signoff} disabled={!!busy || !(job.ready.before && job.ready.after)} className={`${primary} w-full`}><PenLine className="h-4 w-4" aria-hidden="true" />{busy === 'signoff' ? 'Sending…' : 'Ask for sign-off'}</button>
                </div>
              )}
              {job.stage === 'signoff' && (
                <div className="space-y-2">
                  <p className="text-sm text-paper-600">The work is done. Who at the client checked and accepted it?</p>
                  <label className="block"><span className="sr-only">Accepted by</span><input value={acceptedBy} onChange={(e) => { setAcceptedBy(e.target.value); setMsg(null); }} maxLength={80} placeholder="Name, for example: Mr. Rao (shop owner)" className={field} /></label>
                  <label className="block"><span className="sr-only">Note</span><input value={closeNote} onChange={(e) => setCloseNote(e.target.value)} maxLength={300} placeholder="Note (optional)" className={field} /></label>
                  <button type="button" onClick={complete} disabled={!!busy} className={`${btn} w-full bg-go-600 text-white hover:bg-go-700`}><Check className="h-4 w-4" aria-hidden="true" />{busy === 'complete' ? 'Closing…' : 'Close job'}</button>
                  <p className="text-xs text-paper-500">The salesperson is told. When every job on the order is done, the order is marked delivered.</p>
                </div>
              )}
              {done && job.confirmation && <p className="flex items-start gap-2 text-sm text-ink-900"><Check className="mt-0.5 h-4 w-4 shrink-0 text-go-600" aria-hidden="true" />Accepted by <b className="font-semibold">{job.confirmation.name}</b> on {when(job.confirmation.at)}.{job.confirmation.note ? ` ${job.confirmation.note}` : ''}</p>}
            </section>
          )}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={addPhoto} />

          {msg && (
            <p role={msg.ok ? 'status' : 'alert'} className={`mx-5 mb-4 mt-1 flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${msg.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
              {msg.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}{msg.text}
            </p>
          )}

          {/* Visit */}
          {job.stage !== 'waiting' && (
            <Section title="Visit" aside={!done && !editVisit && <button type="button" onClick={() => setEditVisit(true)} className="h-9 rounded-lg px-2.5 text-xs font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50">Change</button>}>
              <ul className="space-y-2 text-sm text-ink-900">
                <li className="flex items-start gap-2"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" /><span>{job.schedule ? visitText(job.schedule) : 'No time set'}{job.scheduleNote ? <span className="block text-paper-600">{job.scheduleNote}</span> : null}</span></li>
                {job.fitter && <li className="flex items-start gap-2"><UserRound className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />{job.fitter.name}</li>}
                {job.labour?.length > 0 && <li className="flex items-start gap-2"><Users className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />{job.labour.map((l) => l.name).join(', ')}</li>}
                {job.vehicle && <li className="flex items-start gap-2"><Truck className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />{job.vehicle.number}{job.vehicle.driver ? `, ${job.vehicle.driver}` : ''}</li>}
                {job.vendor && <li className="flex items-start gap-2"><Building2 className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />{job.vendor.name}</li>}
              </ul>
            </Section>
          )}

          {/* Site and client */}
          <Section title="Site and client">
            <div className="space-y-2 text-sm">
              {job.site ? (
                <a href={mapUrl} target="_blank" rel="noreferrer" className="flex items-start gap-2 text-ink-900 hover:underline"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" /><span>{job.site}<span className="block text-xs font-semibold text-ink-700">Open in maps</span></span></a>
              ) : <p className="flex items-start gap-2 text-paper-500"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />No site address. Add it when you book the visit.</p>}
              {job.client?.phone && <a href={`tel:${job.client.phone}`} onClick={dial} className="flex min-h-[2.75rem] items-center gap-2 rounded-xl px-3 font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50"><Phone className="h-4 w-4" aria-hidden="true" />Call {job.client.name || 'client'}: {job.client.phone}</a>}
            </div>
          </Section>

          {/* Photos */}
          <Section title="Site photos">
            <div className="grid grid-cols-2 gap-2">
              {PHOTO_TYPES.map((t) => {
                const list = job.photos.filter((p) => p.type === t.key);
                const last = list[list.length - 1];
                const loading = busy === `photo-${t.key}`;
                return (
                  <div key={t.key} className="rounded-xl ring-1 ring-paper-200">
                    {last ? (
                      <a href={last.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-t-xl"><img src={last.url} alt={`${t.label} photo`} loading="lazy" className="aspect-[4/3] w-full bg-paper-100 object-cover" /></a>
                    ) : (
                      <div className="flex aspect-[4/3] items-center justify-center rounded-t-xl bg-paper-50 text-paper-300"><Camera className="h-6 w-6" aria-hidden="true" /></div>
                    )}
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                      <span className="text-xs font-semibold text-ink-900">{t.label}{t.need && !last ? <span className="font-normal text-stop-700"> needed</span> : list.length > 1 ? <span className="font-normal text-paper-500"> ({list.length})</span> : null}</span>
                      {canPhoto && <button type="button" onClick={() => pickPhoto(t.key)} disabled={!!busy} aria-label={`Add ${t.label.toLowerCase()} photo`} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-50">{loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}</button>}
                    </div>
                  </div>
                );
              })}
            </div>
            {job.stage === 'waiting' && <p className="mt-2 text-xs text-paper-500">Photos can be added once the visit is booked.</p>}
          </Section>

          <Section title="Details">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div><dt className="text-xs text-paper-500">Quantity</dt><dd className="text-ink-900">{job.quantity || 1} {job.unit}</dd></div>
              {job.size && <div><dt className="text-xs text-paper-500">Size</dt><dd className="text-ink-900">{job.size}</dd></div>}
              {job.salesExec && <div className="col-span-2"><dt className="text-xs text-paper-500">Sales</dt><dd><PeopleLines order={job} className="text-sm text-ink-900" /></dd></div>}
              {paidPct !== null && <div><dt className="text-xs text-paper-500">Order payment</dt><dd className={paidPct < 100 ? 'font-semibold text-gold-800' : 'text-ink-900'}>{money(job.payment.paid)} of {money(job.payment.total)} paid{job.payment.settled > 0 ? `, ${money(job.payment.settled)} settled` : ''}</dd></div>}
              {job.handedAt && <div><dt className="text-xs text-paper-500">From production</dt><dd className="text-ink-900">{when(job.handedAt)}</dd></div>}
              {job.finishedAt && <div><dt className="text-xs text-paper-500">Finished</dt><dd className="text-ink-900">{when(job.finishedAt)}</dd></div>}
            </dl>
            {job.printPhotos?.length > 0 && (
              <div className="mt-3">
                <p className="mb-1 text-xs text-paper-500">Printed job (from production)</p>
                <div className="flex gap-2">{job.printPhotos.map((u, i) => <a key={u + i} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Printed job ${i + 1}`} loading="lazy" className="h-14 w-14 rounded-lg bg-paper-100 object-cover ring-1 ring-paper-200" /></a>)}</div>
              </div>
            )}
          </Section>

          {!done && !job.delayed && (
            <Section title="Running late?">
              {!delayOpen ? (
                <button type="button" onClick={() => setDelayOpen(true)} className={`${quiet} w-full`}><Clock3 className="h-4 w-4" aria-hidden="true" />Mark as delayed</button>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Reason">
                    {DELAY_REASONS.map((r) => (
                      <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
                        className={`h-9 rounded-full px-3 text-xs font-semibold ring-1 ${reason === r ? 'bg-ink-700 text-white ring-ink-700' : 'bg-white text-ink-800 ring-paper-200 hover:bg-paper-50'}`}>{r}</button>
                    ))}
                  </div>
                  <textarea value={delayNote} onChange={(e) => { setDelayNote(e.target.value); setMsg(null); }} rows={2} maxLength={300} placeholder={reason === 'Other' ? 'What is holding it up?' : 'When can it happen? (optional)'} className={`${field} h-auto py-2`} />
                  <p className="text-xs text-paper-500">The salesperson gets an alert so they can tell the client.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setDelayOpen(false)} className={quiet}>Cancel</button>
                    <button type="button" onClick={markDelay} disabled={!!busy} className={primary}>{busy === 'delay' ? 'Saving…' : 'Mark delayed'}</button>
                  </div>
                </div>
              )}
            </Section>
          )}

          {job.history?.length > 0 && (
            <Section title="History">
              <ol className="space-y-3 pb-2">
                {job.history.map((h, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-paper-300" aria-hidden="true" />
                    <div className="min-w-0 text-sm">
                      <p className="text-ink-900">{historyText(h)}</p>
                      {h.note && <p className="break-words text-paper-600">{h.note}</p>}
                      <p className="text-[11px] text-paper-400">{h.by || 'Someone'}, {when(h.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

function historyText(h) {
  const map = { Transferred: 'Transferred', Scheduled: 'Visit booked', Rescheduled: 'Visit changed', 'Proof Upload': 'Photo added', 'Marked Delayed': 'Marked as delayed', 'Delay Resolved': 'Back on track', Completed: 'Job closed' };
  if (map[h.action]) return map[h.action];
  if (h.to === 'Installation In Progress') return 'Work started';
  if (h.to === 'Client Confirmation Pending') return 'Sent for client sign-off';
  return h.to ? `Moved to ${h.to}` : h.action;
}
