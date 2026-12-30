import { useState } from 'react';
import { lineText, money, niceDate, servicesText } from './statementMath';

const rs = (n) => `₹${money(n)}`;
const th = 'px-4 py-3 text-left text-sm font-semibold text-paper-700';
const num = 'px-4 py-3 text-right text-sm tabular-nums whitespace-nowrap';
const link = 'text-left font-semibold text-ink-700 underline decoration-ink-200 underline-offset-4 hover:decoration-ink-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40 rounded';
const Bal = ({ n }) => (n > 0 ? <span className="font-semibold text-stop-700">{rs(n)}</span> : n < 0 ? <span className="font-semibold text-go-700">{rs(-n)} extra</span> : <span className="font-semibold text-go-700">₹0</span>);

function Orders({ s, open }) {
  const settled = s.total.settled > 0;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full">
          <thead className="border-b border-paper-200 bg-paper-50"><tr><th className={th}>S.No</th><th className={th}>Order no</th><th className={th}>Order date</th><th className={th}>Services</th><th className={`${th} !text-right`}>Debit<span className="block text-xs font-normal text-paper-600">Order value</span></th><th className={`${th} !text-right`}>Credit<span className="block text-xs font-normal text-paper-600">Paid</span></th>{settled && <th className={`${th} !text-right`}>Settled</th>}<th className={`${th} !text-right`}>Balance</th></tr></thead>
          <tbody className="divide-y divide-paper-100">
            {s.before && <tr className="bg-paper-50/60 text-paper-700"><td /><td colSpan={3} className="px-4 py-3 text-sm">{s.before.count} earlier order{s.before.count === 1 ? '' : 's'}, before {niceDate(s.from)}</td><td className={num}>{rs(s.before.value)}</td><td className={num}>{rs(s.before.paid)}</td>{settled && <td className={num}>{rs(s.before.settled)}</td>}<td className={num}><Bal n={s.before.balance} /></td></tr>}
            {s.orders.map((o, i) => (
              <tr key={o.id} className="align-top hover:bg-ink-50/40">
                <td className="px-4 py-3 text-sm tabular-nums text-paper-600">{i + 1}</td>
                <td className="whitespace-nowrap px-4 py-3 text-sm"><button type="button" onClick={() => open(o.id)} className={link}>{o.number || 'Order'}</button>{s.many && <span className="block max-w-48 whitespace-normal text-xs text-paper-600">{o.business}</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-sm text-paper-800">{niceDate(o.date)}</td>
                <td className="max-w-sm px-4 py-3 text-sm text-paper-800"><span className="line-clamp-2">{servicesText(o) || 'Not written'}</span></td>
                <td className={`${num} text-paper-900`}>{rs(o.value)}</td><td className={`${num} text-go-700`}>{rs(o.paid)}</td>{settled && <td className={`${num} text-settle-700`}>{o.settledNow ? rs(o.settledNow) : ''}</td>}<td className={num}><Bal n={o.balance} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-paper-300 bg-paper-50 font-semibold"><tr><td colSpan={4} className="px-4 py-3.5 text-sm text-paper-900">Total</td><td className={num}>{rs(s.total.value)}</td><td className={`${num} text-go-700`}>{rs(s.total.paid)}</td>{settled && <td className={`${num} text-settle-700`}>{rs(s.total.settled)}</td>}<td className={num}><Bal n={s.total.balance} /></td></tr></tfoot>
        </table>
      </div>
      <ul className="divide-y divide-paper-100 md:hidden">
        {s.before && <li className="flex justify-between gap-3 bg-paper-50 px-4 py-3 text-sm text-paper-700"><span>{s.before.count} earlier order{s.before.count === 1 ? '' : 's'}</span><Bal n={s.before.balance} /></li>}
        {s.orders.map((o, i) => (
          <li key={o.id}>
            <button type="button" onClick={() => open(o.id)} className="block w-full px-4 py-3.5 text-left active:bg-ink-50">
              <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words text-base font-semibold text-ink-700">{i + 1}. {o.number}</span><span className="shrink-0 text-sm text-paper-600">{niceDate(o.date)}</span></span>
              {s.many && <span className="block text-sm text-paper-800">{o.business}</span>}
              <span className="mt-0.5 line-clamp-2 text-sm text-paper-600">{servicesText(o)}</span>
              <span className={`mt-2 grid gap-2 text-sm ${o.settledNow ? 'grid-cols-2' : 'grid-cols-3'}`}>
                <span><span className="block text-xs text-paper-600">Value</span><span className="font-semibold tabular-nums text-paper-900">{rs(o.value)}</span></span>
                <span><span className="block text-xs text-paper-600">Paid</span><span className="font-semibold tabular-nums text-go-700">{rs(o.paid)}</span></span>
                {o.settledNow > 0 && <span><span className="block text-xs text-paper-600">Settled</span><span className="font-semibold tabular-nums text-settle-700">{rs(o.settledNow)}</span></span>}
                <span><span className="block text-xs text-paper-600">Balance</span><span className="tabular-nums"><Bal n={o.balance} /></span></span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function ByDate({ s, open }) {
  const side = (n) => (Math.abs(n) < 0.005 ? '₹0' : `${rs(Math.abs(n))} ${n > 0 ? 'Dr' : 'Cr'}`);
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full">
          <thead className="border-b border-paper-200 bg-paper-50"><tr><th className={th}>S.No</th><th className={th}>Date</th><th className={th}>Details</th><th className={th}>Order no</th><th className={`${th} !text-right`}>Debit</th><th className={`${th} !text-right`}>Credit</th><th className={`${th} !text-right`}>Balance</th></tr></thead>
          <tbody className="divide-y divide-paper-100">
            {s.from && <tr className="bg-paper-50/60"><td /><td className="px-4 py-3 text-sm text-paper-700">{niceDate(s.from)}</td><td colSpan={4} className="px-4 py-3 text-sm text-paper-700">Opening balance</td><td className={num}>{side(s.opening)}</td></tr>}
            {s.entries.map((e, i) => (
              <tr key={i} className="align-top hover:bg-ink-50/40"><td className="px-4 py-3 text-sm tabular-nums text-paper-600">{i + 1}</td><td className="whitespace-nowrap px-4 py-3 text-sm text-paper-800">{niceDate(e.date) || 'Not recorded'}</td><td className="px-4 py-3 text-sm text-paper-800">{lineText(e)}</td><td className="whitespace-nowrap px-4 py-3 text-sm"><button type="button" onClick={() => open(e.order.id)} className={link}>{e.order.number}</button></td><td className={num}>{e.debit ? rs(e.debit) : ''}</td><td className={`${num} ${e.kind === 'settled' ? 'text-settle-700' : 'text-go-700'}`}>{e.credit ? rs(e.credit) : ''}</td><td className={`${num} font-semibold`}>{side(e.balance)}</td></tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-paper-300 bg-paper-50 font-semibold"><tr><td colSpan={4} className="px-4 py-3.5 text-sm text-paper-900">Closing balance</td><td className={num}>{rs(s.period.debit)}</td><td className={num}>{rs(s.period.credit)}</td><td className={num}>{side(s.total.balance)}</td></tr></tfoot>
        </table>
      </div>
      <ul className="divide-y divide-paper-100 md:hidden">
        {s.from && <li className="flex justify-between gap-3 bg-paper-50 px-4 py-3 text-sm text-paper-700"><span>Opening balance</span><b className="tabular-nums">{side(s.opening)}</b></li>}
        {s.entries.map((e, i) => (
          <li key={i}><button type="button" onClick={() => open(e.order.id)} className="flex w-full justify-between gap-3 px-4 py-3 text-left active:bg-ink-50"><span className="min-w-0"><span className="block text-sm font-semibold text-paper-900">{lineText(e)}</span><span className="block text-sm text-paper-600">{niceDate(e.date) || 'Not recorded'}, <span className="text-ink-700">{e.order.number}</span></span></span><span className="shrink-0 text-right text-sm tabular-nums"><b className={e.kind === 'order' ? 'text-paper-900' : e.kind === 'settled' ? 'text-settle-700' : 'text-go-700'}>{e.credit ? `- ${rs(e.credit)}` : `+ ${rs(e.debit)}`}</b><span className="block text-paper-600">{side(e.balance)}</span></span></button></li>
        ))}
      </ul>
      <p className="border-t border-paper-100 px-4 py-3 text-sm text-paper-600">Dr: the client has to pay this. Cr: the client has paid this much extra.</p>
    </>
  );
}

export default function LedgerTab({ s, open, children }) {
  const [view, setView] = useState('orders');
  const notes = [s.waiting > 0 && `${rs(s.waiting)} is received but not checked by accounts yet, so it is not counted here.`, s.extra > 0 && s.due > 0 && `${rs(s.extra)} paid extra on some orders is taken off the balance. The unpaid orders alone come to ${rs(s.due)}.`, s.cancelledPaid > 0 && `${rs(s.cancelledPaid)} was paid on cancelled orders. It is not counted here.`].filter(Boolean);
  return (
    <>
      <div className="flex flex-col gap-3 border-b border-paper-200 p-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div role="group" aria-label="Show the ledger" className="grid w-full grid-cols-2 gap-1 rounded-xl bg-paper-100 p-1 sm:w-auto">{[['orders', 'Order wise'], ['date', 'Date wise']].map(([k, n]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`h-10 rounded-lg px-5 text-sm font-semibold ${view === k ? 'bg-white text-ink-800 shadow-sm' : 'text-paper-700 hover:text-paper-900'}`}>{n}</button>)}</div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">{children}</div>
      </div>
      {!s.total.count ? <p className="px-4 py-14 text-center text-sm text-paper-600">No orders in these dates.</p> : view === 'orders' ? <Orders s={s} open={open} /> : <ByDate s={s} open={open} />}
      {notes.length > 0 && <ul className="space-y-1 border-t border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-900">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {s.left.length > 0 && (
        <details className="border-t border-paper-200"><summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-sm font-semibold text-paper-700">{s.left.length} order{s.left.length === 1 ? '' : 's'} not counted</summary>
          <ul className="divide-y divide-paper-100 border-t border-paper-100">{s.left.map((o) => <li key={o.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 text-sm"><span><button type="button" onClick={() => open(o.id)} className={link}>{o.number || 'Order'}</button><span className="ml-3 text-paper-600">{niceDate(o.date)}, {o.why.toLowerCase()}</span></span><span className="tabular-nums text-paper-700">{rs(o.value)}</span></li>)}</ul>
        </details>
      )}
    </>
  );
}
