import { useState } from 'react';
import { Info, Plus, Undo2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, List, Loaded, Page } from './parts';
import { day, rs, useFilters } from './reviewUtils';

const ASKERS = ['ACCOUNTS', 'ADMIN', 'MD_CEO', 'CEO', 'MD'];
const DECIDERS = ['ADMIN', 'MD_CEO', 'CEO', 'MD'];
const STATUS = { PENDING: ['gold', 'Waiting for Admin'], APPROVED: ['go', 'Approved'], REJECTED: ['stop', 'Rejected'], WITHDRAWN: ['plain', 'Taken back'] };
const keyOf = (r) => `${r.orderId}${r.receiptId}`;

function AskModal({ onClose, onDone, token }) {
  const { f, set, query } = useFilters({ status: 'Verified' });
  const list = useApi(`/finance-review/transactions?${query}&limit=8`);
  const [pick, setPick] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = (list.data?.rows || []).filter((r) => r.paymentType !== 'Refund');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.post('/finance-review/refunds', { orderId: pick.orderId, receiptId: pick.receiptId, amount, reason }, token);
      onDone('Sent to Admin. No money has moved.');
    } catch (x) { setError(x.message || 'It was not saved.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Ask for a refund" size="sm">
      {!pick ? (
        <div className="space-y-3">
          <Field label="Which payment?" hint="Only verified payments can be refunded.">
            <input autoFocus type="search" className={inputCls} placeholder="Order number or client" maxLength={100} value={f.search} onChange={(e) => set({ search: e.target.value })} />
          </Field>
          <FormError>{list.error}</FormError>
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={keyOf(r)}>
                <button type="button" onClick={() => { setPick(r); setAmount(String(r.amount)); }} className="flex w-full items-center justify-between gap-3 rounded-xl p-3 text-left text-sm ring-1 ring-paper-200 hover:bg-paper-50">
                  <span className="min-w-0"><b className="block text-ink-950">{r.orderNumber}</b><span className="block break-words text-xs text-paper-600">{r.company || r.clientName}, {day(r.receivedAt)}</span></span>
                  <b className="shrink-0 tabular-nums">{rs(r.amount)}</b>
                </button>
              </li>
            ))}
          </ul>
          {list.data && !rows.length && <p className="py-4 text-center text-sm text-paper-600">No verified payment matches.</p>}
          {list.data?.total > 8 && <p className="text-xs text-paper-600">Showing the latest 8. Search to find others.</p>}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-paper-50 p-3 text-sm">
            <span className="min-w-0 break-words"><b>{pick.orderNumber}</b>, {pick.company || pick.clientName}<br /><span className="text-paper-600">Paid {rs(pick.amount)} on {day(pick.receivedAt)}</span></span>
            <button type="button" className="shrink-0 font-semibold text-ink-700 underline" onClick={() => { setPick(null); setError(''); }}>Change</button>
          </div>
          <Field label="Amount to return (₹)" hint={`Up to ${rs(pick.amount)}`}>
            <input className={inputCls} type="number" inputMode="decimal" min="0.01" step="0.01" max={pick.amount} required value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Why?"><textarea className={inputCls} rows={3} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Sending…' : 'Send to Admin'}</button></div>
        </form>
      )}
    </Modal>
  );
}

function DecideModal({ row, yes, onClose, onDone, token }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.patch(`/finance-review/refunds/${row._id}`, { decision: yes ? 'APPROVED' : 'REJECTED', decisionNote: note }, token);
      onDone(yes ? 'Approved. No money has moved: Accounts still has to pay it back.' : 'Rejected.');
    } catch (x) { setError(x.message || 'It was not saved.'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={yes ? 'Approve refund' : 'Reject refund'} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-paper-800"><b>{rs(row.amountPaise / 100)}</b> on order <b>{row.orderNumber}</b>, asked by {row.requestedBy?.name || 'someone'}.<br />Reason: {row.reason}</p>
        <Field label={yes ? 'Note' : 'Why not?'}><textarea autoFocus className={inputCls} rows={3} required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : yes ? 'Approve' : 'Reject'}</button></div>
      </form>
    </Modal>
  );
}

export default function Refunds() {
  const { user } = useAuth();
  const { f, set, query } = useFilters();
  const list = useApi(`/finance-review/refunds?${query}`);
  const [asking, setAsking] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const [done, setDone] = useState('');
  const [failed, setFailed] = useState('');
  const finish = (msg) => { setFailed(''); setAsking(false); setDeciding(null); setDone(msg); list.refetch(); };
  const mine = (r) => String(r.requestedBy?._id) === String(user?._id || user?.id);
  const takeBack = async (r) => {
    if (!window.confirm(`Take back this refund request of ${rs(r.amountPaise / 100)}?`)) return;
    try { await api.patch(`/finance-review/refunds/${r._id}`, { decision: 'WITHDRAWN' }, user?.token); finish('Request taken back.'); } catch (x) { setDone(''); setFailed(x.message || 'It was not saved.'); }
  };
  const decides = DECIDERS.includes(user?.role);
  return (
    <Page icon={Undo2} title="Refunds" text="Accounts asks, Admin decides" onRefresh={list.refetch}
      action={ASKERS.includes(user?.role) && <button type="button" className={`${btnPrimary} h-11`} onClick={() => { setDone(''); setAsking(true); }}><Plus className="h-4 w-4" />Ask for a refund</button>}>
      <p className="flex gap-2 rounded-2xl bg-ink-50 px-4 py-3 text-sm text-ink-800"><Info className="mt-0.5 h-4 w-4 shrink-0" />This page records the request and the decision only. It does not send money, and it does not change the order balance or the cash book.</p>
      {done && <p role="status" className="rounded-2xl bg-go-50 px-4 py-3 text-sm text-go-800">{done}</p>}
      <FormError>{failed}</FormError>
      <Loaded api={list}>
        <List rows={list.data?.rows || []} rowKey={(r) => r._id} page={f.page} total={list.data?.total || 0} onPage={(page) => set({ page })} empty="No refunds have been asked for."
          cols={[
            ['Order', (r) => <><b className="text-ink-950">{r.orderNumber}</b><div className="text-xs text-paper-600">{day(r.createdAt)}, {r.requestedBy?.name || '—'}</div></>, { head: true }],
            ['Amount', (r) => <><b className="text-ink-950">{rs(r.amountPaise / 100)}</b>{r.amountPaise < r.receiptAmountPaise && <div className="text-xs text-paper-600">of {rs(r.receiptAmountPaise / 100)}</div>}</>, { right: true, head: true }],
            ['Reason', (r) => r.reason],
            ['Status', (r) => <Chip tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Chip>],
            ['Decision', (r) => (r.status === 'WITHDRAWN' ? '—' : r.status !== 'PENDING' ? `${r.decidedBy?.name || ''}: ${r.decisionNote || ''}`
              : mine(r) ? <button type="button" className={btnQuiet} onClick={() => takeBack(r)}>Take back</button> : !decides ? '—' : (
                <span className="flex justify-end gap-2 md:justify-start">
                  <button type="button" className={btnPrimary} onClick={() => setDeciding({ row: r, yes: true })}>Approve</button>
                  <button type="button" className={btnQuiet} onClick={() => setDeciding({ row: r, yes: false })}>Reject</button>
                </span>
              ))],
          ]} />
      </Loaded>
      {asking && <AskModal token={user?.token} onClose={() => setAsking(false)} onDone={finish} />}
      {deciding && <DecideModal {...deciding} token={user?.token} onClose={() => setDeciding(null)} onDone={finish} />}
    </Page>
  );
}
