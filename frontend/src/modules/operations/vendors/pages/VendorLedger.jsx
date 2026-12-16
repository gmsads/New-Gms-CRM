import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, IndianRupee, Phone, Pencil, Briefcase, Wallet, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import api from '../../../../services/api';
import { FigureStrip } from '../../../../components/ui/viz';
import { SkeletonLoader } from '../../../../components/ui/ResponsiveComponents';
import { StateChip, PaidBar, FormError, RecordPaymentModal, JobModal } from '../../../finance/components/money';
import { inr, fmtDate, btnPrimary, btnQuiet, PAY_ROLES, JOB_ROLES } from '../../../finance/components/moneyUtils';

/*
 * One vendor's ledger: the work given to them, every payment, and what is still owed.
 * Work given adds to the balance; each payment takes it down.
 */
export default function VendorLedger() {
  const { id } = useParams();
  const { user } = useAuth();
  const canPay = PAY_ROLES.includes(user.role);
  const canJob = JOB_ROLES.includes(user.role);

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(null); // null closed, '' general, jobId
  const [jobModal, setJobModal] = useState(null); // null closed, {} new, job to edit

  const load = useCallback(() => {
    api.get(`/vendors/${id}/ledger`, user.token)
      .then((r) => { setData(r.data); setError(''); })
      .catch((e) => setError(e.message || 'Could not load this ledger.'));
  }, [id, user.token]);
  useEffect(() => { load(); }, [load]);

  if (error && !data) return <FormError>{error}</FormError>;
  if (!data) return <SkeletonLoader />;

  const { vendor, totals, jobs, statement } = data;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Link to="/vendors/payments" className="inline-flex items-center gap-1.5 text-sm text-paper-500 hover:text-paper-900">
            <ArrowLeft className="h-4 w-4" /> Vendor payments
          </Link>
          <h2 className="mt-2 text-2xl font-semibold text-paper-900 truncate">{vendor.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-paper-500">
            {vendor.category && <span>{vendor.category}</span>}
            {vendor.city && <span>{vendor.city}</span>}
            {vendor.contactNumber && <a href={`tel:${vendor.contactNumber}`} className="inline-flex items-center gap-1 hover:text-ink-700"><Phone className="h-3.5 w-3.5" />{vendor.contactNumber}</a>}
            {vendor.gstNumber && <span>GSTIN {vendor.gstNumber}</span>}
            {vendor.paymentTerms && <span>Terms: {vendor.paymentTerms}</span>}
          </p>
        </div>
        <div className="flex gap-2">
          {canJob && <button type="button" onClick={() => setJobModal({})} className={btnQuiet}><Briefcase className="h-4 w-4" /> Give work</button>}
          {canPay && <button type="button" onClick={() => setPaying('')} className={btnPrimary}><IndianRupee className="h-4 w-4" /> Record payment</button>}
        </div>
      </header>

      <FigureStrip items={[
        { label: 'Work given', value: inr(totals.workGiven), note: `${totals.jobs} ${totals.jobs === 1 ? 'job' : 'jobs'}`, icon: Briefcase },
        { label: 'Paid', value: inr(totals.paid), note: totals.unlinkedPaid ? `${inr(totals.unlinkedPaid)} not tied to a job` : 'All tied to jobs', icon: Wallet },
        { label: totals.owed < 0 ? 'Paid in advance' : 'Still to pay', value: inr(Math.abs(totals.owed)), note: totals.owed > 0 ? 'We owe the vendor' : totals.owed < 0 ? 'Vendor owes us work' : 'All settled', icon: totals.owed > 0 ? AlertCircle : CheckCircle2 },
        { label: 'Unpaid jobs', value: String(totals.openJobs), note: totals.openJobs ? 'With money left to pay' : 'None', icon: Briefcase },
      ]} />

      <section className="rounded-2xl border border-paper-200 bg-white">
        <div className="flex items-center justify-between border-b border-paper-100 px-5 py-4">
          <h3 className="font-semibold text-paper-900">Work given</h3>
          <span className="text-sm text-paper-500">{jobs.length} {jobs.length === 1 ? 'job' : 'jobs'}</span>
        </div>
        {jobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-paper-500">
            No work given to {vendor.name} yet.
            {canJob && <> <button type="button" onClick={() => setJobModal({})} className="font-semibold text-ink-700 hover:underline">Give work</button> to start their ledger.</>}
          </div>
        ) : (
          <ul className="divide-y divide-paper-100">
            {jobs.map((j) => (
              <li key={j._id} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-medium ${j.status === 'Cancelled' ? 'text-paper-400 line-through' : 'text-paper-900'}`}>{j.title}</span>
                    {j.status === 'Cancelled' ? <span className="text-xs text-paper-500">Cancelled</span> : <StateChip state={j.state} />}
                  </div>
                  <p className="mt-0.5 text-xs text-paper-500">
                    {[j.workType, fmtDate(j.date), j.clientName, j.order && `Order ${j.order.orderNumber}`].filter(Boolean).join('  ·  ')}
                  </p>
                  {j.agreed > 0 && (
                    <div className="mt-2 flex items-center gap-3">
                      <div className="w-40 max-w-full"><PaidBar paid={j.paid} agreed={j.agreed} /></div>
                      <span className="text-xs text-paper-600 tabular-nums">{inr(j.paid)} of {inr(j.agreed)} paid</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3 sm:justify-end">
                  <div className="text-right">
                    <div className="text-xs text-paper-500">Left to pay</div>
                    <div className={`font-semibold tabular-nums ${j.left > 0 ? 'text-paper-900' : 'text-paper-400'}`}>{inr(Math.max(0, j.left))}</div>
                  </div>
                  {canJob && <button type="button" onClick={() => setJobModal(j)} aria-label={`Edit ${j.title}`} className="rounded-lg p-2 text-paper-500 hover:bg-paper-100 hover:text-paper-900"><Pencil className="h-4 w-4" /></button>}
                  {canPay && j.left > 0 && j.status !== 'Cancelled' && (
                    <button type="button" onClick={() => setPaying(j._id)} className="rounded-lg bg-ink-50 px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-ink-100">Pay</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-paper-200 bg-white">
        <div className="flex items-center justify-between border-b border-paper-100 px-5 py-4">
          <h3 className="font-semibold text-paper-900">Statement</h3>
          <span className="text-sm text-paper-500">Newest first</span>
        </div>
        {statement.length === 0 ? (
          <p className="p-8 text-center text-sm text-paper-500">Nothing recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper-50 text-left text-xs text-paper-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Entry</th>
                  <th className="px-5 py-3 font-medium">Paid from</th>
                  <th className="px-5 py-3 font-medium text-right">Work given</th>
                  <th className="px-5 py-3 font-medium text-right">Paid</th>
                  <th className="px-5 py-3 font-medium text-right">Still to pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-100">
                {statement.map((l) => (
                  <tr key={`${l.kind}-${l._id}`}>
                    <td className="px-5 py-3 whitespace-nowrap text-paper-600">{fmtDate(l.date)}</td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-paper-900">{l.kind === 'work' ? l.title : `${l.paymentType} payment`}</div>
                      <div className="text-xs text-paper-500">
                        {l.kind === 'work'
                          ? (l.detail || 'Work given')
                          : [l.job ? `For ${l.job.title}` : 'General payment', l.method, l.transactionId && `Ref ${l.transactionId}`, l.notes].filter(Boolean).join('  ·  ')}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-paper-600">{l.bankAccount?.name || ''}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-paper-900">{l.kind === 'work' ? inr(l.amount) : ''}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-go-700">{l.kind === 'payment' ? inr(l.amount) : ''}</td>
                    <td className="px-5 py-3 text-right tabular-nums font-medium text-paper-900">{inr(l.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RecordPaymentModal open={paying !== null} onClose={() => setPaying(null)} onSaved={load} token={user.token}
        vendor={vendor} jobs={jobs} initialJob={paying || ''} />
      <JobModal open={jobModal !== null} onClose={() => setJobModal(null)} onSaved={load} token={user.token}
        vendor={vendor} job={jobModal?._id ? jobModal : null} />
    </div>
  );
}
