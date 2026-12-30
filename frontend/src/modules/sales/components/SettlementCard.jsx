import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Handshake, Undo2 } from 'lucide-react';
import { orderApi } from '../../../services/api';
import Modal from '../../../components/ui/Modal';
import { Field, FormError } from '../../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../../finance/components/moneyUtils';
import { FAULTS, faultName, inr, limitOf } from '../../../utils/settle';

const SETTLERS = ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'ACCOUNTS', 'BRANCH_HEAD'];
const CLOSED = ['Draft', 'Pending_Approval', 'Cancelled', 'Canceled'];
const r2 = (n) => Math.round(n * 100) / 100;
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/** Give up a balance, or undo it. onDone(true) means it was only asked for: CEO or MD decides. */
export function SettleModal({ order, due, already = 0, undo, user, onClose, onDone }) {
  const { token } = user;
  const [fault, setFault] = useState('');
  const [amount, setAmount] = useState(String(due));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const typed = Number(amount) || 0;
  const id = order._id || order.id;
  const limit = limitOf(user);
  const over = !undo && r2(already + typed) > limit;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await (undo ? orderApi.undoSettle(id, undo._id, { reason }, token) : orderApi.settle(id, { amount: typed, reason, fault }, token));
      onDone(Boolean(r?.data?.requested));
    } catch (x) { setError(x.message || 'It was not saved. Try again.'); setBusy(false); }
  };
  return createPortal(
    <div className="relative z-[60]">
      <Modal open onClose={onClose} title={undo ? 'Undo settlement' : 'Settle balance'} size="sm">
        <form onSubmit={submit} className="space-y-4">
          {undo ? (
            <p className="text-sm text-paper-800"><b>{inr(undo.amount)}</b> goes back to the balance of order <b>{order.orderNumber}</b>, to be collected from the client.</p>
          ) : (
            <>
              <p className="text-sm text-paper-800">Use this when the client will not pay the balance of <b>{inr(due)}</b> on order <b>{order.orderNumber}</b>. The amount you give up is not counted as money received.</p>
              <Field label="Amount to give up (₹)" hint={typed > 0 && typed < due ? `The client still has to pay ${inr(r2(due - typed))}.` : 'Type less if the client will still pay a part.'}>
                <input autoFocus className={inputCls} type="number" inputMode="decimal" min="0.01" step="0.01" max={due} required value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <fieldset>
                <legend className="mb-1 text-xs font-semibold text-paper-700">Whose fault was it?</legend>
                <div className="grid grid-cols-3 gap-2">
                  {FAULTS.map(([key, name]) => (
                    <label key={key} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-2 text-center text-sm font-medium ring-1 focus-within:ring-2 focus-within:ring-ink-500 ${fault === key ? 'bg-settle-600 text-white ring-settle-600' : 'bg-white text-paper-800 ring-paper-300 hover:bg-paper-50'}`}>
                      <input type="radio" name="fault" value={key} required checked={fault === key} onChange={() => setFault(key)} className="sr-only" />{name}
                    </label>
                  ))}
                </div>
              </fieldset>
              {over && <p role="status" className="rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-900">Your limit is {inr(limit)} on one order. This goes to CEO and MD for approval, and the balance stays pending until then.</p>}
            </>
          )}
          <Field label="Reason"><textarea className={inputCls} rows={3} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnQuiet} onClick={onClose}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : undo ? 'Undo settlement' : over ? 'Send for approval' : `Settle ${inr(typed)}`}</button>
          </div>
        </form>
      </Modal>
    </div>,
    document.body,
  );
}

/** In order details: money given up on this order. Accounts and Admin can settle or undo; others only see it. */
export default function SettlementCard({ order, user, due, onChanged }) {
  const [open, setOpen] = useState(null); // 'new' or the settlement to undo
  const rows = [...(order.settlements || [])].reverse();
  const waiting = (order.settleRequests || []).find((q) => q.status === 'Waiting');
  const allowed = SETTLERS.includes(user?.role);
  const canUndo = (s) => allowed && !s.undoneAt && (limitOf(user) === Infinity || (!s.approvedBy && s.amount <= limitOf(user)));
  const canSettle = allowed && !waiting && due > 0 && !CLOSED.includes(order.status);
  if (!rows.length && !canSettle && !waiting) return null;
  return (
    <section className="rounded-2xl border border-paper-200 bg-white p-4" aria-label="Settlement">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="text-sm font-bold text-paper-900">Settlement</h3>
          {!rows.length && !waiting && <p className="mt-0.5 text-xs text-paper-600">Client will not pay the balance? Close it for less.</p>}
        </div>
        {canSettle && <button type="button" onClick={() => setOpen('new')} className={`${btnQuiet} h-11`}><Handshake className="h-4 w-4" /> Settle balance</button>}
      </div>
      {waiting && (
        <div className="mt-3 rounded-xl bg-settle-50 px-3 py-2.5 text-sm text-settle-800">
          <p className="font-semibold">{inr(waiting.amount)} is waiting for CEO or MD approval</p>
          <p className="mt-0.5 break-words text-xs">{waiting.reason}. Fault: {faultName(waiting.fault)}. Asked by {waiting.byName}, {day(waiting.at)}. Until then the balance stays pending.</p>
        </div>
      )}
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-paper-100">
          {rows.map((s) => (
            <li key={s._id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className={`text-sm font-bold tabular-nums ${s.undoneAt ? 'text-paper-500 line-through' : 'text-settle-700'}`}>{inr(s.amount)}</p>
                <p className="mt-0.5 break-words text-xs text-paper-600">{s.reason}</p>
                <p className="mt-0.5 text-xs text-paper-600">Fault: {faultName(s.fault)}</p>
                <p className="mt-0.5 text-xs text-paper-600">{s.byName || 'Accounts'}, {day(s.at)}{s.approvedByName ? `. Approved by ${s.approvedByName}` : ''}</p>
                {s.undoneAt && <p className="mt-0.5 break-words text-xs text-stop-700">Undone by {s.undoneByName || 'Accounts'}, {day(s.undoneAt)}: {s.undoneReason}</p>}
              </div>
              {canUndo(s) && <button type="button" onClick={() => setOpen(s)} className={`${btnQuiet} h-10 shrink-0`}><Undo2 className="h-4 w-4" /> Undo</button>}
            </li>
          ))}
        </ul>
      )}
      {open && <SettleModal order={order} due={r2(due)} already={rows.filter((s) => !s.undoneAt).reduce((t, s) => t + s.amount, 0)} undo={open === 'new' ? null : open} user={user} onClose={() => setOpen(null)} onDone={() => { setOpen(null); onChanged(); }} />}
    </section>
  );
}
