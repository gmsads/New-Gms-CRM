// One design job: client, brief, files, history, status, and (for managers) who is designing it.
import { useEffect, useState } from 'react';
import { dial } from '../../../modules/calls/openCall';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Phone, MessageCircle, Mail, CalendarClock, Flag, UserRound, FileText, Image as ImageIcon,
  Download, UploadCloud, History, ArrowRightLeft, Loader2, CheckCircle2, AlertTriangle, Timer, Link2,
  MessageSquareText, MessageSquarePlus,
} from 'lucide-react';
import JobRemarks, { RemarkPreview } from '../JobRemarks';
import { PeopleLines } from '../../../components/common/OrderPeople';
import { useAuth } from '../../../context/AuthContext';
import { designJobApi, designReportApi } from '../../../services/api';
import { shortDate, dateTime, fileSize, isImage, waNumber, PRIORITY_DOT, mins, SIZE_LOOK } from '../reports/designFormat';
import { StatusChip, LoadError, Skeleton } from '../reports/ReportKit';
import useReport from '../reports/useReport';
import { fetchUploadRules, checkFile, uploadDesignFile, DEFAULT_RULES } from '../designUpload';

const STATUS_OPTIONS = {
  DESIGN_CREATED: [
    ['Assigned', 'Not started'], ['In Progress', 'Designing'], ['Demo Shared', 'Sent to client'],
    ['Revision Requested', 'Client asked for changes'], ['Completed', 'Done'],
  ],
  CLIENT_UPLOADED: [
    ['Assigned', 'Not checked yet'], ['Client-Design Approved', "Client's file is fine"], ['Client-Design Rejected', "Client's file needs fixing"],
  ],
};

const FILE_GROUPS = [
  { key: 'proof', label: 'Proofs sent to the client', types: ['APPROVAL_PROOF', 'DEMO'], upload: 'APPROVAL_PROOF', button: 'Upload proof' },
  { key: 'final', label: 'Print-ready files', types: ['FINAL', 'SOURCE'], upload: 'FINAL', button: 'Upload final file' },
  { key: 'client', label: 'From the client', types: ['CLIENT_UPLOAD', 'CLIENT_REFERENCE'], upload: null },
];

function Section({ title, icon: Icon, aside, children }) {
  return (
    <section className="rounded-2xl border border-paper-200 bg-white">
      <header className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-ink-950">{Icon && <Icon className="h-4 w-4 text-paper-400" aria-hidden="true" />}{title}</h2>
        {aside}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

const SIZES = ['Simple', 'Medium', 'Complex'];

// Managers set how big the design is; the expected time follows, or they type their own.
function TimePanel({ job, token, onDone }) {
  const t = job.timing;
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState('');
  const [err, setErr] = useState('');
  const save = async (body) => {
    setBusy(true); setErr('');
    try { await designJobApi.setEstimate(job.orderId, job.itemIndex, body, token); setCustom(''); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Section title="Design size and time" icon={Timer}>
      <div role="radiogroup" aria-label="Design size" className="grid grid-cols-3 gap-2">
        {SIZES.map((s) => {
          const on = t.size === s;
          return (
            <button key={s} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => save({ size: s, estimateMinutes: null })}
              className={`rounded-xl p-2.5 text-left ring-1 transition-colors ${on ? `${SIZE_LOOK[s].chip} ring-2` : 'bg-white ring-paper-200 hover:bg-paper-50'}`}>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-950"><span className={`h-2 w-2 rounded-full ${SIZE_LOOK[s].dot}`} aria-hidden="true" />{s}</span>
              <span className="mt-0.5 block text-xs text-paper-500">{mins(job.sizeMinutes?.[s])}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex gap-2">
        <label className="flex-1">
          <span className="sr-only">Own expected time in hours</span>
          <input type="number" min="0.25" step="0.25" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Or own time, in hours" className="h-10 w-full rounded-xl border border-paper-200 px-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />
        </label>
        <button type="button" disabled={!custom || busy} onClick={() => save({ size: t.size || 'Medium', estimateMinutes: Math.round(Number(custom) * 60) })} className="h-10 rounded-xl px-4 text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50 disabled:opacity-40">Set</button>
      </div>
      {err && <p className="mt-2 text-sm text-stop-700">{err}</p>}
    </Section>
  );
}

function AssignPanel({ job, token, onDone }) {
  const [designers, setDesigners] = useState([]);
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    let live = true;
    designReportApi.designers(token).then((r) => { if (live) setDesigners(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, [token]);
  const current = job.designers.map((d) => String(d._id));
  const options = designers.filter((d) => !current.includes(String(d._id)));
  const moving = job.designers.length > 0;

  const submit = async () => {
    if (!pick) return;
    setBusy(true); setMsg(null);
    try {
      const r = await designJobApi.assign(job.orderId, job.itemIndex, { designerId: pick, note }, token);
      setMsg({ ok: true, text: r.message }); setPick(''); setNote(''); onDone();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally { setBusy(false); }
  };

  return (
    <Section title={moving ? 'Move to another designer' : 'Assign a designer'} icon={ArrowRightLeft}>
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-paper-500">Designer</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)} className="h-11 w-full rounded-xl border border-paper-200 bg-white px-3 text-sm text-ink-950 outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500">
            <option value="">Choose a designer</option>
            {options.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-paper-500">Note for the designer (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={moving ? 'For example: Ravi is on leave this week' : 'Anything they should know'} className="h-11 w-full rounded-xl border border-paper-200 px-3 text-sm outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500" />
        </label>
        <button type="button" onClick={submit} disabled={!pick || busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink-700 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-40">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {moving ? 'Move this job' : 'Assign this job'}
        </button>
        {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-go-700' : 'text-stop-700'}`}>{msg.text}</p>}
        {!options.length && designers.length > 0 && <p className="text-xs text-paper-500">No other active designers to move this to.</p>}
      </div>
    </Section>
  );
}

export default function ServiceDetails() {
  const { orderId, itemIndex } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [reload, setReload] = useState(0);
  const state = useReport(() => designJobApi.get(orderId, itemIndex, user.token), `${orderId}/${itemIndex}/${reload}`);
  const job = state.data;
  const [rules, setRules] = useState(DEFAULT_RULES);
  const [upload, setUpload] = useState(null); // { type, pct }
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [remarksOpen, setRemarksOpen] = useState(false);
  const refresh = () => setReload((n) => n + 1);

  useEffect(() => { fetchUploadRules(user.token).then(setRules); }, [user.token]);

  const sendFile = async (type, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile(file, rules);
    if (problem) { setNotice({ ok: false, text: problem }); return; }
    setUpload({ type, pct: 0 }); setNotice(null);
    try {
      await uploadDesignFile({ orderId, itemIndex, type, file, token: user.token, onProgress: (pct) => setUpload({ type, pct }) });
      setNotice({ ok: true, text: `${file.name} uploaded.` });
      refresh();
    } catch (err) {
      setNotice({ ok: false, text: err.message });
    } finally { setUpload(null); }
  };

  const changeStatus = async (status) => {
    if (status === job.status) return;
    if (status === 'Demo Shared' && !job.files.some((f) => ['APPROVAL_PROOF', 'DEMO'].includes(f.type))) {
      setNotice({ ok: false, text: 'Upload a proof first, so the client has something to approve.' }); return;
    }
    if (status === 'Completed' && !job.files.some((f) => f.type === 'FINAL')) {
      setNotice({ ok: false, text: 'Upload the print-ready file before marking this done.' }); return;
    }
    setSaving(true); setNotice(null);
    try {
      await designJobApi.setStatus(orderId, itemIndex, { status }, user.token);
      setNotice({ ok: true, text: 'Status updated.' });
      refresh();
    } catch (err) {
      setNotice({ ok: false, text: err.message });
    } finally { setSaving(false); }
  };

  if (state.error && !job) {
    return <div className="mx-auto max-w-5xl p-4 sm:p-6"><LoadError message={state.error} onRetry={state.retry} /></div>;
  }
  if (!job) return <div className="mx-auto max-w-5xl p-4 sm:p-6"><Skeleton rows={4} /></div>;

  const title = job.client.company || job.client.name || 'Client';
  const late = job.due && !['Completed', 'Client-Design Approved'].includes(job.status) && new Date(new Date(job.due).setHours(23, 59, 59)) < new Date();
  // A client's own file only needs checking; anything already in the design steps uses the full list.
  const clientFile = job.workflowType === 'CLIENT_UPLOADED' && STATUS_OPTIONS.CLIENT_UPLOADED.some(([v]) => v === job.status);
  const options = clientFile ? STATUS_OPTIONS.CLIENT_UPLOADED : STATUS_OPTIONS.DESIGN_CREATED;
  const isMine = user.role !== 'DESIGNER' || job.designers.some((d) => String(d._id) === String(user._id || user.id)) || !job.designers.length;

  return (
    <div className={`mx-auto max-w-6xl space-y-4 p-4 sm:space-y-6 sm:p-6 transition-opacity ${state.loading ? 'opacity-70' : ''}`}>
      {/* Header */}
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-paper-200 bg-white text-paper-600 hover:text-ink-950">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold leading-tight text-ink-950 sm:text-2xl">{job.description}</h1>
            <StatusChip status={job.status} />
          </div>
          <p className="mt-1 truncate text-sm text-paper-500">{title}, {job.orderNumber}{job.itemCount > 1 ? `, item ${job.itemIndex + 1} of ${job.itemCount}` : ''}</p>
        </div>
      </div>

      {notice && (
        <p role="status" className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm ${notice.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-800'}`}>
          {notice.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
          {notice.text}
        </p>
      )}

      {/* Key facts strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-paper-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs text-paper-500"><CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />Due</p>
          <p className={`mt-1 font-bold ${late ? 'text-stop-600' : 'text-ink-950'}`}>{job.due ? shortDate(job.due) : 'Not set'}{late ? ' (late)' : ''}</p>
        </div>
        <div className="rounded-2xl border border-paper-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs text-paper-500"><Flag className="h-3.5 w-3.5" aria-hidden="true" />Priority</p>
          <p className="mt-1 flex items-center gap-2 font-bold text-ink-950"><span className={`h-2 w-2 rounded-full ${PRIORITY_DOT[job.priority] || 'bg-paper-300'}`} />{job.priority}</p>
        </div>
        <div className="rounded-2xl border border-paper-200 bg-white p-4">
          <p className="flex items-center gap-1.5 text-xs text-paper-500"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />Designer</p>
          <p className="mt-1 truncate font-bold text-ink-950">{job.designers.map((d) => d.name).join(', ') || 'Not assigned'}</p>
        </div>
        <div className="rounded-2xl border border-paper-200 bg-white p-4" title="Time spent designing, counted in working hours only">
          <p className="flex items-center gap-1.5 text-xs text-paper-500"><Timer className="h-3.5 w-3.5" aria-hidden="true" />Time worked</p>
          <p className={`mt-1 font-bold tabular-nums ${job.timing.workedMinutes > job.timing.estimateMinutes ? 'text-stop-600' : 'text-ink-950'}`}>
            {mins(job.timing.workedMinutes)} <span className="text-sm font-medium text-paper-500">of {mins(job.timing.estimateMinutes)}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-100" aria-hidden="true">
            <div className={`h-full rounded-full ${job.timing.workedMinutes > job.timing.estimateMinutes ? 'bg-stop-500' : 'bg-ink-500'}`} style={{ width: `${Math.min(100, (job.timing.workedMinutes / Math.max(1, job.timing.estimateMinutes)) * 100)}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-paper-500">{job.timing.size || 'Size not set'}{job.revisionCount ? `, ${job.revisionCount} ${job.revisionCount === 1 ? 'change' : 'changes'} asked` : ''}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4 sm:space-y-6">
          {/* Status */}
          {isMine && (
            <Section title="Where this job is">
              <label className="block">
                <span className="sr-only">Status</span>
                <select value={job.status} disabled={saving} onChange={(e) => changeStatus(e.target.value)} className="h-12 w-full rounded-xl border border-paper-200 bg-white px-3 text-sm font-semibold text-ink-950 outline-none focus:border-ink-500 focus:ring-1 focus:ring-ink-500 disabled:opacity-60">
                  {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  {!options.some(([v]) => v === job.status) && <option value={job.status}>{job.status}</option>}
                </select>
              </label>
              <p className="mt-2 text-xs text-paper-500">
                {clientFile ? "The client sent their own design. Check it's print-ready." : 'Upload a proof before sending to the client, and the print-ready file before marking it done.'}
              </p>
            </Section>
          )}

          {/* Brief */}
          <Section title="Brief" icon={FileText}>
            <dl className="mb-3 grid grid-cols-2 gap-3 text-sm">
              {job.quantity ? <div><dt className="text-xs text-paper-500">Quantity</dt><dd className="font-semibold text-ink-950">{job.quantity}</dd></div> : null}
              {job.size ? <div><dt className="text-xs text-paper-500">Size</dt><dd className="font-semibold text-ink-950">{job.size}</dd></div> : null}
            </dl>
            {job.requirements || job.orderNotes ? (
              <div className="space-y-2 whitespace-pre-line text-sm leading-relaxed text-ink-900">
                {job.requirements && <p>{job.requirements}</p>}
                {job.orderNotes && <p className="text-paper-600">Order note: {job.orderNotes}</p>}
              </div>
            ) : (
              <p className="text-sm text-paper-500">No brief written. Call the client or the sales executive for details.</p>
            )}
          </Section>

          {/* Files */}
          <Section title="Files" icon={ImageIcon} aside={<span className="text-xs text-paper-400">Up to {rules.maxMB} MB each</span>}>
            <div className="space-y-5">
              {FILE_GROUPS.map((g) => {
                const files = job.files.filter((f) => g.types.includes(f.type)).sort((a, b) => new Date(b.at) - new Date(a.at));
                if (!files.length && !g.upload) return null;
                const sending = upload?.type === g.upload;
                return (
                  <div key={g.key}>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="text-xs font-semibold text-paper-500">{g.label}</h3>
                      {g.upload && isMine && (
                        <label className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ring-1 ${sending ? 'bg-ink-50 text-ink-700 ring-ink-200' : 'text-ink-700 ring-paper-200 hover:bg-ink-50'}`}>
                          <UploadCloud className="h-4 w-4" aria-hidden="true" />
                          {sending ? `Uploading ${upload.pct}%` : g.button}
                          <input type="file" className="sr-only" disabled={!!upload} accept={g.upload === 'APPROVAL_PROOF' ? 'image/*,.pdf' : (rules.extensions.join(',') || undefined)} onChange={(e) => sendFile(g.upload, e)} />
                        </label>
                      )}
                    </div>
                    {files.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-paper-200 px-4 py-3 text-sm text-paper-400">Nothing yet.</p>
                    ) : (
                      <ul className="divide-y divide-paper-100 rounded-xl border border-paper-200">
                        {files.map((f, i) => (
                          <li key={`${f.url}-${i}`}>
                            <a href={f.url} target="_blank" rel="noreferrer" className="flex min-h-[56px] items-center gap-3 px-3 py-2 hover:bg-paper-50">
                              {isImage(f.url)
                                ? <img src={f.url} alt="" className="h-10 w-10 shrink-0 rounded-lg bg-paper-50 object-contain ring-1 ring-paper-200" loading="lazy" />
                                : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-paper-100 text-[10px] font-bold text-ink-700">{(f.name || f.url).split('.').pop().slice(0, 4).toUpperCase()}</span>}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-ink-950">{f.name || `Version ${f.version}`}</span>
                                <span className="block text-xs text-paper-500">v{f.version}, {dateTime(f.at)}{f.by ? `, ${f.by}` : ''}{f.size ? `, ${fileSize(f.size)}` : ''}</span>
                              </span>
                              <Download className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </Section>
        </div>

        <div className="space-y-4 sm:space-y-6">
          {/* Client */}
          <Section title="Client" icon={UserRound}>
            <p className="font-semibold text-ink-950">{title}</p>
            {job.client.company && job.client.name && <p className="text-sm text-paper-500">{job.client.name}</p>}
            {job.client.phone && <p className="mt-1 text-sm text-paper-600">{job.client.phone}</p>}
            <PeopleLines order={job} className="mt-2 text-xs text-paper-600" />
            <div className="mt-4 flex gap-2">
              {job.client.phone && <a href={`tel:${job.client.phone}`} onClick={dial} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50"><Phone className="h-4 w-4" aria-hidden="true" />Call</a>}
              {job.client.phone && <a href={`https://wa.me/${waNumber(job.client.phone)}`} target="_blank" rel="noreferrer" className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-go-600 text-sm font-semibold text-white hover:bg-go-700"><MessageCircle className="h-4 w-4" aria-hidden="true" />WhatsApp</a>}
              {job.client.email && <a href={`mailto:${job.client.email}`} aria-label="Email the client" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50"><Mail className="h-4 w-4" /></a>}
            </div>
            {!job.client.phone && !job.client.email && <p className="mt-3 text-xs text-paper-400">No phone or email saved.{job.people?.contact?.phone ? ` Ask ${job.people.contact.name}: ${job.people.contact.phone}` : ''}</p>}
          </Section>

          {/* Remarks: delays, client issues, anything the team should know */}
          <Section title="Remarks" icon={MessageSquareText}>
            {(job.remarks || []).length === 0 ? (
              <p className="text-sm text-paper-500">No remarks yet. Note a delay or a client issue so sales and your lead know.</p>
            ) : (
              <ol className="space-y-3">
                {[...job.remarks].reverse().slice(0, 3).map((r, i) => (
                  <li key={r._id || i}><RemarkPreview compact remarks={[r]} onOpen={() => setRemarksOpen(true)} /></li>
                ))}
              </ol>
            )}
            <button type="button" onClick={() => setRemarksOpen(true)} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-ink-700 ring-1 ring-paper-200 hover:bg-ink-50">
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />{job.remarks?.length > 3 ? `Add remark or see all ${job.remarks.length}` : 'Add remark'}
            </button>
          </Section>
          {remarksOpen && (
            <JobRemarks
              job={{ orderId, itemIndex, description: job.description, companyName: job.client.company, clientName: job.client.name, orderNumber: job.orderNumber, designerWorkflow: { remarks: job.remarks || [] } }}
              token={user.token} onClose={() => setRemarksOpen(false)} onSaved={refresh} />
          )}

          {job.canAssign && <AssignPanel job={job} token={user.token} onDone={refresh} />}
          {job.canAssign && <TimePanel job={job} token={user.token} onDone={refresh} />}

          {job.canTransfer && (
            <Link to="/design/transfer" className="flex items-center gap-3 rounded-2xl border border-paper-200 bg-white p-4 hover:bg-paper-50">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-50 text-ink-700"><ArrowRightLeft className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink-950">Can't finish this?</span><span className="block text-xs text-paper-500">Hand it to a colleague from Transfer work.</span></span>
            </Link>
          )}

          {job.clientJobs?.length > 0 && (
            <Section title={`More from ${title}`} icon={Link2}>
              <ul className="space-y-2">
                {job.clientJobs.map((c) => {
                  const same = job.designers.some((d) => d.name === c.designer);
                  return (
                    <li key={`${c.orderId}-${c.itemIndex}`}>
                      <Link to={`/design/services/${c.orderId}/${c.itemIndex}`} className="flex items-center gap-3 rounded-xl p-2 ring-1 ring-paper-200 hover:bg-paper-50">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink-950">{c.description}</span>
                          <span className={`block text-xs ${same ? 'text-paper-500' : 'font-semibold text-gold-800'}`}>{c.designer ? (same ? `Also with ${c.designer}` : `With ${c.designer}`) : 'Waiting for a designer'}</span>
                        </span>
                        <StatusChip status={c.status} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {job.clientJobs.some((c) => !job.designers.some((d) => d.name === c.designer)) && (
                <p className="mt-3 text-xs text-gold-800">This client's designs are with different people. One designer per client keeps calls and approvals simple.</p>
              )}
            </Section>
          )}

          {/* History */}
          <Section title="History" icon={History}>
            {job.history.length === 0 ? <p className="text-sm text-paper-500">No updates yet.</p> : (
              <ol className="relative space-y-4 border-l border-paper-200 pl-5">
                {[...job.history].sort((a, b) => new Date(b.at) - new Date(a.at)).map((h, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-white bg-ink-500 ring-1 ring-ink-200" aria-hidden="true" />
                    <p className="text-sm font-medium text-ink-950">{h.note && /^(Moved|Assigned|Transferred)/.test(h.note) ? h.note : <StatusChip status={h.status} />}</p>
                    {h.note && !/^(Moved|Assigned|Transferred)/.test(h.note) && h.note !== 'Sample data' && <p className="mt-1 text-sm text-paper-600">{h.note}</p>}
                    <p className="mt-1 text-xs text-paper-400">{dateTime(h.at)}{h.by ? `, ${h.by}` : ''}</p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
