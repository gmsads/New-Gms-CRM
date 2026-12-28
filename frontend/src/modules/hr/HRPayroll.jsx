import React, { useMemo, useState } from 'react';
import { DollarSign, RefreshCw, Search, FileText, TrendingUp, PiggyBank } from 'lucide-react';
import useApi from '../../hooks/useApi';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const monthKey = (row) => Number.isInteger(Number(row.year)) && Number.isInteger(Number(row.month)) && Number(row.month) >= 1 && Number(row.month) <= 12
  ? `${row.year}-${String(row.month).padStart(2, '0')}` : '';
const currentMonth = () => {
  const parts = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  return `${parts.find(p => p.type === 'year').value}-${parts.find(p => p.type === 'month').value}`;
};
const value = (n) => typeof n === 'number' && Number.isFinite(n) ? n : 0;
const totalsFor = (rows) => rows.reduce((a, r) => ({
  net: a.net + Math.round(value(r.netPay) * 100),
  incentives: a.incentives + Math.round(value(r.incentives) * 100) + Math.round(value(r.salesCommission) * 100) + Math.round(value(r.bonus) * 100),
  deductions: a.deductions + Math.round(value(r.deductions) * 100),
  generated: a.generated + (['GENERATED', 'EMAILED'].includes(r.status) ? 1 : 0),
}), { net: 0, incentives: 0, deductions: 0, generated: 0 });

const HRPayroll = () => {
  const { data, loading, error, refetch } = useApi('/hr-compensation/payslips');
  const [period, setPeriod] = useState(currentMonth);
  const [search, setSearch] = useState('');
  const rows = Array.isArray(data) ? data : [];
  const monthRows = useMemo(() => rows.filter(r => !period || monthKey(r) === period), [data, period]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthRows.filter(r => !q || [r.employee?.name, r.employee?.role, r.employee?.department].some(v => String(v || '').toLowerCase().includes(q)));
  }, [monthRows, search]);
  const totals = totalsFor(monthRows);
  const incomplete = monthRows.some(r => !Number.isFinite(r.netPay) || !Number.isFinite(r.grossEarnings));
  const cards = [
    { label: 'Recorded Net Pay', amount: money.format(totals.net / 100), icon: DollarSign },
    { label: 'Incentives, Commission & Bonus', amount: money.format(totals.incentives / 100), icon: TrendingUp },
    { label: 'Recorded Deductions', amount: money.format(totals.deductions / 100), icon: PiggyBank },
    { label: 'Payslips Generated', amount: `${totals.generated} / ${monthRows.length}`, icon: FileText }
  ];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Payroll & Compensation</h2>
          <p className="text-muted-foreground text-sm">Review stored payslips. This report does not run payroll or transfer money.</p>
        </div>
        <button onClick={() => refetch()} disabled={loading} className="inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">Payroll month
          <input type="month" value={period} onChange={e => setPeriod(e.target.value)} className="block h-9 rounded-md border bg-background px-3 mt-1" />
        </label>
        <button onClick={() => setPeriod('')} className="h-9 rounded-md border px-3 text-sm">All months</button>
        <button onClick={() => setPeriod(currentMonth())} className="h-9 rounded-md border px-3 text-sm">Current month</button>
      </div>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading payslips…</p> : error || !Array.isArray(data) ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Unable to load payroll records. {error || 'Unexpected server response.'}</p>
      ) : (
        <>
          {incomplete && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">Some stored payslips have missing or invalid totals. Payroll totals are withheld until these records are reviewed.</p>}
          <div className="grid gap-4 sm:grid-cols-4">
            {cards.map(({label, amount, icon: Icon}) => (
              <div key={label} className="rounded-xl border bg-card p-5 shadow-sm">
                <p className="text-sm font-medium text-muted-foreground mb-1 flex items-center gap-2"><Icon className="h-4 w-4" /> {label}</p>
                <h3 className="text-2xl font-bold tabular-nums">{incomplete ? '—' : amount}</h3>
                <p className="text-xs text-muted-foreground mt-2">Stored records for the selected period</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            <div className="p-4 border-b bg-muted/10 flex flex-wrap items-center justify-between gap-4">
              <h3 className="font-semibold text-lg">Employee Salary Breakdown</h3>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <input type="search" aria-label="Search employee" placeholder="Search employee..." value={search} onChange={e => setSearch(e.target.value)} className="h-9 w-64 rounded-md border bg-background pl-9 pr-4 text-sm outline-none" />
              </div>
            </div>
            {filtered.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{monthRows.length ? 'No payslips match your search.' : 'No recorded payslips for this period.'}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs uppercase text-muted-foreground bg-muted/30 border-b">
                    <tr>{['Employee','Period','Basic salary','Other earnings','Deductions','Gross earnings','Net pay','Status'].map((h,i) => <th key={h} className={`px-5 py-3 font-medium ${i < 2 || i === 7 ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filtered.map(r => (
                      <tr key={r._id} className="hover:bg-muted/30">
                        <td className="px-5 py-4"><p className="font-medium">{r.employee?.name || 'Employee unavailable'}</p><p className="text-xs text-muted-foreground">{r.employee?.role || ''}</p></td>
                        <td className="px-5 py-4">{monthKey(r) || '—'}</td>
                        <td className="px-5 py-4 text-right font-mono">{money.format(value(r.basicSalary))}</td>
                        <td className="px-5 py-4 text-right font-mono">{money.format(value(r.allowances) + value(r.incentives) + value(r.salesCommission) + value(r.bonus))}</td>
                        <td className="px-5 py-4 text-right font-mono">{money.format(value(r.deductions))}</td>
                        <td className="px-5 py-4 text-right font-mono">{Number.isFinite(r.grossEarnings) ? money.format(r.grossEarnings) : '—'}</td>
                        <td className="px-5 py-4 text-right font-mono font-bold">{Number.isFinite(r.netPay) ? money.format(r.netPay) : '—'}</td>
                        <td className="px-5 py-4">{r.status || 'Unknown'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="px-4 py-3 text-xs text-muted-foreground border-t">{filtered.length} record(s) shown</p>
          </div>
        </>
      )}
    </div>
  );
};

export default HRPayroll;
