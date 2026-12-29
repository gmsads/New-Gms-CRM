// Vendor overview: counts and charts from the real vendor and job records.
import { Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Truck, BarChart2 } from 'lucide-react';
import api from '../../../../services/api';
import { useAuth } from '../../../../context/AuthContext';
import useReport from '../../../design/reports/useReport';
import { Card, Empty, LoadError, Skeleton } from '../../../design/reports/ReportKit';

const GIVEN = '#2559A7';
const FINISHED = '#23935F';
const monthName = (key, long) => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', long ? { month: 'long', year: 'numeric' } : { month: 'short' });
const inr = (n) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;
const jobs = (n) => `${n} ${n === 1 ? 'job' : 'jobs'}`;

function Stat({ label, value, note, to }) {
  const cls = 'block rounded-2xl border border-paper-200 bg-white p-4 sm:p-5';
  const inner = <><p className="text-sm text-paper-600">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums text-ink-950 sm:text-3xl">{value}</p>{note && <p className="mt-1 text-xs text-paper-500">{note}</p>}</>;
  return to ? <Link to={to} className={`${cls} hover:border-ink-300`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

// Money owed is a separate request, so a role that may not see it still gets the rest of the page.
function OwedCard({ token }) {
  const { data, error } = useReport(() => api.get('/vendors/balances', token), 'owed');
  return <Stat label="Owed to vendors" value={data ? inr(data.totals.owed) : '–'} note={error ? 'Could not load' : 'Agreed amounts not paid yet'} to="/vendors/payments" />;
}

export default function VendorDashboard({ canSeeMoney = false }) {
  const { user } = useAuth();
  const { data, error, retry } = useReport(() => api.get('/vendors/summary', user.token), 'vendor-summary');
  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!data) return <Skeleton rows={3} />;
  const anyJobs = data.monthly.some((m) => m.given || m.finished);
  const most = data.byCategory[0]?.count || 1;

  return (
    <div className="min-w-0 space-y-6">
      <div className={`grid grid-cols-2 gap-3 ${canSeeMoney ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        <Stat label="Active vendors" value={data.vendors} note={data.waiting ? `${data.waiting} more waiting for approval` : 'Approved and active'} to="/vendors/list" />
        <Stat label="Open jobs" value={data.openJobs} note={data.delayedJobs ? `${data.delayedJobs} marked delayed` : 'Given and not finished'} to="/vendors/assignments" />
        <Stat label="Finished this month" value={data.finishedThisMonth} note="Marked completed" />
        {canSeeMoney && <OwedCard token={user.token} />}
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-3">
        <Card title="Jobs in the last 6 months" className="min-w-0 lg:col-span-2">
          {!anyJobs ? <Empty icon={BarChart2} title="No vendor jobs in the last 6 months" text="Jobs appear here when work is given to a vendor." /> : (
            <>
              <div className="h-64 w-full" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthly} margin={{ top: 8, right: 0, left: -24, bottom: 0 }} barGap={2} maxBarSize={24}>
                    <CartesianGrid vertical={false} stroke="#EFF1F6" />
                    <XAxis dataKey="month" tickFormatter={(k) => monthName(k)} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#616880' }} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#616880' }} />
                    <Tooltip cursor={{ fill: '#F5F6FA' }} labelFormatter={(k) => monthName(k, true)} formatter={(v, name) => [jobs(v), name]} contentStyle={{ borderRadius: 12, border: '1px solid #E3E6EE', fontSize: 13 }} itemStyle={{ color: '#171B2B' }} />
                    <Legend itemSorter={null} iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-paper-600">{v}</span>} />
                    <Bar dataKey="given" name="Given" fill={GIVEN} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="finished" name="Finished" fill={FINISHED} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="sr-only">{data.monthly.map((m) => <li key={m.month}>{monthName(m.month, true)}: {m.given} given, {m.finished} finished</li>)}</ul>
            </>
          )}
          {data.undated > 0 && <p className="mt-4 text-xs text-paper-500">{jobs(data.undated)} finished earlier without a finish date, so {data.undated === 1 ? 'it is' : 'they are'} not in the green bars.</p>}
          <p className="mt-2 text-xs text-paper-500">Jobs given from the vendor pages. Vendors booked on a service visit are in Service Reports.</p>
        </Card>

        <Card title="Vendors by category" className="min-w-0">
          {data.byCategory.length === 0 ? <Empty icon={Truck} title="No active vendors yet" /> : (
            <ul className="space-y-3">
              {data.byCategory.map((c, i) => (
                <li key={`${c.name}-${i}`}>
                  <div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate text-ink-900">{c.name}</span><span className="tabular-nums text-paper-600">{c.count}</span></div>
                  <div className="h-2 rounded-full bg-paper-100"><div className="h-2 rounded-full" style={{ width: `${(c.count / most) * 100}%`, background: GIVEN }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
