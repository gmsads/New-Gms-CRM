import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { IndianRupee, Search, Briefcase, Wallet, AlertCircle, Users, Landmark } from 'lucide-react';
import api from '../../../../services/api';
import { useAuth } from '../../../../context/AuthContext';
import { FigureStrip } from '../../../../components/ui/viz';
import { SkeletonLoader } from '../../../../components/ui/ResponsiveComponents';
import { FormError, RecordPaymentModal } from '../../../finance/components/money';
import { inr, fmtDate, inputCls, btnPrimary, btnQuiet, PAY_ROLES } from '../../../finance/components/moneyUtils';

/*
 * Vendor payments: what each vendor has been given, paid and is still owed,
 * plus the latest payments. Click a vendor to open their ledger.
 */
export default function VendorPayments() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canPay = PAY_ROLES.includes(user.role);

  const [state, setState] = useState({ loading: true, error: '', vendors: [], balances: { rows: [], totals: {} }, payments: [] });
  const [search, setSearch] = useState('');
  const [view, setView] = useState('owed'); // owed | all
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ven, bal, pay] = await Promise.all([
        api.get('/vendors?limit=500', user.token),
        api.get('/vendors/balances', user.token),
        api.get('/vendors/payments?sort=-paidDate,-createdAt&limit=15', user.token),
      ]);
      setState({ loading: false, error: '', vendors: ven.data?.vendors || [], balances: bal.data || { rows: [], totals: {} }, payments: pay.data?.payments || [] });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message || 'Could not load vendor payments.' }));
    }
  }, [user.token]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const bal = new Map(state.balances.rows.map((r) => [String(r.vendor), r]));
    return state.vendors.map((v) => {
      const b = bal.get(String(v._id)) || { workGiven: 0, paid: 0, owed: 0, jobs: 0, lastPaidAt: null };
      return { ...b, _id: v._id, name: v.name, category: v.category?.name || '', contact: v.contactNumber };
    })
      .filter((r) => (view === 'owed' ? r.owed > 0 : true))
      .filter((r) => !search || r.name.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name));
  }, [state.vendors, state.balances, view, search]);

  if (state.loading) return <SkeletonLoader />;
  const t = state.balances.totals || {};
  const owingCount = state.balances.rows.filter((r) => r.owed > 0).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-paper-900">Vendor payments</h2>
          <p className="mt-1 text-sm text-paper-500">What each vendor has been given, what we've paid, and what's still owed.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/finance/banks" className={btnQuiet}><Landmark className="h-4 w-4" /> Bank accounts</Link>
          {canPay && <button type="button" onClick={() => setPaying(true)} className={btnPrimary}><IndianRupee className="h-4 w-4" /> Record payment</button>}
        </div>
      </header>

      <FormError>{state.error}</FormError>

      <FigureStrip items={[
        { label: 'Work given', value: inr(t.workGiven), note: 'All vendors, all time', icon: Briefcase },
        { label: 'Paid', value: inr(t.paid), icon: Wallet },
        { label: 'Still to pay', value: inr(t.owed), note: 'Across all vendors', icon: AlertCircle },
        { label: 'Vendors owed', value: String(owingCount), note: owingCount ? 'Have money left to pay' : 'Everyone is settled', icon: Users },
      ]} />

      <section className="rounded-2xl border border-paper-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-paper-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-xl bg-paper-100 p-1" role="tablist">
            {[['owed', 'Still to pay'], ['all', 'All vendors']].map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${view === k ? 'bg-white text-ink-700 shadow-sm' : 'text-paper-600 hover:text-paper-900'}`}>{label}</button>
            ))}
          </div>
          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a vendor" className={`${inputCls} pl-9`} aria-label="Find a vendor" />
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-paper-500">
            {view === 'owed' ? 'Nothing is owed to any vendor right now.' : 'No vendors match.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper-50 text-left text-xs text-paper-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Vendor</th>
                  <th className="px-5 py-3 font-medium text-right">Jobs</th>
                  <th className="px-5 py-3 font-medium text-right">Work given</th>
                  <th className="px-5 py-3 font-medium text-right">Paid</th>
                  <th className="px-5 py-3 font-medium text-right">Still to pay</th>
                  <th className="px-5 py-3 font-medium">Last paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-100">
                {rows.map((r) => (
                  <tr key={r._id} onClick={() => navigate(`/vendors/${r._id}/ledger`)} className="cursor-pointer hover:bg-paper-50">
                    <td className="px-5 py-3">
                      <Link to={`/vendors/${r._id}/ledger`} onClick={(e) => e.stopPropagation()} className="font-medium text-paper-900 hover:text-ink-700">{r.name}</Link>
                      {r.category && <div className="text-xs text-paper-500">{r.category}</div>}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-paper-600">{r.jobs}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-paper-900">{inr(r.workGiven)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-go-700">{inr(r.paid)}</td>
                    <td className={`px-5 py-3 text-right tabular-nums font-semibold ${r.owed > 0 ? 'text-paper-900' : 'text-paper-400'}`}>
                      {r.owed < 0 ? `${inr(-r.owed)} advance` : inr(r.owed)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-paper-600">{r.lastPaidAt ? fmtDate(r.lastPaidAt) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-paper-200 bg-white">
        <div className="border-b border-paper-100 px-5 py-4"><h3 className="font-semibold text-paper-900">Latest payments</h3></div>
        {state.payments.length === 0 ? (
          <p className="p-8 text-center text-sm text-paper-500">No vendor payments recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper-50 text-left text-xs text-paper-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Vendor</th>
                  <th className="px-5 py-3 font-medium">For</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Paid from</th>
                  <th className="px-5 py-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-100">
                {state.payments.map((p) => (
                  <tr key={p._id}>
                    <td className="px-5 py-3 whitespace-nowrap text-paper-600">{fmtDate(p.paidDate || p.createdAt)}</td>
                    <td className="px-5 py-3 font-medium text-paper-900">{p.vendor?.name || 'Removed vendor'}</td>
                    <td className="px-5 py-3 text-paper-600">{p.assignment?.campaignName || 'General payment'}</td>
                    <td className="px-5 py-3 text-paper-600">{p.paymentType}</td>
                    <td className="px-5 py-3 text-paper-600">
                      {p.bankAccount?.name || p.paymentMethod || ''}
                      {p.transactionId && <div className="text-xs text-paper-500">Ref {p.transactionId}</div>}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums font-semibold text-paper-900">{inr(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RecordPaymentModal open={paying} onClose={() => setPaying(false)} onSaved={load} token={user.token} vendors={state.vendors} />
    </div>
  );
}
