import { useState } from 'react';
import { VEHICLE_TYPES, VEHICLE_STATUS, approvalOf } from './vendorTypes';
import { Field, Panel, FormFooter, field } from './bits';

/**
 * Add or change a vehicle. `vendors` are the ones it can belong to.
 * Once approved, a service manager can only change the driver and status.
 */
export default function VehicleForm({ vehicle, vendors, direct, onSave, onClose }) {
  const [f, setF] = useState(() => ({
    vehicleNumber: vehicle?.vehicleNumber || '', vehicleType: vehicle?.vehicleType || '', ownership: vehicle?.ownership || 'Own',
    vendor: vehicle?.vendor?._id || '', driverName: vehicle?.driverName || '', driverMobile: vehicle?.driverMobile || '',
    capacity: vehicle?.capacity || '', ratePerDay: vehicle?.ratePerDay || '', status: vehicle?.status || 'Available', notes: vehicle?.notes || '',
  }));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const on = (k) => (e) => { const v = e.target.value; setDirty(true); setF((x) => ({ ...x, [k]: v })); };

  const approved = vehicle && approvalOf(vehicle) === 'Approved';
  const locked = approved && !direct;
  const resend = vehicle && approvalOf(vehicle) === 'Rejected' && !direct;
  const label = vehicle ? (resend ? 'Send again for approval' : 'Save changes') : direct ? 'Add vehicle' : 'Send for approval';

  const submit = async (e) => {
    e.preventDefault();
    if (!locked && !f.vehicleType) { setError('Pick the kind of vehicle.'); return; }
    setSaving(true); setError('');
    try { await onSave(f); } catch (err) { setError(err.message); setSaving(false); }
  };

  return (
    <Panel title={vehicle ? 'Change vehicle' : 'Add vehicle'} dirty={dirty} onClose={onClose}>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          {resend && <p className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">Rejected by {vehicle.decidedBy?.name || 'the approver'}: {vehicle.decisionNote}</p>}
          {locked ? (
            <p className="rounded-xl bg-paper-50 px-3 py-2 text-sm text-ink-900"><b>{vehicle.vehicleNumber}</b> is approved. You can change the driver and status.</p>
          ) : (
            <>
              <Field label="Vehicle number" required><input required value={f.vehicleNumber} onChange={on('vehicleNumber')} maxLength={16} placeholder="AP 39 AB 1234" className={`${field} uppercase placeholder:normal-case`} autoComplete="off" /></Field>
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-ink-900">Kind of vehicle <span className="text-stop-600">*</span></legend>
                <div className="grid grid-cols-3 gap-2">
                  {VEHICLE_TYPES.map((t) => <button key={t} type="button" aria-pressed={f.vehicleType === t} onClick={() => { setDirty(true); setF((x) => ({ ...x, vehicleType: t })); }} className={`min-h-[44px] rounded-xl px-2 text-sm ring-1 ${f.vehicleType === t ? 'bg-ink-700 font-semibold text-white ring-ink-700' : 'bg-white text-ink-800 ring-paper-200 hover:bg-paper-50'}`}>{t}</button>)}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-ink-900">Who owns it?</legend>
                <div className="grid grid-cols-2 gap-2">
                  {[['Own', 'Our company'], ['Vendor', 'A vendor']].map(([k, l]) => <button key={k} type="button" aria-pressed={f.ownership === k} onClick={() => { setDirty(true); setF((x) => ({ ...x, ownership: k })); }} className={`min-h-[44px] rounded-xl px-2 text-sm ring-1 ${f.ownership === k ? 'bg-ink-700 font-semibold text-white ring-ink-700' : 'bg-white text-ink-800 ring-paper-200 hover:bg-paper-50'}`}>{l}</button>)}
                </div>
              </fieldset>
              {f.ownership === 'Vendor' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Vendor" required hint={vendors.length ? undefined : 'Add the vendor first, then the vehicle.'}>
                    <select required value={f.vendor} onChange={on('vendor')} className={field}>
                      <option value="">Pick a vendor</option>
                      {vendors.map((v) => <option key={v._id} value={v._id}>{v.name}{approvalOf(v) === 'Pending' ? ' (waiting for approval)' : ''}</option>)}
                    </select>
                  </Field>
                  <Field label="Rate per day (₹)"><input type="number" inputMode="decimal" min="0" step="any" value={f.ratePerDay} onChange={on('ratePerDay')} className={field} /></Field>
                </div>
              )}
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Driver name"><input value={f.driverName} onChange={on('driverName')} maxLength={80} className={field} autoComplete="off" /></Field>
            <Field label="Driver mobile"><input type="tel" inputMode="tel" value={f.driverMobile} onChange={on('driverMobile')} maxLength={16} className={field} autoComplete="off" /></Field>
            {!locked && <Field label="How much it can carry"><input value={f.capacity} onChange={on('capacity')} maxLength={60} placeholder="e.g. 1.5 ton, 14 ft body" className={field} /></Field>}
            <Field label="Status now"><select value={f.status} onChange={on('status')} className={field}>{VEHICLE_STATUS.map((s) => <option key={s}>{s}</option>)}</select></Field>
          </div>
          {!locked && <Field label="Note"><textarea value={f.notes} onChange={on('notes')} maxLength={500} rows={3} className={`${field} h-auto py-2.5`} /></Field>}
        </div>
        <FormFooter error={error} saving={saving} label={label} note={!direct && !approved && 'Your branch head or Admin checks this. You can use the vehicle after approval.'} />
      </form>
    </Panel>
  );
}
