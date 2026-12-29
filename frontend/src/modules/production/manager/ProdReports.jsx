import { useState } from 'react';
import { Download, BarChart2, Check, Minus, AlertTriangle } from 'lucide-react';
import { productionApi } from '../../../services/api';
import useReport from '../../design/reports/useReport';
import { Card, Empty, LoadError, Skeleton } from '../../design/reports/ReportKit';
import { downloadCsv } from '../../design/reports/designFormat';
import { hoursText } from './prodFormat';
import DateRangeFields from '../../../components/ui/DateRangeFields';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function range(key) {
  const now = new Date();
  if (key === 'last-month') return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (key === '7') return { from: ymd(new Date(now.getTime() - 6 * 864e5)), to: ymd(now) };
  if (key === '30') return { from: ymd(new Date(now.getTime() - 29 * 864e5)), to: ymd(now) };
  return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
}
const RANGES = [['month', 'This month'], ['last-month', 'Last month'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['custom', 'Pick dates']];
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function Stat({ label, value, note, tone = 'text-ink-950' }) {
  return (
    <div className="rounded-2xl border border-paper-200 bg-white p-4 sm:p-5">
      <p className="text-sm text-paper-600">{label}</p>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
      {note && <p className="mt-1 text-xs text-paper-500">{note}</p>}
    </div>
  );
}

/** How production did over a period: jobs finished, on time, redos, and each printer. */
export default function ProdReports({ token }) {
  const [key, setKey] = useState('month');
  const [custom, setCustom] = useState(() => range('month'));
  const params = key === 'custom' && custom.from && custom.to ? custom : range(key === 'custom' ? 'month' : key);
  const { data, loading, error, retry } = useReport(() => productionApi.reports(params, token), `${params.from}~${params.to}`);

  const csv = () => downloadCsv(`production-${params.from}-to-${params.to}.csv`,
    ['Order', 'Job', 'Client', 'Printer', 'Finished', 'Due', 'On time', 'Hours', 'Redos'],
    (data?.jobs || []).map((j) => [j.orderNumber, j.description, j.client, j.exec, new Date(j.finishedAt).toLocaleString('en-IN'), j.due ? day(j.due) : '', j.onTime === null ? 'No due date' : j.onTime ? 'Yes' : 'No', j.hours === null ? '' : j.hours.toFixed(1), j.reworks]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="radiogroup" aria-label="Period">
          {RANGES.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={key === k} onClick={() => setKey(k)}
              className={`h-10 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-sm font-semibold ${key === k ? 'bg-ink-700 text-white' : 'bg-white text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50'}`}>{label}</button>
          ))}
        </div>
        {key === 'custom' && <DateRangeFields from={custom.from} to={custom.to} onChange={setCustom} className="w-full sm:w-[320px]" fieldClassName="!rounded-xl" />}
        <button type="button" onClick={csv} disabled={!data?.jobs?.length} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50 disabled:opacity-50">
          <Download className="h-4 w-4" aria-hidden="true" />Download CSV
        </button>
      </div>

      {error ? <LoadError message={error} onRetry={retry} /> : !data ? <Skeleton rows={3} /> : (
        <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Finished" value={data.finished} note={`${data.started} started in this period`} />
            <Stat label="On time" value={pct(data.onTime, data.withDue)} note={data.withDue ? `${data.onTime} of ${data.withDue} with a due date` : data.finished ? 'No due dates on these jobs' : 'Nothing finished yet'} tone={data.withDue && data.onTime / data.withDue < 0.8 ? 'text-stop-700' : 'text-ink-950'} />
            <Stat label="Redos" value={data.reworks} note="Sent back at quality check" tone={data.reworks ? 'text-stop-700' : 'text-ink-950'} />
            <Stat label="Average time" value={hoursText(data.avgHours)} note="From start of printing to passing the check" />
          </div>

          {data.imported > 0 && <p className="text-sm text-paper-600">{data.imported} {data.imported === 1 ? 'job' : 'jobs'} from an imported order sheet {data.imported === 1 ? 'is' : 'are'} not counted here, because {data.imported === 1 ? 'it was' : 'they were'} not printed through the CRM.</p>}

          <Card title="By printer">
            {data.byExec.length === 0 ? <Empty icon={BarChart2} title="No finished jobs in this period" /> : (
              <div className="-mx-5 overflow-x-auto">
                <table data-keep-table className="w-full min-w-[32rem] text-left text-sm">
                  <thead className="text-xs text-paper-500"><tr>
                    <th scope="col" className="px-5 py-2 font-semibold">Printer</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Finished</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">On time</th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">Redos</th>
                    <th scope="col" className="px-5 py-2 text-right font-semibold">Average time</th>
                  </tr></thead>
                  <tbody className="divide-y divide-paper-100">
                    {data.byExec.map((e) => (
                      <tr key={e.name}>
                        <td className="px-5 py-2.5 font-semibold text-ink-950">{e.name}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{e.finished}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{pct(e.onTime, e.withDue)}</td>
                        <td className={`px-3 py-2.5 text-right tabular-nums ${e.reworks ? 'font-semibold text-stop-700' : ''}`}>{e.reworks}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums">{hoursText(e.avgHours)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Finished jobs" aside={data.jobs.length ? `${data.jobs.length}` : null}>
            {data.jobs.length === 0 ? <Empty icon={Check} title="No jobs finished in this period" /> : (
              <ul className="-mx-5 divide-y divide-paper-100">
                {data.jobs.map((j, i) => (
                  <li key={j.orderNumber + i} className="flex items-start gap-3 px-5 py-3">
                    {j.onTime === null ? <Minus className="mt-0.5 h-4 w-4 shrink-0 text-paper-400" aria-label="No due date" /> : j.onTime ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-go-600" aria-label="On time" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-stop-600" aria-label="Late" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink-950">{j.description}</p>
                      <p className="truncate text-xs text-paper-500">{j.client}, {j.exec}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs">
                      <p className="text-ink-900">{day(j.finishedAt)}</p>
                      <p className={j.onTime === false ? 'font-semibold text-stop-700' : 'text-paper-500'}>{j.onTime !== false ? hoursText(j.hours) : `Due ${j.due ? day(j.due) : ''}`}</p>
                      {j.reworks > 0 && <p className="text-stop-700">{j.reworks} redo{j.reworks === 1 ? '' : 's'}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
