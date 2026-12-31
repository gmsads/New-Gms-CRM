import { Calendar, Check, Edit, FileText, IndianRupee, ShieldCheck, Trash2, AlertTriangle, Users } from 'lucide-react';
import ClientNameLink from '../../../components/common/ClientNameLink';
import { PeopleLines } from '../../../components/common/OrderPeople';
import { orderDelivery } from '../../../utils/deliveryUtils';
import { getOrderProgress } from './orderProgress';
import { orderDay } from '../../../utils/customer';

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

const TONE = {
  done: 'bg-go-50 text-go-700 ring-go-200',
  warn: 'bg-gold-50 text-gold-800 ring-gold-200',
  work: 'bg-ink-50 text-ink-700 ring-ink-200',
  due: 'bg-stop-50 text-stop-700 ring-stop-200',
  settled: 'bg-settle-50 text-settle-700 ring-settle-200',
};

/**
 * One order, laid out for a sales executive: who it is for, where the job is,
 * how much is still to collect, and the next thing to do.
 */
const OrderCard = ({ order, innerRef, canModify, canEdit, showExec, isVerifier, onView, onUploadPayment, onEdit, onDelete, onVerify }) => {
  const p = getOrderProgress(order);
  const company = order.clientSnapshot?.company;
  const contact = order.clientSnapshot?.name || (typeof order.client === 'string' ? order.client : '') || '';
  const delivery = orderDelivery(order);
  // Sales people see the names on their own orders only when a second person is involved.
  const showPeople = showExec || !!order.people?.handler || !!order.people?.needsPerson;
  // Closed at a field executive's meeting: the sales credit is shared with them.
  const fieldName = order.fieldExec?.name || '';
  const fieldPct = Math.round((order.fieldShare || 0) * 100);
  const createdRaw = orderDay(order);
  const created = createdRaw ? new Date(createdRaw) : null;

  return (
    <article
      ref={innerRef}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-paper-200 bg-white shadow-[0_1px_2px_rgb(20_22_58/0.06),0_8px_24px_-12px_rgb(20_22_58/0.18)]"
    >
      {/* Left edge shows overall state at a glance */}
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${p.tone === 'due' ? 'bg-stop-500' : p.tone === 'settled' ? 'bg-settle-600' : p.completed ? 'bg-go-500' : p.attention ? 'bg-gold-500' : 'bg-ink-600'}`} />

      {/* Who and what */}
      <button type="button" onClick={() => onView?.(order)} className="text-left px-4 pt-4 pb-3 pl-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 rounded-t-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 className="text-[15px] font-bold leading-snug text-paper-900 line-clamp-2">
              <ClientNameLink
                clientId={order.client?._id || order.client || order.prospect?._id || order.prospect}
                phone={order.clientSnapshot?.phone || order.client?.phone || order.prospect?.phone}
                clientName={company || contact || 'Unknown client'}
                company={company}
                className="!text-paper-900 !font-bold hover:!text-ink-700"
              />
            </h4>
            {company && contact && <p className="mt-0.5 truncate text-xs text-paper-500">{contact}</p>}
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${TONE[p.tone]}`}>
            {p.stageLabel}
          </span>
        </div>
        <div className="mt-2 flex min-w-0 items-center gap-2 text-[11px] text-paper-500">
          <span className="truncate font-mono font-semibold text-ink-700">{order.orderNumber || order.id}</span>
          {created && <span className="shrink-0">{created.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>}
          {order.orderType && <span className="shrink-0 rounded bg-paper-100 px-1.5 py-0.5 font-medium capitalize text-paper-600">{order.orderType}</span>}
        </div>
      </button>

      {/* Job progress */}
      <ol className="mx-4 ml-5 grid grid-cols-5 gap-1 border-t border-paper-100 pt-3" aria-label="Order progress">
        {p.steps.map((s) => (
          <li key={s.key} className="flex flex-col items-center gap-1 text-center" aria-current={s.state === 'current' ? 'step' : undefined}>
            <span className="relative flex w-full items-center">
              <span className={`h-0.5 flex-1 ${s.first ? 'opacity-0' : s.state === 'todo' ? 'bg-paper-200' : 'bg-go-400'}`} />
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                s.state === 'done' ? 'bg-go-500 text-white'
                  : s.state === 'current' ? 'bg-white ring-2 ring-ink-600'
                    : 'bg-paper-100 ring-1 ring-paper-200'}`}
              >
                {s.state === 'done' ? <Check className="h-3 w-3" strokeWidth={3} /> : s.state === 'current' ? <span className="h-1.5 w-1.5 rounded-full bg-ink-600" /> : null}
              </span>
              <span className={`h-0.5 flex-1 ${s.last ? 'opacity-0' : s.state === 'done' ? 'bg-go-400' : 'bg-paper-200'}`} />
            </span>
            <span className={`text-[10px] leading-tight ${s.state === 'current' ? 'font-bold text-ink-700' : s.state === 'done' ? 'text-paper-600' : 'text-paper-400'}`}>{s.label}</span>
          </li>
        ))}
      </ol>

      {/* Money */}
      <div className="mx-4 ml-5 mt-3 rounded-xl bg-paper-50 px-3 py-2.5">
        <dl className="grid grid-cols-3 gap-2">
          <div>
            <dt className="text-[10px] font-medium text-paper-500">Order value</dt>
            <dd className="text-sm font-bold tabular-nums text-paper-900">{inr(p.total)}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-medium text-paper-500">Received</dt>
            <dd className="text-sm font-bold tabular-nums text-go-700">{inr(p.paid)}</dd>
          </div>
          <div className="text-right">
            <dt className="text-[10px] font-medium text-paper-500">To collect</dt>
            <dd className={`text-sm font-bold tabular-nums ${p.due > 0 ? 'text-stop-600' : 'text-paper-400'}`}>{inr(p.due)}</dd>
          </div>
        </dl>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-200" role="progressbar" aria-valuenow={p.paidPct} aria-valuemin={0} aria-valuemax={100} aria-label="Payment collected">
          <div className="h-full rounded-full bg-go-500" style={{ width: `${p.paidPct}%` }} />
        </div>
        <p className="mt-1 text-[10px] text-paper-500">{p.paidPct}% collected{p.settled > 0 && <span className="font-semibold text-settle-700">, {inr(p.settled)} settled</span>}</p>
      </div>

      {/* Delivery, owner and anything waiting on someone */}
      {showPeople && <PeopleLines order={order} className="mx-4 ml-5 mt-3 text-xs text-paper-600" />}
      {(delivery || fieldName || order.verificationStatus === 'Verified') && (
      <div className="mx-4 ml-5 mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
        {delivery && (
          <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${delivery.color}`}>
            <Calendar className="h-3 w-3" />
            {new Date(order.deliveryDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}: {delivery.label}
          </span>
        )}
        {fieldName && fieldPct > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-gold-50 px-2 py-0.5 font-medium text-gold-800" title={`Closed at ${fieldName}'s meeting. ${fieldPct}% of the value counts to their target, the rest to the sales executive's.`}>
            <Users className="h-3 w-3" /> Shared {fieldPct}% with {fieldName}
          </span>
        )}
        {order.verificationStatus === 'Verified' && (
          <span className="inline-flex items-center gap-1 rounded-md bg-go-50 px-2 py-0.5 font-medium text-go-700" title={`Verified by ${order.verifiedByName || 'manager'}`}>
            <ShieldCheck className="h-3 w-3" /> Verified
          </span>
        )}
      </div>
      )}
      {p.alerts.length > 0 && (
        <ul className="mx-4 ml-5 mt-2 space-y-1">
          {p.alerts.map((a) => (
            <li key={a} className="flex items-center gap-1.5 rounded-lg bg-gold-50 px-2.5 py-1.5 text-[11px] font-semibold text-gold-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {a}
            </li>
          ))}
        </ul>
      )}

      {/* Actions */}
      <div aria-hidden className="min-h-4 flex-1" />
      <div className="flex items-center gap-2 border-t border-paper-100 bg-paper-50/60 px-4 py-3 pl-5 print:hidden">
        <button type="button" onClick={() => onView?.(order)} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink-700 px-3 text-xs font-semibold text-white shadow-sm hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 focus-visible:ring-offset-1">
          <FileText className="h-4 w-4" /> Details
        </button>
        {onUploadPayment && p.due > 0 && (
          <button type="button" onClick={() => onUploadPayment?.(order)} className="flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 hover:bg-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400">
            <IndianRupee className="h-4 w-4" /> Payment
          </button>
        )}
        {canModify && (
          <>
            {canEdit && <button type="button" onClick={() => onEdit?.(order)} aria-label="Edit order" title="Edit order" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-paper-200 bg-white text-paper-600 hover:bg-paper-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400">
              <Edit className="h-4 w-4" />
            </button>}
            <button type="button" onClick={() => onDelete?.(order)} aria-label="Delete order" title="Delete order" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stop-100 bg-white text-stop-600 hover:bg-stop-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stop-300">
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
      {isVerifier && order.verificationStatus === 'Pending' && (
        <div className="px-4 pb-3 pl-5 bg-paper-50/60">
          <button type="button" onClick={() => onVerify?.(order)} className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-go-600 text-xs font-bold text-white hover:bg-go-700">
            <ShieldCheck className="h-4 w-4" /> Verify order
          </button>
        </div>
      )}
    </article>
  );
};

export default OrderCard;
