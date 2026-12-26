import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import DatePicker from '../../components/ui/DatePicker';
import { visitApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { todayKey } from '../attendance/attendanceFormat';
import { dayValue } from '../../utils/customer';
import { phoneDigits } from './visitFormat';

const INPUT = 'h-11 w-full rounded-xl border border-paper-300 bg-white px-3 text-sm text-ink-950 outline-none focus:border-ink-500 focus:ring-2 focus:ring-ink-100';
const Field = ({ label, children, className = '' }) => (
  <label className={`block min-w-0 ${className}`}><span className="mb-1 block text-xs font-semibold text-paper-600">{label}</span>{children}</label>
);

/** Turns a visit into a prospect. What was typed on the visit is already filled in. */
export default function MakeProspectDialog({ visit, onClose, onDone }) {
  const { user } = useAuth();
  const [form, setForm] = useState(() => {
    const next = visit.followUpDate ? dayValue(visit.followUpDate) : '';
    return {
      name: visit.contact, company: visit.business === visit.contact ? '' : visit.business, phone: phoneDigits(visit.phone),
      service: visit.purpose, priority: 'Warm', nextFollowUpDate: next >= todayKey() ? next : '', notes: visit.remark,
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!/^[6-9]\d{9}$/.test(form.phone)) { setError('Enter the 10-digit mobile number.'); return; }
    setBusy(true); setError('');
    try {
      const res = await visitApi.makeProspect(visit.id, form, user?.token);
      onDone(res.data);
    } catch (err) {
      setError(err.message || 'The prospect was not saved. Try again.');
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Make this visit a prospect">
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-paper-600">The place and visit notes go with it. If this number is already a prospect, the visit is added to that one.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Contact person"><input required maxLength={200} value={form.name} onChange={set('name')} className={INPUT} /></Field>
          <Field label="Business name"><input maxLength={200} value={form.company} onChange={set('company')} className={INPUT} /></Field>
          <Field label="Mobile number"><input required inputMode="numeric" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))} className={INPUT} /></Field>
          <Field label="What they need"><input maxLength={500} value={form.service} onChange={set('service')} className={INPUT} /></Field>
          <Field label="How likely">
            <select value={form.priority} onChange={set('priority')} className={INPUT}>
              <option>Hot</option><option>Warm</option><option>Cold</option><option>Expected in next month</option>
            </select>
          </Field>
          <div className="min-w-0"><span className="mb-1 block text-xs font-semibold text-paper-600">Next follow-up</span>
            <DatePicker value={form.nextFollowUpDate} onChange={set('nextFollowUpDate')} min={todayKey()} placeholder="Choose a date" className="w-full" /></div>
          <Field label="Notes" className="sm:col-span-2"><textarea rows={3} maxLength={2000} value={form.notes} onChange={set('notes')} className={`${INPUT} h-auto py-2`} /></Field>
        </div>
        {error && <p role="alert" className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="h-11 rounded-xl px-5 text-sm font-semibold text-ink-800 ring-1 ring-paper-200 hover:bg-paper-50">Cancel</button>
          <button type="submit" disabled={busy} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ink-700 px-5 text-sm font-semibold text-white hover:bg-ink-800 disabled:opacity-60"><UserPlus className="h-4 w-4" aria-hidden />{busy ? 'Saving' : 'Make prospect'}</button>
        </div>
      </form>
    </Modal>
  );
}
