import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, Empty, MonthPick } from './parts';
import { ADMINS, monthName, plural, roleName, rs, usualMonth } from './payFormat';

function SalaryForm({ p, admin, token, onClose, onDone }) {
  const [amount, setAmount] = useState(p.salary || '');
  const [from, setFrom] = useState(usualMonth());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/payroll/salaries', { employee: p.id, amount, fromMonth: from, reason }, token); onDone(); } catch (x) { setErr(x.message || 'Could not save.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Salary of ${p.name}`} size="sm">
      <form onSubmit={go} className="space-y-4">
        <Field label="Monthly salary (₹)"><input type="number" inputMode="numeric" min="1" step="1" required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div><span className="mb-1.5 block text-sm font-medium text-paper-700">Starts from the salary of</span><MonthPick month={from} onChange={setFrom} ahead={12} /><span className="mt-1 block text-xs text-paper-500">Earlier months keep the old salary.</span></div>
        <Field label="Reason (optional)"><input className={inputCls} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {!admin && <p className="text-sm text-paper-600">Admin approves it before it is used.</p>}
        <FormError>{err}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : admin ? 'Save salary' : 'Send to Admin'}</button></div>
        {p.history.length > 0 && (
          <div className="border-t border-paper-200 pt-3">
            <h3 className="text-sm font-semibold text-ink-950">Earlier</h3>
            <ul className="mt-1 space-y-1 text-sm text-paper-700">{p.history.map((h) => <li key={h.id}>{rs(h.amount)} from {monthName(h.fromMonth)}, {h.status === 'APPROVED' ? 'approved' : h.status === 'PENDING' ? 'waiting for Admin' : `not approved: ${h.note}`}{h.reason ? ` (${h.reason})` : ''}</li>)}</ul>
          </div>
        )}
      </form>
    </Modal>
  );
}

export default function SalariesTab({ token, user, admin }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [find, setFind] = useState('');
  const [only, setOnly] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState('');
  const load = useCallback(async () => { try { setList((await api.get('/payroll/salaries', token)).data); } catch (e) { setErr(e.message || 'Could not load.'); } }, [token]);
  useEffect(() => { load(); }, [load]);
  const decide = async (id, action) => {
    setBusy(id); setErr('');
    try { await api.post(`/payroll/salaries/${id}/decide`, { action, note }, token); setRejecting(null); setNote(''); } catch (e) { setErr(e.message || 'Could not save.'); }
    await load(); setBusy('');
  };
  if (!list) return err ? <FormError>{err}</FormError> : <Empty>Loading…</Empty>;
  const missing = list.filter((p) => !p.salary && !p.waiting && !p.director).length;
  const waiting = list.filter((p) => p.waiting);
  const q = find.trim().toLowerCase();
  const rows = list.filter((p) => (!only || (!p.salary && !p.waiting && !p.director)) && (!q || `${p.name} ${p.code} ${roleName(p.role)}`.toLowerCase().includes(q)));
  const mayEdit = (p) => admin || (p.id !== user?._id && !ADMINS.concat('COO').includes(p.role));
  return (
    <div className="space-y-5">
      <FormError>{err}</FormError>
      {admin && waiting.length > 0 && (
        <section aria-label="Waiting for you" className="rounded-3xl bg-white p-5 ring-1 ring-paper-200">
          <h2 className="font-semibold text-ink-950">Waiting for you to approve</h2>
          <ul className="mt-2 divide-y divide-paper-100">
            {waiting.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1"><p className="font-medium text-ink-950">{p.name}: {p.salary ? `${rs(p.salary)} to ` : ''}{rs(p.waiting.amount)}</p><p className="text-sm text-paper-600">From {monthName(p.waiting.fromMonth)}, set by {p.waiting.by}{p.waiting.reason ? `. ${p.waiting.reason}` : ''}</p></div>
                {rejecting === p.waiting.id
                  ? <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); decide(p.waiting.id, 'reject'); }}><input aria-label="Why are you rejecting it?" placeholder="Why?" required className={`${inputCls} sm:w-56`} value={note} onChange={(e) => setNote(e.target.value)} /><button type="submit" className={btnQuiet} disabled={!!busy}>Reject</button><button type="button" className={btnQuiet} onClick={() => setRejecting(null)}>Cancel</button></form>
                  : <div className="flex gap-2"><button type="button" className={btnQuiet} onClick={() => { setRejecting(p.waiting.id); setNote(''); }}>Reject</button><button type="button" className={btnPrimary} disabled={!!busy} onClick={() => decide(p.waiting.id, 'approve')}>Approve</button></div>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1"><span className="sr-only">Find a person</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-500" aria-hidden="true" /><input type="search" placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} className={`${inputCls} pl-9`} /></label>
        {(missing > 0 || only) && <button type="button" aria-pressed={only} className={btnQuiet} onClick={() => setOnly(!only)}>{only ? 'Show everyone' : `${plural(missing, 'person has', 'people have')} no salary`}</button>}
      </div>
      {rows.length === 0 ? <Empty>Nobody matches.</Empty> : (
        <ul aria-label="Staff salaries" className="divide-y divide-paper-100 rounded-3xl bg-white ring-1 ring-paper-200">
          {rows.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1"><p className="truncate font-semibold text-ink-950">{p.name}</p><p className="text-sm text-paper-600">{roleName(p.role)}{!p.joined && !p.director ? ', no joining date' : ''}</p></div>
              <div className="shrink-0 text-right">{p.salary ? <p className="font-semibold tabular-nums text-ink-950">{rs(p.salary)}</p> : <p className="text-sm text-paper-600">{p.director ? 'Not in payroll' : 'No salary'}</p>}{p.waiting && <Chip tone="gold">{rs(p.waiting.amount)} waiting</Chip>}</div>
              {mayEdit(p) ? <button type="button" className={btnQuiet} disabled={!!p.waiting} aria-label={`${p.salary ? 'Change' : 'Set'} salary of ${p.name}`} onClick={() => setEditing(p)}>{p.salary ? 'Change' : 'Set'}</button> : <span className="w-20 shrink-0 text-center text-xs text-paper-500">Admin sets</span>}
            </li>
          ))}
        </ul>
      )}
      {editing && <SalaryForm p={editing} admin={admin} token={token} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
    </div>
  );
}
