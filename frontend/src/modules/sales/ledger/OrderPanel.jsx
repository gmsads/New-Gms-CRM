import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, X } from 'lucide-react';
import { PeopleLines } from '../../../components/common/OrderPeople';
import useApi from '../../../hooks/useApi';
import { btnPrimary } from '../../finance/components/moneyUtils';
import StatementPreview from './StatementPreview';
import { iconBtn, useTopWindow } from './sheet';
import { money, niceDate } from './statementMath';

const rs = (n) => `₹${money(n)}`;
const STATUS = { Verified: ['Received', 'bg-go-50 text-go-800'], Pending: ['Being checked', 'bg-gold-50 text-gold-800'], Rejected: ['Rejected', 'bg-stop-50 text-stop-800'] };
const STAGE = { Completed: 'text-go-700', 'Service pending': 'text-ink-700', Printing: 'text-ink-700', Design: 'text-gold-800' };

const Fact = ({ k, children }) => <div className="min-w-0"><dt className="text-xs text-paper-600">{k}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-paper-900">{children}</dd></div>;
const Line = ({ k, v, tone = 'text-paper-900', big }) => <div className={`flex items-baseline justify-between gap-4 ${big ? 'border-t border-paper-200 pt-2.5 text-base font-semibold' : 'text-sm'}`}><dt className={big ? 'text-paper-900' : 'text-paper-600'}>{k}</dt><dd className={`font-semibold tabular-nums ${tone}`}>{v}</dd></div>;

function Body({ o, people }) {
  const qty = o.services.length;
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-4">
        <Fact k="Order date">{niceDate(o.date) || 'Not recorded'}</Fact>
        <Fact k="Status">{o.why || String(o.status || '').replace(/_/g, ' ')}</Fact>
        {o.deliveredAt ? <Fact k="Delivered on">{niceDate(o.deliveredAt)}</Fact> : o.deliveryDate && <Fact k="Delivery date">{niceDate(o.deliveryDate)}</Fact>}
        {o.poNumber && <Fact k="PO number">{o.poNumber}</Fact>}
      </dl>

      <section>
        <h3 className="text-base font-semibold text-paper-900">{qty} {qty === 1 ? 'service' : 'services'} in this order</h3>
        <ul className="mt-2 divide-y divide-paper-100 rounded-2xl ring-1 ring-paper-200">
          {o.services.map((s, i) => (
            <li key={i} className="flex justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-paper-900">{s.name || 'Service'}</p>
                {s.note && <p className="break-words text-sm text-paper-600">{s.note}</p>}
                <p className="mt-0.5 text-sm text-paper-600">{money(s.quantity)} {s.unit} at {rs(s.price)}{s.discount ? `, ${s.discount}% off` : ''}{s.gstRate ? `, GST ${s.gstRate}%` : ''}</p>
                {!o.why && <p className={`mt-0.5 text-sm font-semibold ${STAGE[s.stage] || 'text-paper-700'}`}>{s.stage}{s.doneOn ? ` on ${niceDate(s.doneOn)}` : ''}</p>}
              </div>
              <p className="shrink-0 text-sm font-semibold tabular-nums text-paper-900">{rs(s.amount)}</p>
            </li>
          ))}
          {!qty && <li className="px-4 py-3 text-sm text-paper-600">No services are written on this order.</li>}
        </ul>
      </section>

      <section>
        <h3 className="text-base font-semibold text-paper-900">Payments</h3>
        {o.payments.length + o.settlements.length === 0 ? <p className="mt-2 rounded-2xl bg-paper-50 px-4 py-3 text-sm text-paper-600">No payment received yet.</p> : (
          <ul className="mt-2 divide-y divide-paper-100 rounded-2xl ring-1 ring-paper-200">
            {o.payments.map((p) => { const [word, tone] = STATUS[p.status] || STATUS.Pending; return (
              <li key={p.id} className="flex justify-between gap-4 px-4 py-3">
                <div className="min-w-0"><p className="text-sm font-semibold text-paper-900">{niceDate(p.date) || 'Date not recorded'}</p><p className="break-words text-sm text-paper-600">{[p.method, p.reference && `ref ${p.reference}`, p.number].filter(Boolean).join(', ')}</p></div>
                <div className="shrink-0 text-right"><p className={`text-sm font-semibold tabular-nums ${p.status === 'Verified' ? 'text-go-700' : 'text-paper-600'} ${p.status === 'Rejected' ? 'line-through' : ''}`}>{rs(p.amount)}</p><span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{word}</span></div>
              </li>); })}
            {o.settlements.map((s, i) => <li key={`s${i}`} className="flex justify-between gap-4 px-4 py-3"><div><p className="text-sm font-semibold text-paper-900">{niceDate(s.date)}</p><p className="text-sm text-paper-600">Settled, not to be paid</p></div><p className="shrink-0 text-sm font-semibold tabular-nums text-settle-700">{rs(s.amount)}</p></li>)}
          </ul>
        )}
      </section>

      <dl className="space-y-2 rounded-2xl bg-paper-50 p-4 ring-1 ring-paper-200">
        <Line k="Order value" v={rs(o.value)} />
        <Line k="Paid" v={rs(o.received)} tone="text-go-700" />
        {o.settled > 0 && <Line k="Settled" v={rs(o.settled)} tone="text-settle-700" />}
        {o.extra > 0 ? <Line big k="Paid extra" v={rs(o.extra)} tone="text-go-700" /> : <Line big k="Balance to pay" v={rs(o.due)} tone={o.due > 0 ? 'text-stop-700' : 'text-go-700'} />}
      </dl>
      {people && <PeopleLines order={{ people }} className="text-sm text-paper-600" />}
    </div>
  );
}

/** One order from the ledger: when it came, what it had, every payment with its day, and what is left. */
export default function OrderPanel({ data, orderId, onClose }) {
  const [paper, setPaper] = useState(false);
  const first = useTopWindow(onClose, !paper);
  const o = data?.orders.find((x) => x.id === orderId);
  return createPortal(
    <div className="fixed inset-0 z-[75] flex items-end justify-end sm:items-stretch" role="dialog" aria-modal="true" aria-labelledby="ledger-order">
      <div className="absolute inset-0 modal-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-h-none sm:w-[30rem] sm:rounded-none motion-safe:animate-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-200 sm:motion-safe:slide-in-from-right-8">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-paper-200 py-3 pl-5 pr-3">
          <div className="min-w-0 pt-1"><h2 id="ledger-order" className="break-words text-xl font-semibold tracking-tight text-ink-950">{o ? o.number || 'Order' : 'Order'}</h2>{o && <p className="break-words text-sm text-paper-600">{o.business}</p>}</div>
          <button ref={first} type="button" onClick={onClose} aria-label="Close order" className={iconBtn}><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{o ? <Body o={o} people={data.people?.[o.id]} /> : <p className="text-sm text-paper-600">This order is no longer in the ledger.</p>}</div>
        {o?.counted && <footer className="shrink-0 border-t border-paper-200 p-4"><button type="button" onClick={() => setPaper(true)} className={`${btnPrimary} h-11 w-full`}><FileText className="h-4 w-4" aria-hidden="true" /> PDF of this order</button></footer>}
      </div>
      {paper && <StatementPreview data={data} orderId={orderId} onClose={() => setPaper(false)} />}
    </div>, document.body);
}

/** For screens that have only the phone number: loads the ledger, then shows the order or the whole paper. */
export function LedgerQuick({ phone, orderId, onClose }) {
  const api = useApi(`/clients/mobile/${phone}/statement`);
  const data = api.data?.data;
  if (data) return orderId ? <OrderPanel data={data} orderId={orderId} onClose={onClose} /> : <StatementPreview data={data} onClose={onClose} />;
  return createPortal(
    <div className="fixed inset-0 z-[75] grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Opening ledger">
      <div className="absolute inset-0 modal-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
        <p role={api.error ? 'alert' : 'status'} className="text-sm text-paper-800">{api.error || 'Opening…'}</p>
        {api.error && <button type="button" onClick={() => api.refetch()} className={`${btnPrimary} mt-4 h-11`}>Try again</button>}
      </div>
    </div>, document.body);
}
