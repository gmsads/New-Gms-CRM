import { useState } from 'react';
import { Plus } from 'lucide-react';
import PincodePlaces from '../../components/common/PincodePlaces';
import { VENDOR_TYPES, typeInfo, typeOf, approvalOf } from './vendorTypes';
import { Field, Panel, FormFooter, field, quiet } from './bits';

const blank = (type) => ({
  vendorType: type || '', name: '', contactPerson: '', contactNumber: '', alternateNumber: '', whatsappOptIn: false,
  baseLocation: '', city: '', address: '', pincode: '', workingAreas: '', gstNumber: '',
  servicesOffered: [], teamSize: '', baseCost: '', costType: '', paymentTerms: '', notes: '', typeDetails: {},
});
const fromVendor = (v) => {
  const f = blank(typeOf(v));
  Object.keys(f).forEach((k) => { if (v[k] !== undefined && v[k] !== null && k !== 'vendorType') f[k] = v[k]; });
  return { ...f, workingAreas: (v.workingAreas || []).join(', '), baseCost: v.baseCost || '', typeDetails: { ...(v.typeDetails || {}) } };
};

/** Add or change a vendor. The questions follow the kind of vendor picked at the top. */
export default function VendorForm({ vendor, type: startType, direct, onSave, onClose }) {
  const [f, setF] = useState(() => (vendor ? fromVendor(vendor) : blank(startType)));
  const [dirty, setDirty] = useState(false);
  const [other, setOther] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const type = typeInfo(f.vendorType);

  const set = (patch) => { setDirty(true); setF((x) => ({ ...x, ...patch })); };
  const on = (k) => (e) => set({ [k]: e.target.value });
  const setDetail = (k, v) => set({ typeDetails: { ...f.typeDetails, [k]: v } });
  // A different kind asks different questions, so its answers start fresh
  const pickType = (key) => { if (key !== f.vendorType) set({ vendorType: key, servicesOffered: [], typeDetails: {}, costType: '', teamSize: '' }); };
  const toggle = (w) => set({ servicesOffered: f.servicesOffered.includes(w) ? f.servicesOffered.filter((x) => x !== w) : [...f.servicesOffered, w] });
  const addOther = () => {
    const w = other.trim();
    if (w && !f.servicesOffered.some((x) => x.toLowerCase() === w.toLowerCase())) set({ servicesOffered: [...f.servicesOffered, w] });
    setOther('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!type) { setError('Pick the kind of vendor first.'); return; }
    const pending = other.trim();
    const servicesOffered = pending && !f.servicesOffered.includes(pending) ? [...f.servicesOffered, pending] : f.servicesOffered;
    if (!servicesOffered.length) { setError(`${type.workLabel} Pick at least one.`); return; }
    setSaving(true); setError('');
    try {
      await onSave({ ...f, servicesOffered, costType: type.rates.includes(f.costType) ? f.costType : type.rates[0] });
    } catch (err) { setError(err.message); setSaving(false); }
  };

  const resend = vendor && approvalOf(vendor) === 'Rejected' && !direct;
  const label = vendor ? (resend ? 'Send again for approval' : 'Save changes') : direct ? 'Add vendor' : 'Send for approval';
  const work = type ? [...type.work, ...f.servicesOffered.filter((x) => !type.work.includes(x))] : [];

  return (
    <Panel title={vendor ? 'Change vendor' : 'Add vendor'} dirty={dirty} onClose={onClose}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
          {resend && <p className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">Rejected by {vendor.decidedBy?.name || 'the approver'}: {vendor.decisionNote}</p>}
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink-900">Kind of vendor <span className="text-stop-600">*</span></legend>
            <div className="grid grid-cols-3 gap-2">
              {VENDOR_TYPES.map((t) => {
                const picked = f.vendorType === t.key;
                return (
                  <button key={t.key} type="button" aria-pressed={picked} onClick={() => pickType(t.key)} className={`flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-3 text-center text-sm font-semibold ring-1 ${picked ? 'bg-ink-700 text-white ring-ink-700' : 'bg-white text-ink-900 ring-paper-200 hover:bg-paper-50'}`}>
                    <t.Icon className="h-5 w-5" aria-hidden="true" />{t.plural}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-sm text-paper-600">{type ? type.hint : 'Pick one to see the form.'}</p>
          </fieldset>

          {type && (
            <>
              <section className="grid gap-4 sm:grid-cols-2">
                <Field label="Vendor or shop name" required className="sm:col-span-2"><input required value={f.name} onChange={on('name')} maxLength={120} className={field} autoComplete="off" /></Field>
                <Field label="Contact person"><input value={f.contactPerson} onChange={on('contactPerson')} maxLength={80} className={field} autoComplete="off" /></Field>
                <Field label="Mobile number" required><input required type="tel" inputMode="tel" value={f.contactNumber} onChange={on('contactNumber')} maxLength={16} className={field} autoComplete="off" /></Field>
                <label className="flex min-h-[44px] items-center gap-3 text-sm text-ink-900 sm:col-span-2">
                  <input type="checkbox" checked={f.whatsappOptIn} onChange={(e) => set({ whatsappOptIn: e.target.checked })} className="h-5 w-5 shrink-0 accent-ink-700" />Vendor agreed to get work and payment messages on WhatsApp
                </label>
              </section>

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-ink-900">{type.workLabel} <span className="text-stop-600">*</span></legend>
                <div className="flex flex-wrap gap-2">
                  {work.map((w) => {
                    const picked = f.servicesOffered.includes(w);
                    return <button key={w} type="button" aria-pressed={picked} onClick={() => toggle(w)} className={`min-h-[44px] rounded-xl px-3 text-sm ring-1 ${picked ? 'bg-ink-50 font-semibold text-ink-900 ring-ink-500' : 'bg-white text-ink-800 ring-paper-200 hover:bg-paper-50'}`}>{w}</button>;
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <input aria-label="Something else" placeholder="Something else" value={other} onChange={(e) => { setDirty(true); setOther(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOther(); } }} maxLength={60} className={field} />
                  <button type="button" onClick={addOther} disabled={!other.trim()} className={quiet}><Plus className="h-4 w-4" aria-hidden="true" />Add</button>
                </div>
              </fieldset>

              <section className="grid gap-4 sm:grid-cols-2">
                {type.team && <Field label="People in the team" required><input required type="number" inputMode="numeric" min="1" value={f.teamSize} onChange={on('teamSize')} className={field} /></Field>}
                {type.details.map((d) => (
                  <Field key={d.key} label={d.unit && !/days/i.test(d.label) ? `${d.label} (${d.unit})` : d.label} className={d.number ? '' : 'sm:col-span-2'}>
                    <input type={d.number ? 'number' : 'text'} inputMode={d.number ? 'decimal' : undefined} min={d.number ? 0 : undefined} step={d.number ? 'any' : undefined} placeholder={d.placeholder} value={f.typeDetails[d.key] ?? ''} onChange={(e) => setDetail(d.key, e.target.value)} maxLength={200} className={field} />
                  </Field>
                ))}
                <Field label="Rate (₹)"><input type="number" inputMode="decimal" min="0" step="any" value={f.baseCost} onChange={on('baseCost')} className={field} /></Field>
                <Field label="Rate is"><select value={type.rates.includes(f.costType) ? f.costType : type.rates[0]} onChange={on('costType')} className={field}>{type.rates.map((r) => <option key={r}>{r}</option>)}</select></Field>
                <div className="space-y-1 sm:col-span-2">
                  {type.flags.map((x) => (
                    <label key={x.key} className="flex min-h-[44px] items-center gap-3 text-sm text-ink-900">
                      <input type="checkbox" checked={!!f.typeDetails[x.key]} onChange={(e) => setDetail(x.key, e.target.checked)} className="h-5 w-5 shrink-0 accent-ink-700" />{x.label}
                    </label>
                  ))}
                </div>
              </section>

              <section className="grid gap-4 border-t border-paper-200 pt-5 sm:grid-cols-2">
                <Field label="PIN code"><input inputMode="numeric" value={f.pincode} onChange={on('pincode')} maxLength={6} className={field} autoComplete="off" /></Field>
                <PincodePlaces pincode={f.pincode} value={f.baseLocation} onPick={(p) => set({ baseLocation: p.area, city: p.district })} />
                <Field label="Area" required><input required value={f.baseLocation} onChange={on('baseLocation')} maxLength={120} placeholder="e.g. Auto Nagar" className={field} /></Field>
                <Field label="City"><input value={f.city} onChange={on('city')} maxLength={80} className={field} /></Field>
                <Field label="Shop address" className="sm:col-span-2"><input value={f.address} onChange={on('address')} maxLength={300} className={field} /></Field>
                {type.team && <Field label="Areas they work in" hint="Put a comma between areas" className="sm:col-span-2"><input value={f.workingAreas} onChange={on('workingAreas')} className={field} /></Field>}
              </section>

              <section className="grid gap-4 border-t border-paper-200 pt-5 sm:grid-cols-2">
                <Field label="GST number"><input value={f.gstNumber} onChange={(e) => set({ gstNumber: e.target.value.toUpperCase() })} maxLength={15} className={field} autoComplete="off" /></Field>
                <Field label="Second number"><input type="tel" inputMode="tel" value={f.alternateNumber} onChange={on('alternateNumber')} maxLength={16} className={field} autoComplete="off" /></Field>
                <Field label="Payment terms" className="sm:col-span-2"><input value={f.paymentTerms} onChange={on('paymentTerms')} maxLength={120} placeholder="e.g. 50% advance, rest after work" className={field} /></Field>
                <Field label="Note for the approver" className="sm:col-span-2"><textarea value={f.notes} onChange={on('notes')} maxLength={500} rows={3} placeholder="How do you know them? Any past work?" className={`${field} h-auto py-2.5`} /></Field>
              </section>
            </>
          )}
        </div>
        {type && <FormFooter error={error} saving={saving} label={label} note={!direct && 'Your branch head or Admin checks this. You can use the vendor after approval.'} />}
      </form>
    </Panel>
  );
}
