import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Handshake, Undo2 } from 'lucide-react';
import { orderApi } from '../../../services/api';
import Modal from '../../../components/ui/Modal';
import { Field, FormError } from '../../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../../finance/components/moneyUtils';

const SETTLERS = ['ADMIN', 'MD_CEO', 'CEO', 'MD', 'ACCOUNTS'];
const CLOSED = ['Draft', 'Pending_Approval', 'Cancelled', 'Canceled'];
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const r2 = (n) => Math.round(n * 100) / 100;
const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

function SettleModal({ order, due, undo, token, onClose, onDone }) {
  const [amount, setAmount] = useState(String(due));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const typed = Number(amount) || 0;
  const id = order._id || order.id;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await (undo ? orderApi.undoSettle(id, undo._id, { reason }, token) : orderApi.settle(id, { amount: typed, reason }, token));
      onDone();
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
            </>
          )}
          <Field label="Reason"><textarea className={inputCls} rows={3} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnQuiet} onClick={onClose}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : undo ? 'Undo settlement' : `Settle ${inr(typed)}`}</button>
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
  const allowed = SETTLERS.includes(user?.role);
  const canSettle = allowed && due > 0 && !CLOSED.includes(order.status);
  if (!rows.length && !canSettle) return null;
  return (
    <section className="rounded-2xl border border-paper-200 bg-white p-4" aria-label="Settlement">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="text-sm font-bold text-paper-900">Settlement</h3>
          {!rows.length && <p className="mt-0.5 text-xs text-paper-600">Client will not pay the balance? Close it for less.</p>}
        </div>
        {canSettle && <button type="button" onClick={() => setOpen('new')} className={`${btnQuiet} h-11`}><Handshake className="h-4 w-4" /> Settle balance</button>}
      </div>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-paper-100">
          {rows.map((s) => (
            <li key={s._id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className={`text-sm font-bold tabular-nums ${s.undoneAt ? 'text-paper-500 line-through' : 'text-paper-900'}`}>{inr(s.amount)}</p>
                <p className="mt-0.5 break-words text-xs text-paper-600">{s.reason}</p>
                <p className="mt-0.5 text-xs text-paper-600">{s.byName || 'Accounts'}, {day(s.at)}</p>
                {s.undoneAt && <p className="mt-0.5 break-words text-xs text-stop-700">Undone by {s.undoneByName || 'Accounts'}, {day(s.undoneAt)}: {s.undoneReason}</p>}
              </div>
              {allowed && !s.undoneAt && <button type="button" onClick={() => setOpen(s)} className={`${btnQuiet} h-10 shrink-0`}><Undo2 className="h-4 w-4" /> Undo</button>}
            </li>
          ))}
        </ul>
      )}
      {open && <SettleModal order={order} due={r2(due)} undo={open === 'new' ? null : open} token={user.token} onClose={() => setOpen(null)} onDone={() => { setOpen(null); onChanged(); }} />}
    </section>
  );
}
