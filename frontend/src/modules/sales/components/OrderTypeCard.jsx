import { useState } from 'react';
import { orderApi } from '../../../services/api';
import { BASE_ORDER_TYPES, RENEWAL_ORDER_TYPES, orderTypeKey, orderTypeName } from '../../../utils/orderTypes';
import { isTop } from '../../../utils/settle';
import { FormError } from '../../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../../finance/components/moneyUtils';

const mayChange = (user, order) => (isTop(user) || user?.role === 'BRANCH_HEAD')
  && order?.orderType !== 'Historical' && !['Cancelled', 'Canceled'].includes(order?.status);

/** Retail, corporate or agent. Management can correct it at any stage; the amounts stay as they are. */
export default function OrderTypeCard({ order, user, onChanged }) {
  const now = orderTypeKey(order.orderType);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(now);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await orderApi.changeType(order._id || order.id, type, user.token);
      setOpen(false);
      onChanged?.(r.data.orderType);
    } catch (x) { setError(x.message || 'It was not saved. Try again.'); }
    setBusy(false);
  };
  return (
    <section aria-label="Order type" className="rounded-2xl border border-paper-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-paper-900">Order type</h3>
          <p className="mt-0.5 break-words text-sm text-paper-700">{orderTypeName(order.orderType) || 'Not set'}</p>
        </div>
        {!open && mayChange(user, order) && <button type="button" className={`${btnQuiet} h-11 shrink-0`} onClick={() => { setType(now); setError(''); setOpen(true); }}>Change type</button>}
      </div>
      {open && (
        <form onSubmit={save} className="mt-3 space-y-3 border-t border-paper-100 pt-3">
          <select aria-label="New order type" className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
            {!now && <option value="">Pick a type</option>}
            <optgroup label="New client">{BASE_ORDER_TYPES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</optgroup>
            <optgroup label="Renewal">{RENEWAL_ORDER_TYPES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</optgroup>
          </select>
          <p className="text-xs text-paper-600">Only the type changes. Prices, GST and payments on this order stay the same.</p>
          <FormError>{error}</FormError>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" disabled={busy || !type || type === now} className={`${btnPrimary} h-11`}>{busy ? 'Saving…' : 'Save type'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
