import DateInput from '../../../components/ui/DateInput';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api';
import Modal from '../../../components/ui/Modal';
import { inr, todayISO, maskAcc, inputCls, btnPrimary, btnQuiet, useBankAccounts } from './moneyUtils';

/* Shared pieces for bank accounts, vendor payments and the vendor ledger. */

export const Field = ({ label, hint, children, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="block text-sm font-medium text-paper-700 mb-1.5">{label}</span>
    {children}
    {hint && <span className="block text-xs text-paper-500 mt-1">{hint}</span>}
  </label>
);

export const FormError = ({ children }) => (children
  ? <p role="alert" className="rounded-xl border border-stop-200 bg-stop-50 px-3 py-2 text-sm text-stop-700">{children}</p>
  : null);

/** Segmented choice: a row of buttons acting as radio options. */
export const Segmented = ({ options, value, onChange, disabled = [] }) => (
  <div role="radiogroup" className="grid gap-1 rounded-xl bg-paper-100 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map((o) => {
      const off = disabled.includes(o);
      const on = value === o;
      return (
        <button key={o} type="button" role="radio" aria-checked={on} disabled={off} onClick={() => onChange(o)}
          className={`rounded-lg px-2 py-2 text-sm font-medium transition-colors ${on ? 'bg-white text-ink-700 shadow-sm' : 'text-paper-600 hover:text-paper-900'} ${off ? 'opacity-40 cursor-not-allowed' : ''}`}>
          {o}
        </button>
      );
    })}
  </div>
);

const STATE_STYLE = {
  'Paid': 'bg-go-50 text-go-700 border-go-200',
  'Part paid': 'bg-gold-50 text-gold-700 border-gold-200',
  'Not paid': 'bg-stop-50 text-stop-700 border-stop-200',
  'Overpaid': 'bg-ink-50 text-ink-700 border-ink-200',
  'No amount': 'bg-paper-50 text-paper-600 border-paper-200',
};
export const StateChip = ({ state }) => (
  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATE_STYLE[state] || STATE_STYLE['No amount']}`}>{state}</span>
);

/** Thin bar: how much of a job's agreed amount has been paid. */
export const PaidBar = ({ paid, agreed }) => {
  const pct = agreed > 0 ? Math.min(100, Math.round((paid / agreed) * 100)) : 0;
  return (
    <div className="h-1.5 w-full rounded-full bg-paper-100 overflow-hidden" aria-hidden="true">
      <div className={`h-full rounded-full ${pct >= 100 ? 'bg-go-500' : 'bg-gold-500'}`} style={{ width: `${pct}%` }} />
    </div>
  );
};

const TYPES = ['Advance', 'Partial', 'Full', 'Other'];
const METHODS = ['Bank Transfer', 'UPI', 'Cheque', 'Other'];

/**
 * Record a payment to a vendor.
 * Pass `vendor` to fix the vendor (ledger page) or `vendors` to let the user pick.
 * `jobs` (optional) are the vendor's jobs from the ledger; otherwise they are loaded.
 */
export function RecordPaymentModal({ open, onClose, onSaved, token, vendor, vendors = [], jobs: jobsProp, initialJob = '' }) {
  const accounts = useBankAccounts(token, open);
  const active = useMemo(() => (accounts || []).filter((a) => a.isActive), [accounts]);

  const blank = () => ({ vendor: vendor?._id || '', assignment: initialJob, paymentType: initialJob ? 'Partial' : 'Advance', amount: '', paidDate: todayISO(), bankAccount: '', paymentMethod: 'Bank Transfer', transactionId: '', notes: '' });
  const [form, setForm] = useState(blank);
  const [loaded, setLoaded] = useState({ vendor: null, jobs: [] });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Fresh form each time the dialog opens
  const [openKey, setOpenKey] = useState(0);
  if (open && openKey === 0) { setOpenKey(1); setForm(blank()); setError(''); }
  if (!open && openKey !== 0) setOpenKey(0);

  const vendorId = form.vendor;
  useEffect(() => {
    if (!open || jobsProp || !vendorId) return undefined;
    let live = true;
    api.get(`/vendors/${vendorId}/ledger`, token)
      .then((r) => live && setLoaded({ vendor: vendorId, jobs: r.data?.jobs || [] }))
      .catch(() => live && setLoaded({ vendor: vendorId, jobs: [] }));
    return () => { live = false; };
  }, [open, jobsProp, vendorId, token]);

  const jobs = jobsProp || (loaded.vendor === vendorId ? loaded.jobs : []);
  const openJobs = jobs.filter((j) => j.status !== 'Cancelled' && (j.left > 0 || j.agreed === 0 || j._id === form.assignment));
  const job = jobs.find((j) => j._id === form.assignment);
  const account = active.find((a) => a._id === form.bankAccount);
  const isCash = account?.type === 'Cash';

  const set = (patch) => setForm((f) => {
    const next = { ...f, ...patch };
    if ('vendor' in patch) next.assignment = '';
    if (!next.assignment && next.paymentType === 'Full') next.paymentType = 'Partial';
    const j = jobs.find((x) => x._id === next.assignment);
    if (next.paymentType === 'Full' && j && j.agreed > 0) next.amount = String(Math.max(0, j.left));
    return next;
  });

  const amt = Number(form.amount) || 0;
  const leftAfter = job && job.agreed > 0 ? job.left - amt : null;
  const over = leftAfter !== null && leftAfter < 0;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.vendor) return setError('Pick a vendor.');
    if (!form.bankAccount) return setError('Pick the account the money was paid from.');
    if (amt <= 0) return setError('Enter an amount above zero.');
    if (over) return setError(`Only ${inr(job.left)} is left on this job. Raise the job's agreed amount first if there is extra work.`);
    setSaving(true);
    try {
      await api.post('/vendors/payments', {
        ...form,
        amount: amt,
        assignment: form.assignment || null,
        paymentMethod: isCash ? 'Cash' : form.paymentMethod,
      }, token);
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || 'The payment was not saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={vendor ? `Record payment to ${vendor.name}` : 'Record vendor payment'} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {!vendor && (
          <Field label="Vendor">
            <select className={inputCls} value={form.vendor} onChange={(e) => set({ vendor: e.target.value })} required>
              <option value="">Pick a vendor</option>
              {vendors.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}
            </select>
          </Field>
        )}

        <Field label="For which work" hint={form.vendor && openJobs.length === 0 ? 'This vendor has no unpaid work. Give work from their ledger, or record this as a general payment.' : null}>
          <select className={inputCls} value={form.assignment} onChange={(e) => set({ assignment: e.target.value })} disabled={!form.vendor}>
            <option value="">General payment (no specific work)</option>
            {openJobs.map((j) => (
              <option key={j._id} value={j._id}>
                {j.title}{j.agreed > 0 ? ` (${inr(j.left)} left of ${inr(j.agreed)})` : ''}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Payment type">
          <Segmented options={TYPES} value={form.paymentType} onChange={(t) => set({ paymentType: t })} disabled={job && job.agreed > 0 ? [] : ['Full']} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)">
            <input className={inputCls} type="number" inputMode="decimal" min="1" step="0.01" required value={form.amount}
              readOnly={form.paymentType === 'Full' && !!job} onChange={(e) => set({ amount: e.target.value })} />
          </Field>
          <Field label="Paid on">
            <DateInput className={inputCls} max={todayISO()} required value={form.paidDate} onChange={(e) => set({ paidDate: e.target.value })} />
          </Field>
        </div>
        {leftAfter !== null && amt > 0 && (
          <p className={`text-sm ${over ? 'text-stop-700' : 'text-paper-600'}`}>
            {over ? `That's ${inr(-leftAfter)} more than what's left on this work.`
              : leftAfter === 0 ? 'This clears the work in full.'
                : `${inr(leftAfter)} will still be left on this work.`}
          </p>
        )}

        <Field label="Paid from">
          {accounts && active.length === 0 ? (
            <p className="rounded-xl border border-gold-200 bg-gold-50 px-3 py-2.5 text-sm text-gold-800">
              No bank accounts yet. <Link to="/finance/banks" className="font-semibold underline">Add your bank accounts</Link> first.
            </p>
          ) : (
            <select className={inputCls} value={form.bankAccount} onChange={(e) => set({ bankAccount: e.target.value })} required>
              <option value="">Pick an account</option>
              {active.map((a) => <option key={a._id} value={a._id}>{a.name}{a.accountNumber ? ` (${maskAcc(a.accountNumber)})` : ''}</option>)}
            </select>
          )}
        </Field>

        {!isCash && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Method">
              <select className={inputCls} value={form.paymentMethod} onChange={(e) => set({ paymentMethod: e.target.value })}>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="UTR / cheque no.">
              <input className={inputCls} value={form.transactionId} onChange={(e) => set({ transactionId: e.target.value })} />
            </Field>
          </div>
        )}

        <Field label="Note (optional)">
          <input className={inputCls} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="For example: balance after site inspection" />
        </Field>

        <FormError>{error}</FormError>
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className={`${btnQuiet} flex-1`}>Cancel</button>
          <button type="submit" disabled={saving} className={`${btnPrimary} flex-1`}>{saving ? 'Saving…' : 'Record payment'}</button>
        </div>
      </form>
    </Modal>
  );
}

const WORK_TYPES = ['Printing', 'Installation', 'Service', 'Transport', 'Fabrication', 'Other'];

/** Give work to a vendor, or edit a job (pass `job`). */
export function JobModal({ open, onClose, onSaved, token, vendor, job }) {
  const blank = () => (job
    ? { title: job.title, workType: job.workType || 'Other', agreed: String(job.agreed), date: (job.date || '').slice(0, 10), clientName: job.clientName || '', notes: job.notes || '', status: job.status }
    : { title: '', workType: 'Printing', agreed: '', date: todayISO(), clientName: '', notes: '', status: 'Assigned' });
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [openKey, setOpenKey] = useState(0);
  if (open && openKey === 0) { setOpenKey(1); setForm(blank()); setError(''); }
  if (!open && openKey !== 0) setOpenKey(0);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (job) {
        await api.patch(`/vendors/jobs/${job._id}`, { title: form.title, workType: form.workType, agreed: Number(form.agreed) || 0, notes: form.notes, status: form.status }, token);
      } else {
        await api.post(`/vendors/${vendor._id}/jobs`, { ...form, agreed: Number(form.agreed) || 0 }, token);
      }
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || 'The work was not saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={job ? 'Edit work' : `Give work to ${vendor?.name || 'vendor'}`} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Work">
          <input className={inputCls} required value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Flex printing for Spice Route Cafe" />
        </Field>
        <Field label="Type of work">
          <select className={inputCls} value={form.workType} onChange={(e) => set({ workType: e.target.value })}>
            {WORK_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Agreed amount (₹)" hint="0 if not fixed yet">
            <input className={inputCls} type="number" inputMode="decimal" min="0" step="0.01" required value={form.agreed} onChange={(e) => set({ agreed: e.target.value })} />
          </Field>
          {job ? (
            <Field label="Status">
              <select className={inputCls} value={form.status} onChange={(e) => set({ status: e.target.value })}>
                {['Assigned', 'In Progress', 'Completed', 'Delayed', 'Cancelled'].map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Date given">
              <DateInput className={inputCls} required value={form.date} onChange={(e) => set({ date: e.target.value })} />
            </Field>
          )}
        </div>
        {!job && (
          <Field label="Client (optional)">
            <input className={inputCls} value={form.clientName} onChange={(e) => set({ clientName: e.target.value })} />
          </Field>
        )}
        <Field label="Note (optional)">
          <input className={inputCls} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <FormError>{error}</FormError>
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className={`${btnQuiet} flex-1`}>Cancel</button>
          <button type="submit" disabled={saving} className={`${btnPrimary} flex-1`}>{saving ? 'Saving…' : job ? 'Save changes' : 'Give work'}</button>
        </div>
      </form>
    </Modal>
  );
}
