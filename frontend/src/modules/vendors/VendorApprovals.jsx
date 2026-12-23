import { useCallback, useEffect, useState } from 'react';
import { Check, X, Phone, MapPin, Truck, Building2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { vendorApprovalApi } from '../../services/api';
import { typeInfo, typeOf, vendorFacts, vehicleFacts, approvalOf, day } from './vendorTypes';
import { ApprovalPill, Chips, Facts, primary, quiet, danger, field } from './bits';

const ROLE = { SERVICE_EXEC: 'Service executive', SERVICE_MANAGER: 'Service manager' };

function Waiting({ kind, item, onDecide }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isVendor = kind === 'vendors';
  const t = isVendor ? typeInfo(typeOf(item)) : null;
  const Icon = isVendor ? t?.Icon || Building2 : Truck;
  const title = isVendor ? item.name : item.vehicleNumber;
  const phone = isVendor ? item.contactNumber : item.driverMobile;
  const ownerWaiting = !isVendor && item.vendor && approvalOf(item.vendor) !== 'Approved';
  const by = item.createdBy;

  const decide = async (decision) => {
    setBusy(true); setError('');
    try { await onDecide(kind, item, decision, note); } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <li className="min-w-0 space-y-4 rounded-2xl bg-white p-4 ring-1 ring-paper-200 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-50 text-ink-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-lg font-semibold text-ink-950">{title}</h3>
          <p className="text-sm text-paper-600">{isVendor ? t?.label : item.vehicleType}</p>
          {isVendor && <p className="mt-0.5 flex items-start gap-1 text-sm text-paper-600"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{[item.baseLocation, item.city].filter(Boolean).join(', ')}</p>}
        </div>
      </div>
      <p className="text-sm text-ink-900">Added by <b className="font-semibold">{by?.name || 'the service team'}</b>{ROLE[by?.role] ? `, ${ROLE[by.role]}` : ''}{by?.homeBranch?.name ? `, ${by.homeBranch.name}` : ''} on {day(item.submittedAt || item.createdAt)}</p>
      {isVendor && <Chips items={item.servicesOffered} />}
      <Facts rows={isVendor ? vendorFacts(item) : vehicleFacts(item)} />
      {phone && <a href={`tel:${phone}`} className={`${quiet} w-full sm:w-auto`}><Phone className="h-4 w-4" aria-hidden="true" />Call {isVendor ? 'vendor' : 'driver'} {phone}</a>}
      {ownerWaiting && <p className="rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-800">Approve the vendor {item.vendor.name} first.</p>}
      {error && <p role="alert" className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
      {rejecting ? (
        <form onSubmit={(e) => { e.preventDefault(); decide('reject'); }} className="space-y-2">
          <label className="block"><span className="mb-1 block text-sm font-medium text-ink-900">Why are you rejecting it?</span>
            <textarea autoFocus required minLength={3} maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="The person who added it will see this" className={`${field} h-auto py-2.5`} /></label>
          <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setRejecting(false)} disabled={busy} className={quiet}>Go back</button><button type="submit" disabled={busy || note.trim().length < 3} className={danger}>Reject</button></div>
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setRejecting(true)} disabled={busy} className={danger}><X className="h-4 w-4" aria-hidden="true" />Reject</button>
          <button type="button" onClick={() => decide('approve')} disabled={busy || ownerWaiting} className={primary}><Check className="h-4 w-4" aria-hidden="true" />{busy ? 'Saving…' : 'Approve'}</button>
        </div>
      )}
    </li>
  );
}

/** For branch heads, COO, CEO, MD and Admin: approve what the service team added. */
export default function VendorApprovals() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(() => vendorApprovalApi.queue(user.token).then((r) => { setData(r.data); setError(''); }).catch((e) => setError(e.message || 'Could not load.')), [user.token]);
  useEffect(() => { load(); }, [load]);

  const decide = async (kind, item, decision, note) => {
    let res;
    try { res = await vendorApprovalApi.decide(kind, item._id, decision, note, user.token); } catch (e) {
      if (e.status !== 409) throw e;
      res = e; // someone else was faster: show that and refresh
    }
    setDone(res.message);
    await load();
    window.dispatchEvent(new Event('refreshSidebarStats'));
  };

  const groups = data ? [['vendors', 'Vendors'], ['vehicles', 'Vehicles']].filter(([k]) => data[k].length) : [];
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold text-ink-950">Vendor approvals</h1>
        <p className="mt-1 text-sm text-paper-600">Vendors and vehicles added by the service team. They can be used only after you approve.</p>
      </header>
      {done && <p role="status" className="rounded-xl bg-go-50 px-4 py-3 text-sm text-go-800">{done}</p>}
      {error && <div role="alert" className="rounded-xl bg-stop-50 px-4 py-3 text-sm text-stop-700">{error} <button type="button" onClick={load} className="ml-2 min-h-[44px] font-semibold underline">Try again</button></div>}
      {!data ? !error && <p className="py-16 text-center text-sm text-paper-600">Loading…</p> : (
        <>
          {groups.length === 0 && <div className="rounded-2xl border border-dashed border-paper-300 px-6 py-14 text-center"><p className="font-semibold text-ink-950">Nothing is waiting</p><p className="mt-1 text-sm text-paper-600">New vendors and vehicles from the service team will show here.</p></div>}
          {groups.map(([kind, label]) => (
            <section key={kind}>
              <h2 className="mb-3 text-lg font-semibold text-ink-950">{label} waiting ({data[kind].length})</h2>
              <ul className="grid items-start gap-3 lg:grid-cols-2">{data[kind].map((d) => <Waiting key={d._id + (d.updatedAt || '')} kind={kind} item={d} onDecide={decide} />)}</ul>
            </section>
          ))}
          {data.decided.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-semibold text-ink-950">Decided recently</h2>
              <ul className="divide-y divide-paper-100 rounded-2xl bg-white ring-1 ring-paper-200">
                {data.decided.map((d) => (
                  <li key={d._id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0"><p className="break-words font-medium text-ink-950">{d.name || d.vehicleNumber}</p><p className="text-sm text-paper-600">{d.decidedBy?.name || 'Approver'} on {day(d.decidedAt)}{d.decisionNote ? `: ${d.decisionNote}` : ''}</p></div>
                    <ApprovalPill status={approvalOf(d)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
