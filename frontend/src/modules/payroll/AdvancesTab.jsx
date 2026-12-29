import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import PaidFrom from './PaidFrom';
import { Chip, Empty, MonthPick } from './parts';
import { istToday, monthName, niceDay, rs, usualMonth } from './payFormat';

const STATUS = { PENDING: ['Waiting for Admin', 'gold'], APPROVED: ['To be given', 'ink'], REJECTED: ['Not approved', 'stop'] };

function AskForm({ token, admin, onClose, onDone }) {
  const [people, setPeople] = useState([]);
  const [f, setF] = useState({ employee: '', amount: '', monthly: '', startMonth: usualMonth(), reason: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { api.get('/payroll/salaries', token).then((r) => setPeople(r.data)).catch((e) => setErr(e.message)); }, [token]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/payroll/advances', f, token); onDone(); } catch (x) { setErr(x.message || 'Could not save.'); setBusy(false); }
  };
  const months = f.amount > 0 && f.monthly > 0 ? Math.ceil(f.amount / f.monthly) : 0;
  return (
    <Modal open onClose={onClose} title="New advance" size="sm">
      <form onSubmit={go} className="space-y-4">
        <Field label="Who is it for?"><select required className={inputCls} value={f.employee} onChange={(e) => set({ employee: e.target.value })}><option value="">Pick a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Advance (₹)"><input type="number" inputMode="numeric" min="1" step="1" required className={inputCls} value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
          <Field label="Take back a month (₹)" hint={months ? `Done in ${months} ${months === 1 ? 'salary' : 'salaries'}` : ''}><input type="number" inputMode="numeric" min="1" step="1" required className={inputCls} value={f.monthly} onChange={(e) => set({ monthly: e.target.value })} /></Field>
        </div>
        <div><span className="mb-1.5 block text-sm font-medium text-paper-700">First taken from the salary of</span><MonthPick ahead={12} month={f.startMonth} onChange={(m) => set({ startMonth: m })} /></div>
        <Field label="Reason (optional)"><input className={inputCls} maxLength={300} value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
        <FormError>{err}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : admin ? 'Approve advance' : 'Send to Admin'}</button></div>
      </form>
    </Modal>
  );
}

function GiveForm({ a, token, onClose, onDone }) {
  const [v, setV] = useState({ account: '', method: 'Bank Transfer', date: istToday() });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post(`/payroll/advances/${a.id}/give`, v, token); onDone(); } catch (x) { setErr(x.message || 'Could not save.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`${rs(a.amount)} to ${a.employee.name}`} size="sm">
      <form onSubmit={go} className="space-y-4"><PaidFrom token={token} value={v} onChange={setV} /><FormError>{err}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy || !v.account}>{busy ? 'Saving…' : 'Mark as given'}</button></div>
      </form>
    </Modal>
  );
}

export default function AdvancesTab({ token, user, admin }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [giving, setGiving] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const pays = admin || user?.role === 'ACCOUNTS';
  const load = useCallback(async () => { try { setList((await api.get('/payroll/advances', token)).data); } catch (e) { setErr(e.message || 'Could not load.'); } }, [token]);
  useEffect(() => { load(); }, [load]);
  const act = async (path, body) => {
    setBusy(true); setErr('');
    try { await api.post(`/payroll/advances/${path}`, body || {}, token); setRejecting(null); setNote(''); } catch (e) { setErr(e.message || 'Could not save.'); }
    await load(); setBusy(false);
  };
  if (!list) return err ? <FormError>{err}</FormError> : <Empty>Loading…</Empty>;
  const out = list.reduce((s, a) => s + (a.balance || 0), 0);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm text-paper-600">Still to come back from staff</p><p className="font-display text-3xl font-bold tabular-nums text-ink-950">{rs(out)}</p></div>
        {(admin || user?.role === 'HR') && <button type="button" className={btnPrimary} onClick={() => setAdding(true)}>New advance</button>}
      </div>
      <FormError>{err}</FormError>
      {list.length === 0 ? <Empty>{user?.role === 'ACCOUNTS' ? 'No advances to give.' : 'No advances yet. An advance is taken back from later salaries by itself.'}</Empty> : (
        <ul aria-label="Advances" className="divide-y divide-paper-100 rounded-3xl bg-white ring-1 ring-paper-200">
          {list.map((a) => {
            const [word, tone] = a.status === 'GIVEN' ? (a.balance ? [`${rs(a.balance)} left`, 'gold'] : ['Paid back', 'go']) : STATUS[a.status];
            return (
              <li key={a.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink-950">{a.employee.name || 'Former employee'} <span className="tabular-nums">{rs(a.amount)}</span><Chip tone={tone}>{word}</Chip></p>
                  <p className="text-sm text-paper-600">{rs(a.monthly)} a month from {monthName(a.startMonth)}{a.givenAt ? `, given ${niceDay(a.givenAt)}` : ''}{a.reason ? `. ${a.reason}` : ''}{a.note ? `. ${a.note}` : ''}</p>
                  {a.recovered.length > 0 && <p className="text-sm text-paper-600">Taken back: {a.recovered.map((r) => r.month === 'RETURNED' ? `${rs(r.amount)} ${r.writtenOff ? 'written off' : 'paid back'}` : `${rs(r.amount)} in ${monthName(r.month)}`).join(', ')}</p>}
                </div>
                {rejecting === a.id
                  ? <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); act(`${a.id}/decide`, { action: 'reject', note }); }}><input aria-label="Why are you rejecting it?" placeholder="Why?" required className={`${inputCls} sm:w-56`} value={note} onChange={(e) => setNote(e.target.value)} /><button type="submit" className={btnQuiet} disabled={busy}>Reject</button><button type="button" className={btnQuiet} onClick={() => setRejecting(null)}>Cancel</button></form>
                  : (
                    <div className="flex flex-wrap gap-2">
                      {admin && ['PENDING', 'APPROVED'].includes(a.status) && <button type="button" className={btnQuiet} onClick={() => { setRejecting(a.id); setNote(''); }}>Reject</button>}
                      {admin && a.status === 'PENDING' && <button type="button" className={btnPrimary} disabled={busy} onClick={() => act(`${a.id}/decide`, { action: 'approve' })}>Approve</button>}
                      {pays && a.status === 'APPROVED' && <button type="button" className={btnPrimary} onClick={() => setGiving(a)}>Give</button>}
                      {pays && a.status === 'GIVEN' && !a.recovered.length && <button type="button" className={btnQuiet} disabled={busy} onClick={() => window.confirm(`Undo the ${rs(a.amount)} advance to ${a.employee.name}? It is also taken out of the cash book.`) && act(`${a.id}/undo`)}>Undo</button>}
                    </div>
                  )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && <AskForm token={token} admin={admin} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
      {giving && <GiveForm a={giving} token={token} onClose={() => setGiving(null)} onDone={() => { setGiving(null); load(); }} />}
    </div>
  );
}
