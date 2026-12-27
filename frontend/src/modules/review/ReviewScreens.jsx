import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';

const panel = 'bg-white rounded-xl border border-slate-200 p-4 shadow-sm';
const input = 'border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white min-w-0';
const button = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold bg-white hover:bg-slate-50 disabled:opacity-50';
const primary = 'rounded-lg px-4 py-2 text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50';
const money = n => Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-IN', { style: 'currency', currency: 'INR' }) : '—';
const date = value => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—';
const query = values => new URLSearchParams(Object.entries(values).filter(([, v]) => v !== '' && v != null)).toString();
function Header({ title, description, refresh }) {
  return <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-black text-slate-900">{title}</h1><p className="text-sm mt-1 text-slate-500">{description}</p></div><button type="button" onClick={() => refresh()} className={button}>Refresh</button></div>;
}
function Field({ label, children }) { return <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">{label}{children}</label>; }
function Filters({ values, set, statusOptions, searchPlaceholder, dates = true }) {
  const change = e => set(old => ({ ...old, [e.target.name]: e.target.value, page: 1 }));
  return <div className={panel + ' flex flex-wrap items-end gap-3'}>
    {searchPlaceholder && <Field label="Search"><input className={input} name="search" placeholder={searchPlaceholder} value={values.search || ''} onChange={change} /></Field>}
    {statusOptions && <Field label="Status"><select className={input} name="status" value={values.status || ''} onChange={change}>{statusOptions.map(s => <option key={s} value={s}>{s || 'All statuses'}</option>)}</select></Field>}
    {dates && <><Field label="From"><input className={input} type="date" name="from" value={values.from || ''} onChange={change} /></Field><Field label="To"><input className={input} type="date" name="to" value={values.to || ''} onChange={change} /></Field></>}
    <button type="button" className={button} onClick={() => set(old => ({ page: 1, ...(statusOptions && !statusOptions.includes('') ? { status: statusOptions[0] } : {}) }))}>Clear filters</button>
  </div>;
}
function State({ api, children }) {
  if (api.loading) return <div className={panel} role="status">Loading records…</div>;
  if (api.error) return <div className={panel + ' text-red-700'} role="alert">{api.error} <button type="button" className={button} onClick={() => api.refetch()}>Retry</button></div>;
  return children;
}
function Table({ columns, rows, rowKey, empty = 'No records match these filters.' }) {
  return <div className={panel + ' overflow-x-auto'}><table className="w-full text-left text-sm whitespace-nowrap"><thead className="bg-slate-50 text-xs text-slate-600"><tr>{columns.map(([label]) => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map((r, i) => <tr key={rowKey(r, i)}>{columns.map(([label, render]) => <td key={label} className="p-3 text-slate-700">{render(r)}</td>)}</tr>)}</tbody></table>{!rows.length && <p className="py-8 text-center text-sm text-slate-500">{empty}</p>}</div>;
}
function Pages({ data, set }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600"><span>{data?.total || 0} records · Page {data?.page || 1} of {Math.max(data?.pages || 0, 1)}</span><div className="flex gap-2"><button type="button" className={button} disabled={(data?.page || 1) <= 1} onClick={() => set(s => ({ ...s, page: (data?.page || 1) - 1 }))}>Previous</button><button type="button" className={button} disabled={(data?.page || 1) >= (data?.pages || 0)} onClick={() => set(s => ({ ...s, page: (data?.page || 1) + 1 }))}>Next</button></div></div>;
}
const finance = '/finance-review';
const receiptColumns = [['Order', r => r.orderNumber || '—'], ['Client', r => r.company || r.clientName || '—'], ['Date (IST)', r => date(r.receivedAt)], ['Amount', r => money(r.amount)], ['Method', r => r.method || '—'], ['Type', r => r.paymentType === 'Refund' ? 'Legacy refund — reconcile' : r.paymentType], ['Status', r => r.status || '—']];
export function Transactions() {
  const [filters, setFilters] = useState({ page: 1 });
  const api = useApi(finance + '/transactions?' + query(filters));
  return <div className="space-y-4"><Header title="Transactions" description="Order payment records, including pending verification and rejected receipts. Legacy refunds are identified separately." refresh={api.refetch} /><Filters values={filters} set={setFilters} statusOptions={['', 'Verified', 'Pending', 'Rejected']} searchPlaceholder="Order or client" /><State api={api}><Table columns={receiptColumns} rows={api.data?.rows || []} rowKey={r => r.orderId + ':' + r.receiptId} /><Pages data={api.data} set={setFilters} /></State></div>;
}
export function Refunds() {
  const { user } = useAuth();
  const canRequest = ['ADMIN', 'MD_CEO', 'CEO', 'ACCOUNTS'].includes(user?.role);
  const canDecide = ['ADMIN', 'MD_CEO', 'CEO'].includes(user?.role);
  const [filters, setFilters] = useState({ page: 1 });
  const [receiptSearch, setReceiptSearch] = useState('');
  const [selected, setSelected] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const api = useApi(finance + '/refunds?' + query(filters));
  const receipts = useApi(canRequest ? finance + '/transactions?' + query({ status: 'Verified', limit: 50, search: receiptSearch }) : null);
  const eligible = (receipts.data?.rows || []).filter(row => row.paymentType !== 'Refund' && row.amount > 0);
  const chosen = eligible.find(row => row.orderId + ':' + row.receiptId === selected);
  const submit = async e => {
    e.preventDefault(); if (!chosen || busy) return;
    setBusy(true); setMessage(''); setFailure('');
    try {
      await api.request('POST', finance + '/refunds', { orderId: chosen.orderId, receiptId: chosen.receiptId, amount: Number(amount), reason });
      setSelected(''); setAmount(''); setReason(''); setMessage('Refund request saved for independent review. No money was transferred.'); api.refetch();
    } catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };
  const decide = async (r, decision) => {
    const decisionNote = window.prompt(decision === 'APPROVED' ? 'Enter approval note. This does not transfer money.' : 'Enter rejection reason.');
    if (!decisionNote?.trim()) return;
    setBusy(true); setMessage(''); setFailure('');
    try { await api.request('PATCH', finance + '/refunds/' + r._id, { decision, decisionNote }); api.refetch(); setMessage('Decision saved. No money was transferred.'); }
    catch (err) { setFailure(err.message); } finally { setBusy(false); }
  };
  const columns = [['Order', r => r.orderNumber], ['Amount', r => money(r.amountPaise / 100)], ['Requested', r => date(r.createdAt)], ['Requester', r => r.requestedBy?.name || '—'], ['Reason', r => <span className="whitespace-normal break-words block max-w-xs">{r.reason}</span>], ['Status', r => r.status === 'APPROVED' ? 'Approved — accounting pending' : r.status], ['Reviewer', r => r.decidedBy?.name || '—'], ['Decision note', r => <span className="whitespace-normal break-words block max-w-xs">{r.decisionNote || '—'}</span>]];
  if (canDecide) columns.push(['Review', r => r.status === 'PENDING' && String(r.requestedBy?._id) !== String(user?._id || user?.id) ? <div className="flex gap-2"><button disabled={busy} onClick={() => decide(r, 'APPROVED')} className={button}>Approve</button><button disabled={busy} onClick={() => decide(r, 'REJECTED')} className={button}>Reject</button></div> : '—']);
  return <div className="space-y-4"><Header title="Refunds" description="Internal refund request and independent approval. Approval does not disburse funds or alter the accounting ledger." refresh={api.refetch} />
    {!!api.data?.legacyCount && <p className={panel + ' text-amber-800'}>{api.data.legacyCount} legacy refund payment records require manual reconciliation. <Link className="underline" to="/finance/transactions">View transactions</Link></p>}
    {message && <p className={panel + ' text-green-700'} role="status">{message}</p>}{failure && <p className={panel + ' text-red-700'} role="alert">{failure}</p>}
    {canRequest && <form className={panel + ' space-y-3'} onSubmit={submit}><h2 className="font-bold">New refund request</h2><div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Field label="Find verified receipt"><input className={input} placeholder="Order or client" value={receiptSearch} onChange={e => { setReceiptSearch(e.target.value); setSelected(''); }} /></Field>
      <Field label="Verified receipt"><select required className={input} value={selected} disabled={receipts.loading || !!receipts.error} onChange={e => { setSelected(e.target.value); setAmount(''); }}><option value="">Choose receipt</option>{eligible.map(r => <option key={r.orderId + ':' + r.receiptId} value={r.orderId + ':' + r.receiptId}>{r.orderNumber} · {money(r.amount)} · {date(r.receivedAt)}</option>)}</select></Field>
      <Field label={'Requested amount' + (chosen ? ' (max ' + money(chosen.amount) + ')' : '')}><input className={input} required type="number" min="0.01" step="0.01" max={chosen?.amount} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
      <Field label="Refund reason"><textarea className={input} required maxLength={500} rows={2} value={reason} onChange={e => setReason(e.target.value)} /></Field>
      </div>{receipts.error && <p role="alert" className="text-red-700">{receipts.error}</p>}{!receipts.loading && !eligible.length && <p className="text-sm text-slate-500">No verified receipts match. Search another order.</p>}
      <button type="submit" className={primary} disabled={busy || !chosen}>Submit request</button>
    </form>}
    <State api={api}><Table columns={columns} rows={api.data?.rows || []} rowKey={r => r._id} empty="No refund requests recorded." /><Pages data={api.data} set={setFilters} /></State>
  </div>;
}
function Metric({ label, value }) { return <div className={panel}><p className="text-sm text-slate-500">{label}</p><p className="text-xl font-bold text-slate-900 mt-1">{value}</p></div>; }
export function RevenueReport() {
  const [filters, setFilters] = useState({});
  const api = useApi(finance + '/revenue?' + query(filters));
  const totals = api.data?.totals || {};
  return <div className="space-y-4"><Header title="Revenue Reports" description="Gross confirmed order value by creation month (IST), with recorded collections and outstanding balances as of now. Not an accounting recognition or tax report." refresh={api.refetch} /><Filters values={filters} set={setFilters} /><State api={api}>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3"><Metric label="Orders" value={totals.orders || 0} /><Metric label="Booked order value" value={money(totals.booked || 0)} /><Metric label="Recorded collections" value={money(totals.collected || 0)} /><Metric label="Outstanding" value={money(totals.outstanding || 0)} /></div>
    <Table rows={api.data?.rows || []} rowKey={r => r._id || 'unknown'} columns={[[ 'Order month', r => r._id || 'Unknown' ], ['Orders', r => r.orders], ['Booked', r => money(r.booked)], ['Collected', r => money(r.collected)], ['Outstanding', r => money(r.outstanding)]]} />
  </State></div>;
}
export function WorkflowReport() {
  const [filters, setFilters] = useState({});
  const api = useApi(finance + '/workflow?' + query(filters));
  return <div className="space-y-4"><Header title="Workflow Reports" description="Current order stage for the selected order creation period. Includes draft and cancelled orders; not a historical stage-transition report." refresh={api.refetch} /><Filters values={filters} set={setFilters} /><State api={api}><Metric label="Total orders" value={api.data?.total || 0} /><Table rows={api.data?.rows || []} rowKey={r => r._id || 'unknown'} columns={[[ 'Order stage', r => (r._id || 'Unknown').replaceAll('_', ' ') ], ['Orders', r => r.count], ['Gross order value', r => money(r.booked)]]} /></State></div>;
}
const auditTitles = { activity: 'Activity Logs', changes: 'Change History', logins: 'Login History', approvals: 'Approval History' };
export function AuditScreen({ view }) {
  const [filters, setFilters] = useState({ page: 1 });
  const api = useApi('/audit-logs/screen/' + view + '?' + query(filters));
  return <div className="space-y-4"><Header title={auditTitles[view]} description="Recorded audit events. Historical events not captured by the CRM cannot be reconstructed. Sensitive record values are excluded." refresh={api.refetch} /><Filters values={filters} set={setFilters} searchPlaceholder="Action or record type" /><State api={api}><Table rows={api.data?.logs || []} rowKey={r => r._id} columns={[[ 'Date (IST)', r => date(r.createdAt) ], ['Action', r => r.action], ['Actor', r => r.performedBy?.name || '—'], ['Role', r => r.performedByRole || r.performedBy?.role || '—'], ['Record', r => r.targetEmployee?.name || r.targetModel || '—'], ['Changed fields', r => <span className="whitespace-normal break-words block max-w-xs">{r.changedFields?.join(', ') || '—'}</span>]]} /><Pages data={api.data} set={setFilters} /></State></div>;
}
export function InactiveEmployees() {
  const [filters, setFilters] = useState({ page: 1, status: 'INACTIVE' });
  const api = useApi('/employees?' + query({ ...filters, limit: 25, simple: 'true', status: filters.status || 'INACTIVE' }));
  return <div className="space-y-4"><Header title="Inactive Employees" description="Find deactivated and suspended employees. Manage their status from the HR employee directory." refresh={api.refetch} /><Filters values={filters} set={setFilters} statusOptions={['INACTIVE', 'SUSPENDED']} searchPlaceholder="Employee name or email" dates={false} /><Link to="/hr/employees" className="text-sm font-semibold text-indigo-700 underline">Open HR employee directory</Link><State api={api}><Table rows={api.data?.employees || []} rowKey={r => r._id} columns={[[ 'Name', r => <Link className="font-semibold text-indigo-700" to={'/hr/employees/' + r._id}>{r.name}</Link> ], ['Department', r => r.department || '—'], ['Role', r => r.role], ['Status', r => r.status]]} /><Pages data={api.data} set={setFilters} /></State></div>;
}
