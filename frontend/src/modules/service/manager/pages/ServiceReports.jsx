// Service reports: finished jobs, labour, vendors, delivery dates and delays, from the real service jobs.
import { useState } from 'react';
import { Link, NavLink, Navigate, useParams } from 'react-router-dom';
import { Download, BarChart2, Check, Minus, AlertTriangle, Clock } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { serviceApi } from '../../../../services/api';
import useReport from '../../../design/reports/useReport';
import PeriodBar from '../../../design/reports/PeriodBar';
import { Card, Empty, LoadError, PageHeader, Skeleton } from '../../../design/reports/ReportKit';
import { downloadCsv } from '../../../design/reports/designFormat';
import { PICK } from '../../serviceViews';

const BASE = '/service/manager';
const VIEWS = {
  service: ['Overview', 'Service performance', 'Jobs finished at site, and who did them.'],
  labour: ['Labour', 'Labour performance', 'Finished jobs for each labour booked on them.'],
  vendor: ['Vendors', 'Vendor performance', 'Finished service jobs given to a vendor. Work logged only in the vendor ledger is not here.'],
  compliance: ['On time', 'Delivery on time', 'Finished jobs compared with their delivery date.'],
  delays: ['Delays', 'Delay analysis', 'Every delay marked on a job in this period, and why.'],
};
const month = () => { const n = new Date(); const p = (x) => String(x).padStart(2, '0'); const ym = `${n.getFullYear()}-${p(n.getMonth() + 1)}`; return { from: `${ym}-01`, to: `${ym}-${p(n.getDate())}` }; };
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const days = (d) => (d === null || d === undefined ? '–' : d < 1 ? 'Under 1 day' : `${d.toFixed(1)} days`);
const SHOW = 50;

function Stat({ label, value, note, bad, to }) {
  const inner = <><p className="text-sm text-paper-600">{label}</p><p className={`mt-1 text-2xl font-bold tabular-nums sm:text-3xl ${bad ? 'text-stop-700' : 'text-ink-950'}`}>{value}</p>{note && <p className="mt-1 text-xs text-paper-500">{note}</p>}</>;
  const cls = 'rounded-2xl border border-paper-200 bg-white p-4 sm:p-5';
  return to ? <Link to={to} className={`${cls} hover:border-ink-300`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

function People({ title, who, rows, empty, text }) {
  return (
    <Card title={title}>
      {rows.length === 0 ? <Empty icon={BarChart2} title={empty} text={text} /> : (
        <div className="-mx-5 overflow-x-auto">
          <table data-keep-table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="text-xs text-paper-500"><tr>
              <th scope="col" className="px-5 py-2 font-semibold">{who}</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Finished</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">On time</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Delays</th>
              <th scope="col" className="px-5 py-2 text-right font-semibold">Average time</th>
            </tr></thead>
            <tbody className="divide-y divide-paper-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-2.5 font-semibold text-ink-950">{r.name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.finished}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{pct(r.onTime, r.withDue)}</td>
                  <td className={`px-3 py-2.5 text-right tabular-nums ${r.delays ? 'font-semibold text-stop-700' : ''}`}>{r.delays}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{days(r.avgDays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Rows({ title, items, render, empty }) {
  const [max, setMax] = useState(SHOW);
  return (
    <Card title={title} aside={items.length ? `${items.length}` : null}>
      {items.length === 0 ? <Empty icon={Check} title={empty} /> : <ul className="-mx-5 divide-y divide-paper-100">{items.slice(0, max).map(render)}</ul>}
      {items.length > max && <button type="button" onClick={() => setMax(max + SHOW)} className="mt-4 h-11 w-full rounded-xl bg-white text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">Show more ({items.length - max} left)</button>}
    </Card>
  );
}

const jobRow = (j, i) => (
  <li key={`${j.orderNumber}-${i}`} className="flex items-start gap-3 px-5 py-3">
    {j.onTime === null ? <Minus className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-label="No due date" /> : j.onTime ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-go-600" aria-label="On time" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-stop-600" aria-label="Late" />}
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold text-ink-950">{j.description}</p>
      <p className="truncate text-xs text-paper-500">{[j.orderNumber, j.client, j.fitter].filter(Boolean).join(', ')}</p>
    </div>
    <div className="shrink-0 text-right text-xs">
      <p className="text-ink-900">{day(j.finishedAt)}</p>
      <p className={j.onTime === false ? 'font-semibold text-stop-700' : 'text-paper-500'}>{j.due ? `Due ${day(j.due)}` : 'No due date'}</p>
    </div>
  </li>
);
const delayRow = (d, i) => (
  <li key={`${d.orderNumber}-${i}`} className="flex items-start gap-3 px-5 py-3">
    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-700" aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold text-ink-950">{d.reason}</p>
      <p className="truncate text-xs text-paper-500">{[d.orderNumber, d.description, d.client].filter(Boolean).join(', ')}</p>
      {d.note && <p className="mt-0.5 text-xs text-paper-600">{d.note}</p>}
    </div>
    <div className="shrink-0 text-right text-xs"><p className="text-ink-900">{day(d.at)}</p><p className="text-paper-500">{d.clearedAt ? `Cleared ${day(d.clearedAt)}` : 'Not cleared'}</p></div>
  </li>
);

function Report({ view, token }) {
  const [period, setPeriod] = useState(month);
  const { data, loading, error, retry } = useReport(() => serviceApi.reports(period, token), `${period.from}~${period.to}`);
  const open = useReport(() => serviceApi.jobs(token), 'jobs');
  const overdue = open.data ? open.data.filter(PICK.overdue).length : null;

  const csv = () => {
    const name = `service-${view}-${period.from}-to-${period.to}.csv`;
    const group = { labour: ['Labour', data.byLabour], vendor: ['Vendor', data.byVendor] }[view];
    if (group) return downloadCsv(name, [group[0], 'Finished', 'On time', 'With a due date', 'Delays', 'Average days'], group[1].map((r) => [r.name, r.finished, r.onTime, r.withDue, r.delays, r.avgDays === null ? '' : r.avgDays.toFixed(1)]));
    if (view === 'delays') return downloadCsv(name, ['Order', 'Job', 'Client', 'Done by', 'Reason', 'Note', 'Marked on', 'Cleared on'], data.delayed.map((d) => [d.orderNumber, d.description, d.client, d.who, d.reason, d.note, day(d.at), day(d.clearedAt)]));
    return downloadCsv(name, ['Order', 'Job', 'Client', 'Done by', 'Labour', 'Vendor', 'Finished', 'Due', 'On time', 'Days', 'Accepted by'],
      data.jobs.map((j) => [j.orderNumber, j.description, j.client, j.fitter, j.labour, j.vendor, day(j.finishedAt), day(j.due), j.onTime === null ? 'No due date' : j.onTime ? 'Yes' : 'No', j.days === null ? '' : j.days.toFixed(1), j.acceptedBy]));
  };
  const rowsFor = data && { service: data.jobs, compliance: data.jobs, labour: data.byLabour, vendor: data.byVendor, delays: data.delayed }[view];
  const late = data ? data.jobs.filter((j) => j.onTime === false) : [];

  return (
    <div className="space-y-6">
      <PeriodBar onChange={setPeriod}>
        <button type="button" onClick={csv} disabled={!rowsFor?.length} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-50">
          <Download className="h-4 w-4" aria-hidden="true" />Download CSV
        </button>
      </PeriodBar>

      {error ? <LoadError message={error} onRetry={retry} /> : !data ? <Skeleton rows={3} /> : (
        <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Finished" value={data.finished} note={`Average ${data.avgDays === null ? 'time not known' : days(data.avgDays).toLowerCase()}`} />
            <Stat label="On time" value={pct(data.onTime, data.withDue)} bad={data.withDue > 0 && data.onTime / data.withDue < 0.8} note={data.withDue ? `${data.onTime} of ${data.withDue} finished jobs with a due date` : 'No finished jobs with a due date'} />
            <Stat label="Delays marked" value={data.delays} bad={data.delays > 0} note="In this period" to={`${BASE}/reports/delays`} />
            <Stat label="Overdue now" value={overdue === null ? '–' : overdue} bad={overdue > 0} note={open.error ? 'Could not load' : 'Open jobs past their date'} to={`${BASE}/overdue`} />
          </div>

          {data.imported > 0 && <p className="text-sm text-paper-600">{data.imported} {data.imported === 1 ? 'job' : 'jobs'} from an imported order sheet {data.imported === 1 ? 'is' : 'are'} not counted here, because the service work was not recorded in the CRM.</p>}

          {view === 'service' && <People title="By person" who="Person" rows={data.byFitter} empty="No finished jobs with a person assigned" text="Jobs done only by labour or a vendor are in their own reports." />}
          {view === 'labour' && <People title="By labour" who="Labour" rows={data.byLabour} empty="No finished jobs with labour booked" text="Labour appear here when they are picked while booking a visit." />}
          {view === 'vendor' && <People title="By vendor" who="Vendor" rows={data.byVendor} empty="No finished jobs with a vendor booked" text="Vendors appear here when they are picked while booking a visit." />}
          {(view === 'labour' || view === 'vendor') && <p className="text-xs text-paper-500">A job done by two people counts once for each of them.</p>}
          {view === 'service' && <Rows key={`s${period.from}${period.to}`} title="Finished jobs" items={data.jobs} render={jobRow} empty="No jobs finished in this period" />}
          {view === 'compliance' && <Rows key={`c${period.from}${period.to}`} title="Finished late" items={late} render={jobRow} empty="No jobs finished late in this period" />}
          {view === 'delays' && (
            <>
              <Card title="Reasons">
                {data.reasons.length === 0 ? <Empty icon={Check} title="No delays marked in this period" /> : (
                  <ul className="space-y-3">
                    {data.reasons.map((r) => (
                      <li key={r.reason}>
                        <div className="mb-1 flex justify-between text-sm"><span className="text-ink-900">{r.reason}</span><span className="tabular-nums text-paper-600">{r.count} ({pct(r.count, data.delays)})</span></div>
                        <div className="h-2 rounded-full bg-paper-100"><div className="h-2 rounded-full bg-ink-600" style={{ width: `${(r.count / data.reasons[0].count) * 100}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              {data.delayed.length > 0 && <Rows key={`d${period.from}${period.to}`} title="Delayed jobs" items={data.delayed} render={delayRow} empty="" />}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function ServiceReports() {
  const { user } = useAuth();
  const view = useParams()['*'];
  if (!VIEWS[view]) return <Navigate to={`${BASE}/reports/service`} replace />;
  const [, title, subtitle] = VIEWS[view];
  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={subtitle} />
      <nav aria-label="Service reports" className="-mx-4 flex gap-1 overflow-x-auto border-b border-paper-200 px-4 sm:mx-0 sm:px-0">
        {Object.entries(VIEWS).map(([k, [label]]) => (
          <NavLink key={k} to={`${BASE}/reports/${k}`} className={({ isActive }) => `shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${isActive ? 'border-ink-700 text-ink-950' : 'border-transparent text-paper-600 hover:text-ink-900'}`}>{label}</NavLink>
        ))}
      </nav>
      <Report view={view} token={user?.token} />
    </div>
  );
}
