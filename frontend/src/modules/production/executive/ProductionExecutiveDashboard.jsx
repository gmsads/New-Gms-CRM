// Printer (production executive): my jobs, print files, and what I finished.
// The server sends a printer only their own jobs plus queue jobs nobody has taken.
import { useState } from 'react';
import { useLocation, Navigate } from 'react-router-dom';
import { RefreshCw, RotateCcw, Printer, Inbox, Hand, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { productionApi } from '../../../services/api';
import useReport from '../../design/reports/useReport';
import { PageHeader, LoadError, Skeleton, Empty } from '../../design/reports/ReportKit';
import JobList from '../manager/JobList';
import JobPanel from '../manager/JobPanel';
import PrintFiles from '../manager/PrintFiles';
import { jobKey } from '../manager/prodFormat';

const BASE = '/production/executive';
const VIEWS = {
  '': { title: 'My print jobs', subtitle: null },
  files: { title: 'Print files', subtitle: 'Final designs for your jobs. Download them for the machine.' },
  done: { title: 'Finished', subtitle: 'Jobs you printed in the last 45 days.' },
};
const OLD = { work: '', assigned: '', active: '', issues: '', completed: 'done', quantity: 'done', designs: 'files' };

function Group({ title, note, Icon, tone, jobs, onOpen }) {
  if (!jobs.length) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ring-1 ${tone}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
        <h2 className="text-base font-bold text-ink-950">{title} <span className="font-normal tabular-nums text-paper-500">{jobs.length}</span></h2>
      </div>
      {note && <p className="-mt-1 text-sm text-paper-500">{note}</p>}
      <JobList jobs={jobs} onOpen={onOpen} role="exec" />
    </section>
  );
}

function Tile({ label, value, tone = 'text-ink-950' }) {
  return (
    <div className="rounded-2xl border border-paper-200 bg-white px-4 py-3">
      <p className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="text-xs text-paper-600">{label}</p>
    </div>
  );
}

export default function ProductionExecutiveDashboard() {
  const { user } = useAuth();
  const token = user?.token;
  const { pathname } = useLocation();
  const view = pathname.replace(/^\/production\/executive\/?/, '').replace(/\/$/, '');
  const { data, error, retry, loading } = useReport(() => productionApi.jobs(token), 'my-jobs');
  const [patches, setPatches] = useState({});
  const [open, setOpen] = useState(null);

  if (view in OLD) return <Navigate to={`${BASE}${OLD[view] ? `/${OLD[view]}` : ''}`} replace />;
  const meta = VIEWS[view] || VIEWS[''];

  const jobs = (data || []).map((j) => patches[jobKey(j)] || j);
  const openJob = open && jobs.find((j) => jobKey(j) === open.key);
  const onOpen = (job, focus) => setOpen({ key: jobKey(job), focus });
  const refresh = () => { setPatches({}); retry(); };

  const redo = jobs.filter((j) => j.stage === 'printing' && j.rework);
  const printing = jobs.filter((j) => j.stage === 'printing' && !j.rework);
  const next = jobs.filter((j) => j.stage === 'queue' && j.exec);
  const free = jobs.filter((j) => j.stage === 'queue' && !j.exec);
  const checking = jobs.filter((j) => j.stage === 'qc');
  const done = jobs.filter((j) => j.stage === 'ready' || j.stage === 'handed').sort((a, b) => new Date(b.finishedAt || 0) - new Date(a.finishedAt || 0));
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const doneWeek = done.filter((j) => j.finishedAt && new Date(j.finishedAt) >= weekAgo).length;
  const late = [...redo, ...printing, ...next].filter((j) => j.late).length;
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PageHeader title={meta.title} subtitle={meta.subtitle || today}>
        <button type="button" onClick={refresh} disabled={loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </PageHeader>

      {error && !data ? <LoadError message={error} onRetry={refresh} />
        : !data ? <Skeleton rows={4} />
        : view === 'files' ? <PrintFiles jobs={jobs.filter((j) => j.exec)} onOpen={onOpen} />
        : view === 'done' ? (
          done.length ? <JobList jobs={done} onOpen={onOpen} role="exec" showStage />
            : <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={CheckCircle2} title="Nothing finished yet" text="Jobs that pass the check show here." /></div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label="On my machine" value={printing.length + redo.length} />
              <Tile label="Next up" value={next.length} />
              <Tile label="Waiting for check" value={checking.length} />
              <Tile label={late ? 'Late' : 'Done this week'} value={late || doneWeek} tone={late ? 'text-stop-700' : 'text-go-700'} />
            </div>
            {!redo.length && !printing.length && !next.length && !free.length && !checking.length && (
              <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={Inbox} title="No jobs for you right now" text="When the manager gives you a job, or a finished design is ready to print, it shows here." /></div>
            )}
            <Group title="Redo needed" note="These failed the check. Fix them, add a new photo, then send them back." Icon={RotateCcw} tone="bg-stop-50 text-stop-700 ring-stop-200" jobs={redo} onOpen={onOpen} />
            <Group title="Printing now" note="Add a photo when each one is done, then send it to check." Icon={Printer} tone="bg-ink-50 text-ink-800 ring-ink-200" jobs={printing} onOpen={onOpen} />
            <Group title="Next up" note="Given to you by the manager. Most urgent first." Icon={Inbox} tone="bg-paper-100 text-ink-800 ring-paper-200" jobs={next} onOpen={onOpen} />
            <Group title="Free jobs you can take" note="Nobody has these yet. Take one when your machine is free." Icon={Hand} tone="bg-gold-50 text-gold-800 ring-gold-200" jobs={free} onOpen={onOpen} />
            <Group title="Waiting for check" note="The manager is checking these. You'll get an alert if one needs a redo." Icon={ShieldCheck} tone="bg-gold-50 text-gold-800 ring-gold-200" jobs={checking} onOpen={onOpen} />
          </div>
        )}

      {openJob && (
        <JobPanel key={open.key} role="exec" job={openJob} token={token} team={[]} focus={open.focus} onClose={() => setOpen(null)} onChanged={(j) => setPatches((p) => ({ ...p, [jobKey(j)]: j }))} />
      )}
    </div>
  );
}
