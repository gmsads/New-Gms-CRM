import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Clock3, Inbox, Lock, AlertTriangle } from 'lucide-react';
import JobList from './JobList';
import UpcomingJobs from '../../../components/workflow/UpcomingJobs';
import { STAGES, stageInfo, clientName } from './prodFormat';
import { Empty } from '../../design/reports/ReportKit';

const BASE = '/production/manager';
const WORK_TABS = [
  { key: 'upcoming', label: 'Coming up', path: 'upcoming', pick: () => false, Icon: Lock },
  ...['queue', 'printing', 'qc'].map((k) => ({ key: k, label: stageInfo(k).label, path: stageInfo(k).path, pick: (j) => j.stage === k })),
  { key: 'late', label: 'Late', path: 'late', pick: (j) => j.late, Icon: AlertTriangle },
  { key: 'issues', label: 'Delayed', path: 'issues', pick: (j) => !!j.delayed && j.stage !== 'ready' && j.stage !== 'handed', Icon: Clock3 },
];
const DONE_TABS = [
  { key: 'ready', label: 'Ready to hand over', path: 'handover', pick: (j) => j.stage === 'ready' },
  { key: 'handed', label: 'Handed over', path: 'handover?tab=handed', pick: (j) => j.stage === 'handed' },
];

/** One stage of the production line, with search and filters. `view` picks the stage. */
export default function Board({ jobs, upcoming = [], team, me, view, onOpen }) {
  const [params, setParams] = useSearchParams();
  const done = view === 'handover';
  const tabs = done ? DONE_TABS : WORK_TABS;
  const tab = done ? tabs.find((t) => t.key === (params.get('tab') === 'handed' ? 'handed' : 'ready')) : tabs.find((t) => t.key === view) || tabs[1];
  const [q, setQ] = useState('');
  const lateOnly = params.get('show') === 'late';
  const who = params.get('printer') || '';
  const row = useRef(null);

  useEffect(() => { row.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [tab.key]);

  const setParam = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };

  const inTab = jobs.filter(tab.pick);
  const text = q.trim().toLowerCase();
  const shown = inTab.filter((j) => (!lateOnly || j.late)
    && (!who || (who === 'none' ? !j.exec : j.exec?._id === who))
    && (!text || [j.description, clientName(j), j.orderNumber, j.exec?.name].some((v) => String(v || '').toLowerCase().includes(text))));
  if (tab.key === 'handed') shown.sort((a, b) => new Date(b.finishedAt || 0) - new Date(a.finishedAt || 0));
  const showPrinterFilter = !done || who; // a dashboard link can arrive already limited to one person
  const filtered = lateOnly || who || text;

  return (
    <div className="space-y-4">
      <nav ref={row} aria-label="Stages" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {tabs.map((t) => {
          const n = t.key === 'upcoming' ? upcoming.length : jobs.filter(t.pick).length;
          const on = t.key === tab.key;
          return (
            <Link key={t.key} to={`${BASE}/${t.path}`} aria-current={on ? 'page' : undefined}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold ${on ? 'bg-ink-700 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>
              {t.key === 'upcoming' && <Lock className="h-3.5 w-3.5" aria-hidden="true" />}{t.label}
              <span className={`min-w-[1.5rem] rounded-full px-1.5 text-center text-xs tabular-nums ${on ? 'bg-white/20' : 'bg-paper-100 text-paper-600'}`}>{n}</span>
            </Link>
          );
        })}
      </nav>

      {tab.key === 'upcoming' ? <UpcomingJobs jobs={upcoming} desk="production" /> : <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex h-11 w-full items-center sm:flex-1 rounded-xl border border-paper-200 bg-white pl-3 sm:max-w-xs">
          <Search className="h-4 w-4 shrink-0 text-paper-400" aria-hidden="true" />
          <span className="sr-only">Search jobs</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job, client or order number" className="h-full w-full bg-transparent px-2 text-sm text-ink-950 outline-none placeholder:text-paper-400" />
        </label>
        <div className="flex gap-2">
          {showPrinterFilter && (
            <label className="flex h-11 flex-1 items-center rounded-xl border border-paper-200 bg-white px-3 sm:w-48 sm:flex-none">
              <span className="sr-only">Printer</span>
              <select value={who} onChange={(e) => setParam('printer', e.target.value)} className="h-full w-full bg-transparent text-sm text-ink-950 outline-none">
                <option value="">All printers</option>
                {me?._id && !(team || []).some((p) => p._id === me._id) && <option value={me._id}>My own jobs</option>}
                <option value="none">Not assigned</option>
                {(team || []).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {!done && (
            <button type="button" aria-pressed={lateOnly} onClick={() => setParam('show', lateOnly ? '' : 'late')}
              className={`h-11 shrink-0 rounded-xl px-4 text-sm font-semibold ${lateOnly ? 'bg-stop-600 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>Late only</button>
          )}
        </div>
      </div>

      {shown.length ? (
        <JobList jobs={shown} onOpen={onOpen} showStage={tab.key === 'issues' || tab.key === 'late'} />
      ) : (
        <div className="rounded-2xl border border-paper-200 bg-white">
          {filtered
            ? <Empty icon={Search} title="No jobs match" text="Try another search or clear the filters." />
            : <Empty icon={tab.key === 'issues' ? Clock3 : (STAGES.find((s) => s.key === tab.key)?.Icon || Inbox)} title={tab.key === 'issues' ? 'Nothing delayed' : 'No jobs here'} text={tab.key === 'issues' ? 'Jobs marked as delayed show here with the reason.' : stageInfo(tab.key).empty} />}
        </div>
      )}
      </>}
    </div>
  );
}
