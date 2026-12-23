import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Phone, MapPin, Truck, Building2, ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { vendorRequestApi, vehicleApi } from '../../services/api';
import { VENDOR_TYPES, typeInfo, typeOf, approvalOf, isApprover, vendorFacts, vehicleFacts, day } from './vendorTypes';
import { ApprovalPill, Chips, Facts, primary, quiet, field } from './bits';
import VendorForm from './VendorForm';
import VehicleForm from './VehicleForm';

const words = (s) => s.toLowerCase().split(/\s+/).filter(Boolean);
const VEHICLE_TONE = { Available: 'text-go-800', 'In Transit': 'text-gold-800', Maintenance: 'text-stop-700', Unavailable: 'text-paper-600' };

function Request({ item, noun, canChange, onEdit, onRemove, busy }) {
  const status = approvalOf(item);
  if (status === 'Approved') return null;
  return (
    <div className={`rounded-xl px-3 py-2.5 text-sm ${status === 'Rejected' ? 'bg-stop-50 text-stop-700' : 'bg-gold-50 text-gold-800'}`}>
      <p>{status === 'Rejected' ? `${item.decidedBy?.name || 'The approver'} said: ${item.decisionNote}` : `Added by ${item.createdBy?.name || 'the team'} on ${day(item.submittedAt || item.createdAt)}. You can use this ${noun} after approval.`}</p>
      {canChange && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={onEdit} className={quiet}><Pencil className="h-4 w-4" aria-hidden="true" />{status === 'Rejected' ? 'Fix and send again' : 'Change'}</button>
          <button type="button" onClick={onRemove} disabled={busy} className={quiet}><Trash2 className="h-4 w-4" aria-hidden="true" />Remove</button>
        </div>
      )}
    </div>
  );
}

function Card({ title, Icon, pill, sub, phone, children, facts }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-paper-200">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-50 text-ink-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-semibold text-ink-950">{title}</h3>
          <div className="mt-0.5 text-sm text-paper-600">{sub}</div>
        </div>
        {phone && <a href={`tel:${phone}`} aria-label={`Call ${title}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-go-800 ring-1 ring-go-200 hover:bg-go-50"><Phone className="h-5 w-5" aria-hidden="true" /></a>}
      </div>
      {pill && <div>{pill}</div>}
      {children}
      {facts.length > 0 && (
        <div className="mt-auto border-t border-paper-100 pt-1">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-[44px] w-full items-center justify-between text-sm font-medium text-ink-800">{open ? 'Hide details' : 'Details'}<ChevronDown className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} aria-hidden="true" /></button>
          {open && <div className="pb-1"><Facts rows={facts} /></div>}
        </div>
      )}
    </li>
  );
}

/** Vendors and vehicles for the service team: see them, add new ones, follow the approval. */
export default function VendorManagement({ tab = 'vendors', base }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const token = user.token;
  const direct = isApprover(user.role);
  const manager = direct || user.role === 'SERVICE_MANAGER';
  const [vendors, setVendors] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [state, setState] = useState('loading');
  const [form, setForm] = useState(null); // { kind, item }
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [approval, setApproval] = useState('');

  const load = useCallback(() => Promise.all([vendorRequestApi.list(token), vehicleApi.list(token)])
    .then(([a, b]) => { setVendors(a.data || []); setVehicles(b.data || []); setState('ready'); })
    .catch((e) => setState(e.message || 'Could not load the list.')), [token]);
  useEffect(() => { load(); }, [load]);
  // Switching tab starts with a clean search
  const [shownTab, setShownTab] = useState(tab);
  if (shownTab !== tab) { setShownTab(tab); setQ(''); setApproval(''); setType(''); setMessage(null); }

  const isVendors = tab === 'vendors';
  const all = isVendors ? vendors : vehicles;
  const mine = (d) => manager || String(d.createdBy?._id) === String(user._id);
  const counts = useMemo(() => all.reduce((c, d) => { c[approvalOf(d)] = (c[approvalOf(d)] || 0) + 1; return c; }, {}), [all]);
  const list = all.filter((d) => {
    if (approval && approvalOf(d) !== approval) return false;
    if (isVendors && type && typeOf(d) !== type) return false;
    const hay = (isVendors
      ? [d.name, d.contactPerson, d.contactNumber, d.baseLocation, d.city, ...(d.servicesOffered || []), ...(d.workingAreas || [])]
      : [d.vehicleNumber, d.vehicleType, d.driverName, d.driverMobile, d.vendor?.name]).join(' ').toLowerCase();
    return words(isVendors ? q : q.replace(/[\s-]+(?=\d)|(?<=\d)[\s-]+/g, '')).every((w) => hay.includes(w));
  });

  const save = async (body) => {
    const { kind, item } = form;
    const api = kind === 'vendors' ? vendorRequestApi : vehicleApi;
    const res = await (item ? api.update(item._id, body, token) : api.create(body, token));
    const name = res.data.name || res.data.vehicleNumber;
    setForm(null);
    setQ(''); setType(''); setApproval('');
    setMessage({ ok: true, text: approvalOf(res.data) === 'Pending' ? `${name} is sent for approval. You will get a message.` : `${name} is saved.` });
    await load();
  };
  const remove = async (kind, item) => {
    const name = item.name || item.vehicleNumber;
    if (!window.confirm(`Remove ${name}?`)) return;
    setBusy(item._id);
    try {
      await (kind === 'vendors' ? vendorRequestApi : vehicleApi).remove(item._id, token);
      setMessage({ ok: true, text: `${name} is removed.` });
      await load();
    } catch (e) { setMessage({ ok: false, text: e.message }); }
    setBusy('');
  };
  const pillFor = (d) => (approvalOf(d) === 'Approved' ? null : <ApprovalPill status={approvalOf(d)} />);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink-950">Vendor management</h1>
          <p className="mt-1 text-sm text-paper-600">{direct ? 'Vendors and vehicles for service work.' : 'Add vendors and vehicles you find in the field. They are ready to use after approval.'}</p>
        </div>
        <button type="button" onClick={() => setForm({ kind: tab })} className={`${primary} w-full sm:w-auto`}><Plus className="h-4 w-4" aria-hidden="true" />{isVendors ? 'Add vendor' : 'Add vehicle'}</button>
      </header>

      <nav aria-label="Vendors or vehicles" className="grid grid-cols-2 gap-1 rounded-xl bg-paper-100 p-1 sm:inline-grid sm:w-80">
        {[['vendors', 'Vendors', vendors.length, Building2], ['vehicles', 'Vehicles', vehicles.length, Truck]].map(([k, l, n, Icon]) => (
          <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => navigate(`${base}/${k}`)} className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-semibold ${tab === k ? 'bg-white text-ink-950 shadow-sm' : 'text-paper-600 hover:text-ink-900'}`}><Icon className="h-4 w-4" aria-hidden="true" />{l}{state === 'ready' && <span className="font-normal">{n}</span>}</button>
        ))}
      </nav>

      {message && <p role="status" className={`rounded-xl px-4 py-3 text-sm ${message.ok ? 'bg-go-50 text-go-800' : 'bg-stop-50 text-stop-700'}`}>{message.text}</p>}

      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-paper-400" aria-hidden="true" />
          <input type="search" aria-label="Search" placeholder={isVendors ? 'Search name, work or area' : 'Search number, driver or vendor'} value={q} onChange={(e) => setQ(e.target.value)} className={`${field} pl-9`} />
        </div>
        {isVendors && (
          <select aria-label="Kind of vendor" value={type} onChange={(e) => setType(e.target.value)} className={`${field} sm:w-44`}>
            <option value="">All kinds</option>
            {VENDOR_TYPES.map((t) => <option key={t.key} value={t.key}>{t.plural}</option>)}
          </select>
        )}
        <select aria-label="Approval" value={approval} onChange={(e) => setApproval(e.target.value)} className={`${field} sm:w-56`}>
          <option value="">Any approval status</option>
          <option value="Approved">Approved ({counts.Approved || 0})</option>
          <option value="Pending">Waiting for approval ({counts.Pending || 0})</option>
          <option value="Rejected">Rejected ({counts.Rejected || 0})</option>
        </select>
      </div>

      {state === 'loading' ? <p className="py-16 text-center text-sm text-paper-600">Loading…</p>
        : state !== 'ready' ? <div role="alert" className="py-16 text-center text-sm text-stop-700"><p>{state}</p><button type="button" onClick={() => { setState('loading'); load(); }} className={`${quiet} mt-3`}>Try again</button></div>
        : list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-paper-300 px-6 py-14 text-center">
            <p className="font-semibold text-ink-950">{all.length ? 'Nothing matches your search' : isVendors ? 'No vendors yet' : 'No vehicles yet'}</p>
            <p className="mt-1 text-sm text-paper-600">{all.length ? 'Try another word or pick All.' : `Press ${isVendors ? 'Add vendor' : 'Add vehicle'} to add the first one.`}</p>
          </div>
        ) : isVendors ? (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.map((v) => {
              const t = typeInfo(typeOf(v));
              return (
                <Card key={v._id} title={v.name} Icon={t?.Icon || Building2} phone={v.contactNumber} pill={pillFor(v)} facts={vendorFacts(v)}
                  sub={<><p>{t?.label || v.category?.name || 'Vendor'}, {v.contactNumber}</p><p className="mt-0.5 flex items-start gap-1"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{[v.baseLocation, v.city].filter(Boolean).join(', ')}</p></>}>
                  <Chips items={v.servicesOffered} />
                  <Request item={v} noun="vendor" canChange={mine(v)} busy={busy === v._id} onEdit={() => setForm({ kind: 'vendors', item: v })} onRemove={() => remove('vendors', v)} />
                </Card>
              );
            })}
          </ul>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.map((v) => (
              <Card key={v._id} title={v.vehicleNumber} Icon={Truck} phone={v.driverMobile} pill={pillFor(v)} facts={vehicleFacts(v)}
                sub={<p>{v.vehicleType || 'Vehicle'}, <span className={`font-medium ${VEHICLE_TONE[v.status] || ''}`}>{v.status}</span></p>}>
                <Request item={v} noun="vehicle" canChange={mine(v)} busy={busy === v._id} onEdit={() => setForm({ kind: 'vehicles', item: v })} onRemove={() => remove('vehicles', v)} />
                {approvalOf(v) === 'Approved' && manager && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setForm({ kind: 'vehicles', item: v })} className={quiet}><Pencil className="h-4 w-4" aria-hidden="true" />{direct ? 'Change' : 'Driver or status'}</button>
                    <button type="button" onClick={() => remove('vehicles', v)} disabled={busy === v._id} className={quiet}><Trash2 className="h-4 w-4" aria-hidden="true" />Remove</button>
                  </div>
                )}
              </Card>
            ))}
          </ul>
        )}

      {form?.kind === 'vendors' && <VendorForm vendor={form.item} type={type} direct={direct} onSave={save} onClose={() => setForm(null)} />}
      {form?.kind === 'vehicles' && <VehicleForm vehicle={form.item} vendors={vendors.filter((v) => approvalOf(v) !== 'Rejected')} direct={direct} onSave={save} onClose={() => setForm(null)} />}
    </div>
  );
}
