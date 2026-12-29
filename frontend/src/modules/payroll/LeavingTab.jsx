import { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import { Field, FormError, Segmented } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { FormDialog, Notice } from '../people/peopleParts';
import { CHARGE } from '../people/peopleUtils';
import PaidFrom from './PaidFrom';
import { Chip, Empty } from './parts';
import { istToday, niceDay, roleName, rs } from './payFormat';

/** Money still open with someone who is leaving: an advance or a charge for an item. */
function Settle({ row, token, admin, onClose, onDone }) {
  const adv = row.kind === 'advance';
  const [how, setHow] = useState('received');
  const [amount, setAmount] = useState(row.amount);
  const [note, setNote] = useState('');
  const [v, setV] = useState({ account: '', method: 'Bank Transfer', date: istToday() });
  const ways = [['received', 'Received'], ...(adv ? [] : [['salary', 'From salary']]), ...(admin ? [['waive', adv ? 'Write off' : 'Drop it']] : [])];
  const save = async () => {
    if (adv) await api.post(`/payroll/dues/advances/${row.id}`, how === 'waive' ? { writeOff: true, note } : { ...v, amount }, token);
    else await api.post(`/payroll/dues/charges/${row.asset}/${row.id}`, { how, note, ...(how === 'received' && v) }, token);
    onDone();
  };
  return (
    <FormDialog title={`${row.title}, ${row.person}`} action={how === 'received' ? 'Mark as received' : how === 'salary' ? 'Take from salary' : 'Write off'} danger={how === 'waive'} ready={how !== 'received' || !!v.account} save={save} onClose={onClose}>
      {ways.length > 1 && <Segmented value={ways.find(([k]) => k === how)[1]} onChange={(t) => setHow(ways.find(([, w]) => w === t)[0])} options={ways.map(([, t]) => t)} />}
      {how === 'received' && <>
        {adv ? <Field label="Amount received (₹)" hint={`${rs(row.amount)} is left`}><input type="number" inputMode="numeric" min="1" max={row.amount} required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field> : <p className="text-sm text-paper-800">Amount: <b className="tabular-nums">{rs(row.amount)}</b></p>}
        <PaidFrom received token={token} value={v} onChange={setV} />
      </>}
      {how === 'salary' && <p className="text-sm text-paper-800">{rs(row.amount)} is cut from the next salary that is worked out for this person.</p>}
      {how === 'waive' && <Field label="Why?" hint="The company does not get this money back."><input required maxLength={300} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
    </FormDialog>
  );
}

const Line = ({ title, sub, right, children }) => (
  <li className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
    <span className="min-w-0"><span className="block break-words font-medium text-ink-950">{title}</span>{sub && <span className="block break-words text-paper-600">{sub}</span>}</span>
    <span className="flex shrink-0 flex-wrap items-center gap-2 tabular-nums">{right}{children}</span>
  </li>
);

export default function LeavingTab({ token, user, admin, goTo }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [row, setRow] = useState(null);
  const settles = admin || user?.role === 'ACCOUNTS';
  const load = useCallback(async () => { try { setList((await api.get('/payroll/dues', token)).data); setErr(''); } catch (e) { setErr(e.message || 'Could not load.'); } }, [token]);
  useEffect(() => { load(); }, [load]);
  const undo = async (a, r) => {
    if (!window.confirm(`Undo ${rs(r.amount)}? ${r.writtenOff ? 'It is owed again.' : 'It is also taken out of the cash book.'}`)) return;
    try { await api.post(`/payroll/dues/advances/${a.id}/undo/${r.id}`, {}, token); setMsg('Undone.'); load(); } catch (e) { setErr(e.message); }
  };
  if (!list) return err ? <FormError>{err}</FormError> : <Empty>Loading…</Empty>;
  return (
    <div className="space-y-4">
      <div><p className="text-sm text-paper-600">To collect from people who are leaving or left</p><p className="font-display text-3xl font-bold tabular-nums text-ink-950">{rs(list.reduce((s, p) => s + p.owes, 0))}</p></div>
      <Notice>{msg}</Notice><FormError>{err}</FormError>
      {!list.length && <Empty>Nothing to settle. When someone leaves, their advance, charges and last salary show here.</Empty>}
      {list.map((p) => (
        <section key={p.id} aria-label={p.name} className="rounded-3xl bg-white p-5 ring-1 ring-paper-200">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0"><h2 className="break-words font-display text-lg font-bold text-ink-950">{p.name}</h2><p className="text-sm text-paper-600">{[roleName(p.role), p.code, p.lastDay && `${p.left ? 'left' : 'last day'} ${niceDay(p.lastDay)}`].filter(Boolean).join(', ')}</p></div>
            <Chip tone={p.clear ? 'go' : 'gold'}>{p.clear ? 'Settled' : p.owes ? `${rs(p.owes)} to collect` : 'Still open'}</Chip>
          </div>
          <ul className="mt-2 divide-y divide-paper-100">
            {p.advances.map((a) => (
              <Line key={a.id} title={`Advance of ${rs(a.amount)}`} sub={`Given ${niceDay(a.givenAt)}`} right={a.balance ? `${rs(a.balance)} left` : 'Paid back'}>
                {settles && a.received.map((r) => <button key={r.id} type="button" className={`${btnQuiet} h-10`} disabled={r.writtenOff && !admin} onClick={() => undo(a, r)}>Undo {rs(r.amount)}{r.writtenOff ? ' written off' : ' received'}</button>)}
                {settles && a.balance > 0 && <button type="button" className={`${btnPrimary} h-10`} onClick={() => setRow({ kind: 'advance', id: a.id, amount: a.balance, title: 'Advance', person: p.name })}>Settle</button>}
              </Line>
            ))}
            {p.charges.map((c) => (
              <Line key={c.id} title={`${c.item}: ${rs(c.amount)}`} sub={[c.reason, c.note].filter(Boolean).join('. ')} right={<Chip tone={CHARGE[c.status][1]}>{CHARGE[c.status][0]}</Chip>}>
                {settles && c.status === 'DUE' && <button type="button" className={`${btnPrimary} h-10`} onClick={() => setRow({ kind: 'charge', id: c.id, asset: c.asset, amount: c.amount, title: c.item, person: p.name })}>Settle</button>}
              </Line>
            ))}
            {p.unpaid.map((s) => <Line key={s.month} title={`Salary for ${s.label}`} sub="Approved, not paid yet" right={rs(s.net)}>{settles && <button type="button" className={`${btnPrimary} h-10`} onClick={() => goTo('pay')}>Pay salary</button>}</Line>)}
            {p.final.state === 'WAITING' && <Line title={`Final salary, ${p.final.label}`} sub="HR prepares it in Monthly salaries. What is left of an advance is taken from it." right="Not worked out yet" />}
            {p.notGiven > 0 && <Line title="An advance was asked for and not given" sub="Admin rejects it under Advances." right="Open" />}
          </ul>
        </section>
      ))}
      {row && <Settle row={row} token={token} admin={admin} onClose={() => setRow(null)} onDone={() => { setRow(null); setMsg('Saved.'); load(); }} />}
    </div>
  );
}
