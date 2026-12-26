// Production manager: overview, the job board for each stage, handover, print files and reports.
// Every /production/manager/* page comes here; the path picks the view.
import { useEffect, useState } from 'react';
import { useLocation, Navigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { productionApi } from '../../../services/api';
import useReport from '../../design/reports/useReport';
import { PageHeader, LoadError, Skeleton } from '../../design/reports/ReportKit';
import Overview from './Overview';
import Board from './Board';
import PrintFiles from './PrintFiles';
import ProdReports from './ProdReports';
import JobPanel from './JobPanel';
import TransferDialog from '../../../components/workflow/TransferDialog';
import { jobKey, clientName } from './prodFormat';

const VIEWS = {
  '': { title: 'Production', subtitle: null },
  upcoming: { title: 'Coming up', subtitle: 'Confirmed orders still in design. Each one opens here when its design is finished.' },
  queue: { title: 'Production board', subtitle: 'Every print job, stage by stage. Tap a job to see it and move it on.' },
  printing: { title: 'Production board', subtitle: 'Every print job, stage by stage. Tap a job to see it and move it on.' },
  qc: { title: 'Production board', subtitle: 'Every print job, stage by stage. Tap a job to see it and move it on.' },
  late: { title: 'Production board', subtitle: 'Jobs past their delivery date, at any stage.' },
  issues: { title: 'Production board', subtitle: 'Every print job, stage by stage. Tap a job to see it and move it on.' },
  handover: { title: 'Handover', subtitle: 'Jobs that passed the check go to the service team for fitting or delivery.' },
  files: { title: 'Print files', subtitle: 'Final designs for every job being made. Download them for the machines.' },
  reports: { title: 'Production reports', subtitle: 'Jobs finished, on time, redos, and how each printer did.' },
};
// Older menu links still work.
const OLD = { completed: 'handover?tab=handed', 'designs/approved': 'files', designs: 'files', assets: 'files', management: 'queue' };

export default function ProductionManagerDashboard() {
  const { user } = useAuth();
  const token = user?.token;
  const { pathname } = useLocation();
  const view = pathname.replace(/^\/production\/manager\/?/, '').replace(/\/$/, '');

  const { data: jobsRes, error, retry, loading } = useReport(() => productionApi.jobs(token).then((r) => ({ data: { list: r.data || [], upcoming: r.upcoming || [], meta: r.meta || {} } })), 'jobs');
  const [teamRes, setTeamRes] = useState([]);
  const [patches, setPatches] = useState({});
  const [open, setOpen] = useState(null); // { key, focus }
  const [moving, setMoving] = useState(null); // the job being transferred
  const [moves, setMoves] = useState(0); // reopens the side panel with the new printer after a transfer

  useEffect(() => {
    let live = true;
    productionApi.team(token).then((r) => { if (live) setTeamRes(r.data || []); }).catch(() => {});
    return () => { live = false; };
  }, [token]);

  if (user?.role === 'PRODUCTION_EXEC') return <Navigate to="/production/executive" replace />;
  if (OLD[view]) return <Navigate to={`/production/manager/${OLD[view]}`} replace />;
  const meta = VIEWS[view] || VIEWS[''];

  const jobs = (jobsRes?.list || []).map((j) => patches[jobKey(j)] || j);
  const openJob = open && jobs.find((j) => jobKey(j) === open.key);
  const onOpen = (job, focus) => (focus === 'transfer' ? setMoving(job) : setOpen({ key: jobKey(job), focus: focus === 'check' ? undefined : focus }));
  const onChanged = (job) => setPatches((p) => ({ ...p, [jobKey(job)]: job }));
  const load = (id) => jobs.filter((j) => j.exec?._id === id && ['queue', 'printing', 'qc'].includes(j.stage)).length;
  const transfer = async (p) => { const r = await productionApi.assign(moving.orderId, moving.itemIndex, { productionExecutiveId: p._id }, token); onChanged(r.data); setMoves((n) => n + 1); };
  const refresh = () => { setPatches({}); retry(); };

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const isWork = ['upcoming', 'queue', 'printing', 'qc', 'late', 'issues', 'handover'].includes(view);

  const isHome = !isWork && view !== 'files' && view !== 'reports';

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {!(isHome && jobsRes) && <PageHeader title={meta.title} subtitle={meta.subtitle || today}>
        {view !== 'reports' && (
          <button type="button" onClick={refresh} disabled={loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-60">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
          </button>
        )}
      </PageHeader>}

      {view === 'reports' ? <ProdReports token={token} />
        : error && !jobsRes ? <LoadError message={error} onRetry={refresh} />
        : !jobsRes ? <Skeleton rows={4} />
        : view === 'files' ? <PrintFiles jobs={jobs} onOpen={onOpen} />
        : isWork ? <Board key={view} jobs={jobs} upcoming={jobsRes.upcoming} team={teamRes} me={user} view={view} onOpen={onOpen} />
        : <Overview user={user} jobs={jobs} team={teamRes} upcoming={jobsRes.upcoming} onOpen={onOpen} refresh={refresh} loading={loading} />}

      {openJob && (
        <JobPanel key={`${open.key}-${moves}`} job={openJob} token={token} team={teamRes} focus={open.focus} onClose={() => setOpen(null)} onChanged={onChanged} onTransfer={setMoving} />
      )}
      {moving && (
        <TransferDialog job={moving} client={clientName(moving)} people={teamRes.map((p) => ({ ...p, jobs: load(p._id) }))} currentId={moving.exec?._id}
          none="No printers in your team yet. Ask HR to add staff with the Production Executive role. You can still do the job yourself." onPick={transfer} onClose={() => setMoving(null)} />
      )}
    </div>
  );
}
