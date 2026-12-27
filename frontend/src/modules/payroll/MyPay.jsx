import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, Download } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCompanyProfile } from '../../context/CompanyProfileContext';
import Modal from '../../components/ui/Modal';
import { FormError } from '../finance/components/money';
import { btnPrimary } from '../finance/components/moneyUtils';
import { Chip, DayCalendar, Empty, PayLines } from './parts';
import { downloadPayslip } from './payslipPdf';
import { niceDay, rs } from './payFormat';

function Payslip({ id, token, onClose }) {
  const { profile } = useCompanyProfile();
  const [p, setP] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/payroll/payslips/${id}`, token).then((r) => setP(r.data)).catch((e) => setErr(e.message || 'Could not open it.')); }, [id, token]);
  const save = async () => { setBusy(true); setErr(''); try { await downloadPayslip(p, profile); } catch { setErr('Could not make the PDF. Please try again.'); } setBusy(false); };
  return (
    <Modal open onClose={onClose} title={p ? `Payslip, ${p.label}` : 'Payslip'} size="lg">
      {p && (
        <div className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <section aria-label="Pay"><PayLines p={p} /><p className="mt-2 text-xs text-paper-600">Paid for {p.paidDays} of {p.basis} days. One day is {rs(p.perDay)}.{p.lateDays ? ` Late on ${p.lateDays} ${p.lateDays === 1 ? 'day' : 'days'}.` : ''}</p></section>
            <section aria-label="Days"><DayCalendar days={p.days} /></section>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-paper-200 pt-4"><p className="text-sm text-paper-700">{p.paidOn ? `Paid on ${niceDay(p.paidOn)}, ${p.method}` : 'Not paid yet'}. Something wrong? Talk to HR.</p><button type="button" className={btnPrimary} disabled={busy} onClick={save}><Download className="h-4 w-4" aria-hidden="true" />{busy ? 'Making…' : 'Download PDF'}</button></div>
        </div>
      )}
      <FormError>{err}</FormError>
      {!p && !err && <p className="text-sm text-paper-600">Loading…</p>}
    </Modal>
  );
}

/** Everyone's own payslips and advances. Never anyone else's. */
export default function MyPay() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [params, setParams] = useSearchParams();
  useEffect(() => { api.get('/payroll/me', user?.token).then((r) => setD(r.data)).catch((e) => setErr(e.message || 'Could not load.')); }, [user?.token]);
  const open = params.get('slip');
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 pb-10">
      <h1 className="font-display text-2xl font-bold text-ink-950 sm:text-3xl">My payslips</h1>
      <FormError>{err}</FormError>
      {!d && !err && <Empty>Loading…</Empty>}
      {d && (d.payslips.length === 0 ? <Empty>No payslips yet. One appears here each month when your salary is approved.</Empty> : (
        <ul aria-label="Payslips" className="divide-y divide-paper-100 overflow-hidden rounded-3xl bg-white ring-1 ring-paper-200">
          {d.payslips.map((p) => (
            <li key={p.id}><button type="button" onClick={() => setParams({ slip: p.id })} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper-50 sm:px-5"><span className="min-w-0 flex-1"><span className="block font-semibold text-ink-950">{p.label}</span><span className="block text-sm text-paper-600">{p.paidOn ? `Paid on ${niceDay(p.paidOn)}` : 'Approved, not paid yet'}</span></span><span className="text-lg font-semibold tabular-nums text-ink-950">{rs(p.net)}</span><ChevronRight className="h-5 w-5 text-paper-400" aria-hidden="true" /></button></li>
          ))}
        </ul>
      ))}
      {d?.advances.length > 0 && (
        <section aria-label="My advances" className="rounded-3xl bg-white p-5 ring-1 ring-paper-200">
          <h2 className="font-semibold text-ink-950">My advances</h2>
          <ul className="mt-2 space-y-2 text-sm text-paper-800">{d.advances.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2"><span>{rs(a.amount)} on {niceDay(a.givenAt)}, {rs(a.monthly)} a month</span><Chip tone={a.balance ? 'gold' : 'go'}>{a.balance ? `${rs(a.balance)} left` : 'Paid back'}</Chip></li>)}</ul>
        </section>
      )}
      {open && <Payslip id={open} token={user?.token} onClose={() => setParams({})} />}
    </div>
  );
}
