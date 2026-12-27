import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import api from '../../services/api';
import { Chips, LeadSheet, Section } from '../leads/components/LeadSheet';
import { NEEDS, fieldCls } from '../leads/components/leadSheetUtils';

const box = `${fieldCls} mt-1 min-h-11 text-base sm:text-sm`;

/** After calling a number the CRM does not have. The call result is asked next. */
export default function NewLeadForm({ call, phone, token, onSaved, onSkip }) {
  const [form, setForm] = useState({ contactPerson: '', companyName: '', city: '', requirementType: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const put = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async () => {
    if (busy) return;
    if (!form.contactPerson.trim()) { setError('Enter the person’s name.'); return; }
    setBusy(true); setError('');
    try { onSaved((await api.post(`/telecrm/calls/${call.id}/lead`, form, token)).data); } catch (e) {
      if (e.code === 'KNOWN') onSaved(null); else { setError(e.message); setBusy(false); }
    }
  };
  return (
    <LeadSheet title="New number: add as a lead" icon={UserPlus} lead={{ contactPerson: phone }} onClose={onSkip} onSubmit={save} z="z-[72]" footer={(
      <div className="space-y-2">
        {error && <p role="alert" className="text-sm text-stop-700">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onSkip} className="min-h-11 flex-1 rounded-xl border border-paper-200 px-3 text-sm font-medium text-paper-800">Don’t add</button>
          <button type="submit" disabled={busy} className="min-h-11 flex-1 rounded-xl bg-ink-600 px-3 text-sm font-semibold text-white hover:bg-ink-700 disabled:opacity-50">{busy ? 'Saving…' : 'Save and next'}</button>
        </div>
      </div>
    )}>
      <label className="block text-sm font-semibold text-paper-900">Person’s name<input value={form.contactPerson} maxLength={120} autoComplete="off" onChange={put('contactPerson')} className={`${box} font-normal`} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-paper-900">Company (optional)<input value={form.companyName} maxLength={150} autoComplete="off" onChange={put('companyName')} className={`${box} font-normal`} /></label>
        <label className="block text-sm font-semibold text-paper-900">City (optional)<input value={form.city} maxLength={80} autoComplete="off" onChange={put('city')} className={`${box} font-normal`} /></label>
      </div>
      <Section label="What do they need?" hint="Optional"><Chips label="What do they need" options={NEEDS} value={form.requirementType} onChange={(v) => setForm((f) => ({ ...f, requirementType: v }))} /></Section>
    </LeadSheet>
  );
}
