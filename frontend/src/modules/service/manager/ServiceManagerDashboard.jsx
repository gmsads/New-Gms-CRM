// Service manager: overview, jobs coming up from design and printing, and every stage of the work at site.
import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { RefreshCw, Lock, Search, Inbox, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { serviceApi } from '../../../services/api';
import useReport from '../../design/reports/useReport';
import { PageHeader, LoadError, Skeleton, Empty } from '../../design/reports/ReportKit';
import TodayWorkWidget from '../../../components/widgets/TodayWorkWidget';
import TransferDialog from '../../../components/workflow/TransferDialog';
import UpcomingJobs from '../../../components/workflow/UpcomingJobs';
import ServiceJobList from './ServiceJobList';
import ServiceJobPanel from './ServiceJobPanel';
import { STAGES, jobKey, clientName } from './svcFormat';
import { PICK } from '../serviceViews';

const BASE = '/service/manager';
const TABS = [
  ['upcoming', 'Coming up'], ['queue', 'To schedule'], ['scheduled', 'Visit booked'], ['active', 'At site'],
  ['signoff', 'Client sign-off'], ['delayed', 'Delayed'], ['completed', 'Done'],
];
const WATCH = [['due-today', 'Due today'], ['overdue', 'Overdue'], ['risks', 'At risk']];
const TITLES = {
  overview: ['Service', null],
  upcoming: ['Coming up', 'Confirmed orders still in design or printing. Each one opens here when printing is finished and checked.'],
  'due-today': ['Due today', 'Jobs due today, and visits booked for today.'],
  overdue: ['Overdue', 'Jobs past their delivery date.'],
  risks: ['Delivery risk', 'Late, delayed, or due in the next two days.'],
};
const EMPTY = { queue: 'Jobs open here when printing is finished and checked.', delayed: 'Nothing is marked as delayed.', 'due-today': 'Nothing is due today.', overdue: 'Nothing is overdue.', risks: 'No deliveries at risk.' };
const PAGE = 25;

function Jobs({ jobs, view, onOpen }) {
  const [q, setQ] = useState('');
  const [max, setMax] = useState(PAGE);
  const text = q.trim().toLowerCase();
  const list = jobs.filter(PICK[view]).filter((j) => !text || [j.description, j.client?.company, j.client?.name, j.orderNumber, j.site, j.fitter?.name].some((v) => String(v || '').toLowerCase().includes(text)));
  if (view === 'completed') list.sort((a, b) => new Date(b.finishedAt || 0) - new Date(a.finishedAt || 0));
  const stage = STAGES.find((s) => s.path === view);
  return (
    <div className="space-y-3">
      <label className="flex h-11 w-full items-center rounded-xl border border-paper-200 bg-white pl-3 sm:max-w-xs">
        <Search className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" /><span className="sr-only">Search jobs</span>
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setMax(PAGE); }} placeholder="Job, client, site or person" className="h-full w-full bg-transparent px-2 text-sm text-ink-950 outline-none placeholder:text-paper-400" />
      </label>
      {list.length ? <ServiceJobList jobs={list.slice(0, max)} onOpen={onOpen} showStage={!stage} />
        : <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={Inbox} title={text ? 'No jobs match' : 'Nothing here'} text={text ? 'Try another word.' : EMPTY[view] || stage?.empty || ''} /></div>}
      {list.length > max && <button type="button" onClick={() => setMax(max + PAGE)} className="h-11 w-full rounded-xl bg-white text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">Show more ({list.length - max} left)</button>}
    </div>
  );
}

function Overview({ jobs, upcoming, onOpen }) {
  const tiles = [
    { key: 'upcoming', label: 'Coming up', n: upcoming.length, Icon: Lock },
    ...STAGES.filter((s) => s.key !== 'done').map((s) => ({ key: s.path, label: s.label, n: jobs.filter(PICK[s.path]).length, Icon: s.Icon })),
    { key: 'overdue', label: 'Overdue', n: jobs.filter(PICK.overdue).length, Icon: AlertTriangle, bad: true },
  ];
  const now = jobs.filter((j) => ['waiting', 'scheduled', 'onsite', 'signoff'].includes(j.stage)).sort((a, b) => (b.late - a.late) || new Date(a.schedule || a.due || 8e15) - new Date(b.schedule || b.due || 8e15));
  return (
    <div className="space-y-6">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <li key={t.key}>
            <Link to={`${BASE}/${t.key}`} className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-paper-200 bg-white px-4 py-3 hover:border-ink-300">
              <span className="flex items-center justify-between gap-2 text-sm font-semibold text-ink-900">{t.label}<t.Icon className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" /></span>
              <span className={`text-2xl font-bold tabular-nums ${t.bad && t.n ? 'text-stop-700' : 'text-ink-950'}`}>{t.n}</span>
            </Link>
          </li>
        ))}
      </ul>
      <section aria-label="Your turn" className="space-y-3">
        <div><h2 className="text-base font-bold text-ink-950">Your turn</h2><p className="text-sm text-paper-600">Printed and ready. Book the visit yourself, or transfer the job to your team.</p></div>
        {now.length ? <ServiceJobList jobs={now.slice(0, 8)} onOpen={onOpen} showStage /> : <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={Inbox} title="Nothing waiting for you" text="Jobs open here when printing is finished and checked." /></div>}
        {now.length > 8 && <p className="text-sm text-paper-600">Showing 8 of {now.length}. Open a stage above to see the rest.</p>}
      </section>
      <section aria-label="Coming up" className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div><h2 className="text-base font-bold text-ink-950">Coming up</h2><p className="text-sm text-paper-600">Still in design or printing. They open when printing is finished.</p></div>
          {upcoming.length > 0 && <Link to={`${BASE}/upcoming`} className="inline-flex min-h-[2.75rem] shrink-0 items-center text-sm font-semibold text-ink-700 hover:underline">See all {upcoming.length}</Link>}
        </div>
        <UpcomingJobs jobs={upcoming} desk="service" limit={5} />
      </section>
      <TodayWorkWidget />
    </div>
  );
}

export default function ServiceManagerDashboard({ initialTab: view = 'overview' }) {
  const { user } = useAuth();
  const token = user?.token;
  const { data, error, retry, loading } = useReport(() => serviceApi.jobs(token).then((r) => ({ data: { list: r.data || [], upcoming: r.upcoming || [] } })), 'service-jobs');
  const [res, setRes] = useState(null);
  const [patches, setPatches] = useState({});
  const [open, setOpen] = useState(null); // key of the open job
  const [moving, setMoving] = useState(null); // the job being transferred
  const [moves, setMoves] = useState(0); // reopens the side panel with the new person after a transfer

  useEffect(() => {
    let live = true;
    serviceApi.resources(token).then((r) => { if (live) setRes(r.data); }).catch(() => { if (live) setRes({ fitters: [], labour: [], vehicles: [], vendors: [] }); });
    return () => { live = false; };
  }, [token]);

  if (user?.role === 'SERVICE_EXEC') return <Navigate to="/service/executive" replace />;

  const jobs = (data?.list || []).map((j) => patches[jobKey(j)] || j);
  const openJob = open && jobs.find((j) => jobKey(j) === open);
  const onOpen = (job, what) => (what === 'transfer' ? setMoving(job) : setOpen(jobKey(job)));
  const onChanged = (job) => setPatches((p) => ({ ...p, [jobKey(job)]: job }));
  const load = (id) => jobs.filter((j) => j.stage !== 'done' && j.fitter?._id === id).length;
  const transfer = async (p) => { const r = await serviceApi.transfer(moving.orderId, moving.itemIndex, p._id, token); onChanged(r.data); setMoves((n) => n + 1); };
  const refresh = () => { setPatches({}); retry(); };

  const [title, subtitle] = TITLES[view] || ['Service board', 'Tap a job to see it and move it on.'];
  const tabs = WATCH.some(([k]) => k === view) ? WATCH : TABS;
  const count = (k) => (k === 'upcoming' ? data.upcoming.length : jobs.filter(PICK[k]).length);
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PageHeader title={title} subtitle={subtitle || today}>
        <button type="button" onClick={refresh} disabled={loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </PageHeader>

      {error && !data ? <LoadError message={error} onRetry={refresh} />
        : !data ? <Skeleton rows={4} />
        : view === 'overview' ? <Overview jobs={jobs} upcoming={data.upcoming} onOpen={onOpen} />
        : (
          <div className="space-y-4">
            <nav aria-label="Stages" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {tabs.map(([k, label]) => (
                <Link key={k} to={`${BASE}/${k}`} aria-current={k === view ? 'page' : undefined} className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${k === view ? 'bg-ink-700 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>
                  {k === 'upcoming' && <Lock className="h-3.5 w-3.5" aria-hidden="true" />}{label}<span className="tabular-nums opacity-70">{count(k)}</span>
                </Link>
              ))}
            </nav>
            {view === 'upcoming' ? <UpcomingJobs jobs={data.upcoming} desk="service" /> : <Jobs key={view} jobs={jobs} view={view} onOpen={onOpen} />}
          </div>
        )}

      {openJob && <ServiceJobPanel key={`${open}-${moves}`} job={openJob} token={token} res={res} me={user} onClose={() => setOpen(null)} onChanged={onChanged} onTransfer={setMoving} />}
      {moving && (
        <TransferDialog job={moving} client={clientName(moving)} people={(res?.fitters || []).map((p) => ({ ...p, jobs: load(p._id) }))} currentId={moving.fitter?._id}
          none="No service executives in your team yet. Ask HR to add staff with the Service Executive role. You can still do the job yourself." onPick={transfer} onClose={() => setMoving(null)} />
      )}
    </div>
  );
}
