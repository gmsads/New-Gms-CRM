import { useEffect, useRef, useState } from 'react';
import { dial } from '../../../modules/calls/openCall';
import { X, ArrowRightLeft, Camera, Download, AlertTriangle, Check, RotateCcw, Truck, Printer, Clock3, UserRound, Phone, FileText, Loader2, ShieldCheck } from 'lucide-react';
import { PeopleLines } from '../../../components/common/OrderPeople';
import { productionApi } from '../../../services/api';
import { STAGES, stageInfo, dueText, clientName, DELAY_REASONS, when, nextStep } from './prodFormat';
import { fileSize } from '../../design/reports/designFormat';

const FLOW = STAGES.filter((s) => s.key !== 'handed');

function StagePill({ stage }) {
  const s = stageInfo(stage);
  return <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${s.tone}`}><s.Icon className="h-3.5 w-3.5" aria-hidden="true" />{s.label}</span>;
}

function Progress({ stage }) {
  const at = stage === 'handed' ? FLOW.length : FLOW.findIndex((s) => s.key === stage);
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="Where this job is">
      {FLOW.map((s, i) => (
        <li key={s.key} className="min-w-0">
          <span className={`block h-1.5 rounded-full ${i < at ? 'bg-go-500' : i === at ? 'bg-ink-600' : 'bg-paper-200'}`} />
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

const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const primary = `${btn} bg-ink-700 text-white hover:bg-ink-800`;
const quiet = `${btn} bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50`;

/** Side panel (bottom sheet on phones) with one print job: next step, printer, photos, files, delay and history. */
export default function JobPanel({ job: summary, token, team, focus, onClose, onChanged, onTransfer, role = 'manager' }) {
  const isExec = role === 'exec';
  const [job, setJob] = useState(summary);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null); // { ok, text }
  const [exec, setExec] = useState(summary.exec?._id || '');
  const [machine, setMachine] = useState(summary.machine || '');
  const [qcMode, setQcMode] = useState(focus === 'redo' ? 'redo' : '');
  const [qcNote, setQcNote] = useState('');
  const [delayOpen, setDelayOpen] = useState(focus === 'delay');
  const [reason, setReason] = useState('Material Shortage');
  const [delayNote, setDelayNote] = useState('');
  const fileRef = useRef(null);
  const closeRef = useRef(onClose);
  const panel = useRef(null);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  // Load the full job with its history.
  useEffect(() => {
    let live = true;
    productionApi.job(summary.orderId, summary.itemIndex, token).then((r) => { if (live) setJob(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [summary.orderId, summary.itemIndex, token]);

  useEffect(() => {
    panel.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  useEffect(() => {
    if (focus === 'photo') fileRef.current?.click();
  }, [focus]);

  const run = async (name, call) => {
    setBusy(name); setMsg(null);
    try {
      const r = await call();
      setJob(r.data);
      setExec(r.data.exec?._id || '');
      setMsg({ ok: true, text: r.message || 'Saved.' });
      onChanged(r.data);
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e.message || 'Could not save. Try again.' });
      return false;
    } finally { setBusy(''); }
  };

  const id = [job.orderId, job.itemIndex];
  const assign = () => run('assign', () => productionApi.assign(...id, { productionExecutiveId: exec || null, assignedMachine: machine }, token));
  const start = () => run('start', () => productionApi.start(...id, token));
  const sendQc = () => run('send-qc', () => productionApi.sendToQc(...id, token));
  const handover = () => run('handover', () => productionApi.handover(...id, token));
  const pass = () => run('pass', () => productionApi.qc(...id, { pass: true }, token)).then((ok) => ok && setQcMode(''));
  const redo = async () => {
    if (qcNote.trim().length < 3) { setMsg({ ok: false, text: 'Say what is wrong so it can be fixed.' }); return; }
    if (await run('redo', () => productionApi.qc(...id, { pass: false, remarks: qcNote.trim() }, token))) { setQcMode(''); setQcNote(''); }
  };
  const markDelay = async () => {
    if (reason === 'Other' && delayNote.trim().length < 3) { setMsg({ ok: false, text: 'Say what is holding it up.' }); return; }
    if (await run('delay', () => productionApi.delay(...id, { reason, note: delayNote.trim() }, token))) { setDelayOpen(false); setDelayNote(''); }
  };
  const clearDelay = () => run('clear', () => productionApi.clearDelay(...id, token));
  const addPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) { setMsg({ ok: false, text: 'Pick a photo (JPG or PNG).' }); return; }
    run('photo', () => productionApi.addPhoto(...id, file, token));
  };

  const due = dueText(job);
  const step = nextStep(job, role);
  const waitNote = isExec && (job.stage === 'qc' ? 'Sent for the manager\'s check. You will get an alert if it needs a redo.' : job.stage === 'ready' ? 'Passed the check. The manager will hand it to the service team.' : job.stage === 'handed' ? 'Handed to the service team.' : '');
  const finished = job.stage === 'ready' || job.stage === 'handed';
  const savedExec = job.exec?._id || '';
  const assignChanged = exec !== savedExec || machine !== (job.machine || '');

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-ink-950/40 sm:items-stretch" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="job-title"
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl outline-none sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none">
        {/* Header */}
        <div className="px-5 pb-4 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs text-paper-500">{job.orderNumber}</p>
              <h2 id="job-title" className="mt-0.5 text-lg font-bold leading-snug text-ink-950">{job.description}</h2>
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
          {/* Warnings */}
          {(job.delayed || job.rework) && (
            <div className="space-y-2 px-5 pb-4">
              {job.rework && (
                <div className="flex gap-2 rounded-xl bg-stop-50 px-3 py-2.5 text-sm text-stop-800">
                  <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span><b className="font-semibold">Redo needed{job.reworkCount > 1 ? ` (${job.reworkCount} times)` : ''}.</b> {job.reworkReason}</span>
                </div>
              )}
              {job.delayed && (
                <div className="flex gap-2 rounded-xl bg-gold-50 px-3 py-2.5 text-sm text-gold-900">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><b className="font-semibold">Delayed: {job.delayed.reason}.</b> {job.delayed.note}<span className="block text-xs text-gold-700">Since {when(job.delayed.at)}</span></span>
                  <button type="button" onClick={clearDelay} disabled={!!busy} className="h-9 shrink-0 self-center rounded-lg bg-white px-3 text-xs font-semibold text-gold-900 ring-1 ring-gold-200 hover:bg-gold-100 disabled:opacity-50">{busy === 'clear' ? 'Clearing…' : 'Back on track'}</button>
                </div>
              )}
            </div>
          )}

          {/* Next step */}
          {step && (
            <section className="border-t border-paper-100 bg-paper-50/60 px-5 py-4">
              <h3 className="mb-3 text-sm font-semibold text-ink-950">Next step</h3>
              {job.stage === 'queue' && !job.exec && !isExec && (
                <div className="space-y-2">
                  <p className="text-sm text-paper-600">Give it to someone on your team, or print it yourself.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={start} disabled={!!busy} className={quiet}><Printer className="h-4 w-4" aria-hidden="true" />{busy === 'start' ? 'Starting…' : 'Do it myself'}</button>
                    <button type="button" onClick={() => onTransfer(job)} disabled={!!busy} className={primary}><ArrowRightLeft className="h-4 w-4" aria-hidden="true" />Transfer</button>
                  </div>
                </div>
              )}
              {job.stage === 'queue' && (job.exec || isExec) && (
                <div className="space-y-2">
                  {isExec && !job.exec && <p className="text-sm text-paper-600">Nobody has this job yet. Take it and it becomes yours.</p>}
                  <button type="button" onClick={start} disabled={!!busy} className={`${primary} w-full`}><Printer className="h-4 w-4" aria-hidden="true" />{busy === 'start' ? 'Starting…' : job.exec ? 'Start printing' : 'Take this job and start'}</button>
                </div>
              )}
              {job.stage === 'printing' && (
                <div className="space-y-2">
                  <p className="text-sm text-paper-600">{!job.photos.length ? 'When it is printed, add a photo of the finished job. Then send it for your check.' : !job.photoAfterRework ? 'Add a photo of the redone job, then send it for your check.' : 'Photo added. Send it for your quality check when ready.'}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className={step.key === 'photo' ? primary : quiet}><Camera className="h-4 w-4" aria-hidden="true" />{busy === 'photo' ? 'Adding…' : 'Add photo'}</button>
                    <button type="button" onClick={sendQc} disabled={!!busy || step.key !== 'send-qc'} className={step.key === 'send-qc' ? primary : quiet}><ShieldCheck className="h-4 w-4" aria-hidden="true" />{busy === 'send-qc' ? 'Sending…' : 'Send to check'}</button>
                  </div>
                </div>
              )}
              {job.stage === 'qc' && (
                <div className="space-y-3">
                  <p className="text-sm text-paper-600">Look at the photos below and the printed job. Does it match the design?</p>
                  {qcMode !== 'redo' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={pass} disabled={!!busy} className={`${btn} bg-go-600 text-white hover:bg-go-700`}><Check className="h-4 w-4" aria-hidden="true" />{busy === 'pass' ? 'Saving…' : 'Pass'}</button>
                      <button type="button" onClick={() => setQcMode('redo')} disabled={!!busy} className={`${btn} bg-white text-stop-700 ring-1 ring-stop-200 hover:bg-stop-50`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Needs redo</button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-paper-600">What is wrong?</span>
                        <textarea autoFocus value={qcNote} onChange={(e) => { setQcNote(e.target.value); setMsg(null); }} rows={3} maxLength={300} placeholder="For example: colours faded on the left side"
                          className="w-full rounded-xl border border-paper-200 px-3 py-2 text-sm placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100" />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setQcMode('')} className={quiet}>Cancel</button>
                        <button type="button" onClick={redo} disabled={!!busy} className={`${btn} bg-stop-600 text-white hover:bg-stop-700`}>{busy === 'redo' ? 'Sending…' : 'Send back to redo'}</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {job.stage === 'ready' && (
                <div className="space-y-2">
                  <p className="text-sm text-paper-600">Passed the check. Hand it to the service team for fitting or delivery. They and the salesperson will be told.</p>
                  <button type="button" onClick={handover} disabled={!!busy} className={`${primary} w-full`}><Truck className="h-4 w-4" aria-hidden="true" />{busy === 'handover' ? 'Handing over…' : 'Hand over to service'}</button>
                </div>
              )}
            </section>
          )}
          {waitNote && <p className="mx-5 mb-4 flex items-start gap-2 rounded-xl bg-paper-50 px-3 py-2.5 text-sm text-ink-900"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-paper-500" aria-hidden="true" />{waitNote}</p>}
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={addPhoto} />

          {msg && (
            <p role={msg.ok ? 'status' : 'alert'} className={`mx-5 mb-4 mt-1 flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${msg.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
              {msg.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}{msg.text}
            </p>
          )}

          {/* Printer */}
          {!finished && !isExec && (
            <Section title="Printer" aside={job.exec && <button type="button" onClick={() => onTransfer(job)} disabled={!!busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-50"><ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />Transfer</button>}>
              <div className="space-y-2">
                <label className="block">
                  <span className="sr-only">Printer</span>
                  <select value={exec} onChange={(e) => setExec(e.target.value)} className="h-11 w-full rounded-xl border border-paper-200 bg-white px-3 text-sm text-ink-950 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100">
                    <option value="">Not assigned</option>
                    {savedExec && !(team || []).some((p) => p._id === savedExec) && <option value={savedExec}>{job.exec.name}</option>}
                    {(team || []).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-paper-500">Machine (optional)</span>
                  <input value={machine} onChange={(e) => setMachine(e.target.value)} maxLength={60} placeholder="For example: Flex printer 1"
                    className="h-11 w-full rounded-xl border border-paper-200 px-3 text-sm placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100" />
                </label>
                {assignChanged && <button type="button" onClick={assign} disabled={!!busy} className={`${primary} w-full`}>{busy === 'assign' ? 'Saving…' : exec ? 'Save printer' : 'Remove printer'}</button>}
                {!(team || []).length && <p className="text-xs text-paper-500">No printers in your team yet. Ask HR to add staff with the Production Executive role.</p>}
              </div>
            </Section>
          )}
          {(finished || isExec) && job.exec && (
            <Section title={finished ? 'Printed by' : 'Printer'}><p className="text-sm text-ink-900">{job.exec.name}{job.machine ? `, ${job.machine}` : ''}</p></Section>
          )}

          {/* Photos */}
          <Section title="Photos of the print" aside={job.stage !== 'handed' && <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-50"><Camera className="h-3.5 w-3.5" aria-hidden="true" />Add</button>}>
            {busy === 'photo' && <p className="mb-2 flex items-center gap-2 text-xs text-paper-500"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />Uploading photo…</p>}
            {job.photos.length ? (
              <ul className="grid grid-cols-3 gap-2">
                {job.photos.map((p, i) => (
                  <li key={p.url + i}>
                    <a href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg ring-1 ring-paper-200 hover:ring-ink-300">
                      <img src={p.url} alt={`Print photo ${i + 1}`} loading="lazy" className="aspect-square w-full bg-paper-100 object-cover" />
                    </a>
                    <span className="mt-0.5 block truncate text-[11px] text-paper-500">{when(p.at)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-paper-500">No photos yet.</p>}
          </Section>

          {/* Files and details */}
          <Section title="Print files">
            {job.printFiles.length ? (
              <ul className="space-y-1.5">
                {job.printFiles.map((f, i) => (
                  <li key={f.url + i}>
                    <a href={f.url} target="_blank" rel="noreferrer" download className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 ring-1 ring-paper-200 hover:bg-paper-50">
                      <FileText className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink-900">{f.name || 'Design file'}</span><span className="block text-[11px] text-paper-500">{f.type === 'FINAL' ? 'Final design' : 'From client'}{f.size ? `, ${fileSize(f.size)}` : ''}</span></span>
                      <Download className="h-4 w-4 shrink-0 text-ink-600" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-paper-500">No final design file attached. Ask the designer to upload it.</p>}
          </Section>

          <Section title="Details">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div><dt className="text-xs text-paper-500">Quantity</dt><dd className="text-ink-900">{job.quantity || 1} {job.unit}</dd></div>
              {job.size && <div><dt className="text-xs text-paper-500">Size</dt><dd className="text-ink-900">{job.size}</dd></div>}
              {job.salesExec && <div className="col-span-2"><dt className="text-xs text-paper-500">Sales</dt><dd><PeopleLines order={job} className="text-sm text-ink-900" /></dd></div>}
              {job.client?.phone && <div><dt className="text-xs text-paper-500">Client phone</dt><dd><a href={`tel:${job.client.phone}`} onClick={dial} className="inline-flex items-center gap-1.5 text-ink-700 underline-offset-2 hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{job.client.phone}</a></dd></div>}
              {job.startedAt && <div><dt className="text-xs text-paper-500">Started</dt><dd className="text-ink-900">{when(job.startedAt)}</dd></div>}
              {job.finishedAt && <div><dt className="text-xs text-paper-500">Finished</dt><dd className="text-ink-900">{when(job.finishedAt)}</dd></div>}
            </dl>
            {job.brief && <p className="mt-3 whitespace-pre-line rounded-xl bg-paper-50 px-3 py-2 text-sm text-ink-900">{job.brief}</p>}
          </Section>

          {/* Delay */}
          {!finished && !job.delayed && (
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
                  <textarea value={delayNote} onChange={(e) => { setDelayNote(e.target.value); setMsg(null); }} rows={2} maxLength={300} placeholder={reason === 'Other' ? 'What is holding it up?' : 'When will it be ready? (optional)'}
                    className="w-full rounded-xl border border-paper-200 px-3 py-2 text-sm placeholder:text-paper-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100" />
                  <p className="text-xs text-paper-500">The salesperson gets an alert so they can tell the client.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setDelayOpen(false)} className={quiet}>Cancel</button>
                    <button type="button" onClick={markDelay} disabled={!!busy} className={primary}>{busy === 'delay' ? 'Saving…' : 'Mark delayed'}</button>
                  </div>
                </div>
              )}
            </Section>
          )}

          {/* History */}
          {job.history?.length > 0 && (
            <Section title="History">
              <ol className="space-y-3 pb-2">
                {job.history.map((h, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-paper-300" aria-hidden="true" />
                    <div className="min-w-0 text-sm">
                      <p className="text-ink-900">{historyText(h)}</p>
                      {h.note && h.action !== 'Assignment' && <p className="break-words text-paper-600">{h.note}</p>}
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
  if (h.action === 'Assignment') return h.note || 'Printer changed';
  if (h.action === 'QC Passed') return 'Passed quality check';
  if (h.action === 'QC Failed') return 'Sent back to redo';
  if (h.action === 'Marked Delayed') return 'Marked as delayed';
  if (h.action === 'Delay Resolved') return 'Back on track';
  if (h.action === 'Photo added') return 'Photo added';
  if (h.action === 'Handed to service') return 'Handed to the service team';
  if (h.to === 'Printing') return 'Printing started';
  if (h.to === 'QC Check') return 'Sent for quality check';
  return h.to ? `Moved to ${h.to}` : h.action;
}
