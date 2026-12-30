import { faultName, inr } from '../../utils/settle';

const day = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });

// Red: money is still pending. Purple: some was given up. Green: nothing owed, nothing given up.
const LOOK = {
  due: ['Payment pending', 'bg-stop-50 ring-stop-200', 'bg-stop-600', 'text-stop-800'],
  settled: ['Settled before', 'bg-settle-50 ring-settle-200', 'bg-settle-600', 'text-settle-800'],
  clear: ['No dues', 'bg-go-50 ring-go-200', 'bg-go-600', 'text-go-800'],
};
export const RecordBadge = ({ record }) => {
  const [text, box, dot, ink] = LOOK[record.pending > 0 ? 'due' : record.settled > 0 ? 'settled' : 'clear'];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${box} ${ink}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />{text}</span>;
};

const Row = ({ label, value, tone = 'text-ink-950' }) => <div className="flex items-baseline justify-between gap-4"><dt className="text-paper-600">{label}</dt><dd className={`font-semibold tabular-nums ${tone}`}>{value}</dd></div>;

/** What this client ordered, paid, still owes and what was given up, with the reasons. */
export default function ClientRecord({ record: r }) {
  const faults = [['Our fault', r.ours], ['Client’s fault', r.client], ['Both', r.both], ['Fault not recorded', r.unknown]].filter(([, v]) => v > 0);
  return (
    <section aria-label="Client payment record" className="space-y-3 rounded-2xl bg-paper-50 p-4 text-sm ring-1 ring-paper-200">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-ink-950">Payment record</h3><RecordBadge record={r} /></div>
      <dl className="space-y-1.5">
        {r.orders !== undefined && <><Row label={`${r.orders} order${r.orders === 1 ? '' : 's'}`} value={inr(r.ordered)} /><Row label="Received" value={inr(r.received)} tone="text-go-700" /></>}
        <Row label="Pending" value={inr(r.pending)} tone={r.pending > 0 ? 'text-stop-700' : 'text-paper-600'} />
        <Row label="Settled (given up)" value={inr(r.settled)} tone={r.settled > 0 ? 'text-settle-700' : 'text-paper-600'} />
        {faults.map(([k, v]) => <div key={k} className="flex justify-between gap-4 pl-4 text-xs text-paper-600"><dt>{k}</dt><dd className="tabular-nums">{inr(v)}</dd></div>)}
      </dl>
      {r.owing?.length > 0 && (
        <ul className="space-y-1 border-t border-paper-200 pt-3">
          {r.owing.slice(0, 10).map((o) => <li key={o.order} className="flex justify-between gap-3"><span className="min-w-0 break-words text-paper-800">{o.orderNumber}<span className="block text-xs text-paper-600">{o.finished ? 'Work finished' : o.overdue ? `Delivery date passed, ${day(o.deliveryDate)}` : 'Work going on'}</span></span><b className="shrink-0 tabular-nums text-stop-700">{inr(o.due)}</b></li>)}
          {r.owing.length > 10 && <li className="text-xs text-paper-600">and {r.owing.length - 10} more</li>}
        </ul>
      )}
      {r.settlements?.length > 0 && (
        <ul className="space-y-2 border-t border-paper-200 pt-3">
          {r.settlements.slice(0, 10).map((s, i) => <li key={`${s.order}-${i}`} className="flex justify-between gap-3"><span className="min-w-0 break-words text-paper-800">{s.reason}<span className="block text-xs text-paper-600">{s.orderNumber}, {day(s.at)}. Fault: {faultName(s.fault)}</span></span><b className="shrink-0 tabular-nums text-settle-700">{inr(s.amount)}</b></li>)}
          {r.settlements.length > 10 && <li className="text-xs text-paper-600">and {r.settlements.length - 10} more</li>}
        </ul>
      )}
    </section>
  );
}
