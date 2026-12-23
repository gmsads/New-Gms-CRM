// Service executive: the jobs a manager gave me. Book the visit, work at site, add photos, ask for sign-off.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw, Inbox } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { serviceApi } from '../../../services/api';
import useReport from '../../design/reports/useReport';
import { PageHeader, LoadError, Skeleton, Empty } from '../../design/reports/ReportKit';
import TodayWorkWidget from '../../../components/widgets/TodayWorkWidget';
import ServiceJobList from '../manager/ServiceJobList';
import ServiceJobPanel from '../manager/ServiceJobPanel';
import { STAGES, jobKey } from '../manager/svcFormat';

const NOTES = { waiting: 'Given to you. Book the visit.', scheduled: 'Start the work when you reach the site.', onsite: 'Add before and after photos, then ask for sign-off.', signoff: 'The manager closes these after the client accepts.' };
const LIVE = ['waiting', 'scheduled', 'onsite', 'signoff'];
const VIEWS = {
  '': { title: 'My service jobs', stages: LIVE },
  tasks: { title: 'My tasks', stages: LIVE },
  active: { title: 'Active services', stages: ['scheduled', 'onsite'] },
  completed: { title: 'Completed services', stages: ['done'] },
  proofs: { title: 'Upload proofs', stages: ['onsite'] },
  confirmation: { title: 'Client confirmation', stages: ['signoff'] },
};

export default function ServiceExecutiveDashboard() {
  const { user } = useAuth();
  const token = user?.token;
  const { pathname } = useLocation();
  const path = pathname.replace(/^\/service\/executive\/?/, '').replace(/\/$/, '');
  const view = VIEWS[path] || VIEWS[''];
  const { data, error, retry, loading } = useReport(() => serviceApi.jobs(token), 'my-service-jobs');
  const [res, setRes] = useState(null);
  const [patches, setPatches] = useState({});
  const [open, setOpen] = useState(null);

  useEffect(() => {
    let live = true;
    serviceApi.resources(token).then((r) => { if (live) setRes(r.data); }).catch(() => { if (live) setRes({ fitters: [], labour: [], vehicles: [], vendors: [] }); });
    return () => { live = false; };
  }, [token]);

  const jobs = (data || []).map((j) => patches[jobKey(j)] || j);
  const openJob = open && jobs.find((j) => jobKey(j) === open);
  const refresh = () => { setPatches({}); retry(); };
  const groups = STAGES.filter((s) => view.stages.includes(s.key)).map((s) => ({ ...s, jobs: jobs.filter((j) => j.stage === s.key) })).filter((g) => g.jobs.length);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PageHeader title={view.title} subtitle={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}>
        <button type="button" onClick={refresh} disabled={loading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </PageHeader>
      {error && !data ? <LoadError message={error} onRetry={refresh} />
        : !data ? <Skeleton rows={4} />
        : !groups.length ? <div className="rounded-2xl border border-paper-200 bg-white"><Empty icon={Inbox} title="No jobs here" text="When your manager transfers a job to you, it shows here and you get an alert." /></div>
        : groups.map((g) => (
          <section key={g.key} className="space-y-3">
            <div><h2 className="text-base font-bold text-ink-950">{g.label} <span className="font-normal tabular-nums text-paper-500">{g.jobs.length}</span></h2>{NOTES[g.key] && <p className="text-sm text-paper-600">{NOTES[g.key]}</p>}</div>
            <ServiceJobList jobs={g.jobs} onOpen={(j) => setOpen(jobKey(j))} role="exec" />
          </section>
        ))}
      {path === '' && <TodayWorkWidget />}
      {openJob && <ServiceJobPanel key={open} role="exec" job={openJob} token={token} res={res} me={user} onClose={() => setOpen(null)} onChanged={(j) => setPatches((p) => ({ ...p, [jobKey(j)]: j }))} />}
    </div>
  );
}
