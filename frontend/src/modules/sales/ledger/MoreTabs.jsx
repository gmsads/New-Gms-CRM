import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import ClientRecord from '../../../components/common/ClientRecord';
import Pager from '../../../components/ui/Pager';
import useApi from '../../../hooks/useApi';
import { btnQuiet } from '../../finance/components/moneyUtils';
import { money, niceDate } from './statementMath';

const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '');
const words = (s) => { const t = String(s || '').replace(/_/g, ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
const Empty = ({ children }) => <p className="px-4 py-14 text-center text-sm text-paper-600">{children}</p>;
const Chip = ({ tone = 'bg-paper-100 text-paper-800', children }) => <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{children}</span>;
const Row = ({ title, side, children }) => <li className="flex justify-between gap-4 px-4 py-3.5"><div className="min-w-0 space-y-0.5 text-sm text-paper-600"><p className="break-words text-sm font-semibold text-paper-900">{title}</p>{children}</div><div className="shrink-0 text-right text-sm text-paper-600">{side}</div></li>;

/** One page at a time from the server, with loading, error and page buttons. */
function Paged({ phone, what, company, size = 10, empty, children }) {
  const [page, setPage] = useState(1);
  const api = useApi(`/clients/mobile/${phone}/${what}?page=${page}&limit=${size}${company ? `&company=${encodeURIComponent(company)}` : ''}`);
  if (api.error) return <div className="px-4 py-12 text-center"><p role="alert" className="text-sm text-stop-700">{api.error}</p><button type="button" onClick={() => api.refetch()} className={`${btnQuiet} mt-3 h-11`}>Try again</button></div>;
  if (!api.data) return <p role="status" className="px-4 py-14 text-center text-sm text-paper-600">Loading…</p>;
  if (!api.data.data.length) return <Empty>{empty}</Empty>;
  return <><ul className={`divide-y divide-paper-100 ${api.loading ? 'opacity-60' : ''}`}>{api.data.data.map(children)}</ul>{api.data.total > size && <div className="border-t border-paper-200 p-4"><Pager page={page} size={size} total={api.data.total} onPage={setPage} busy={api.loading} /></div>}</>;
}

const PAY = { Verified: ['Received', 'bg-go-50 text-go-800'], Pending: ['Being checked', 'bg-gold-50 text-gold-800'], Rejected: ['Rejected', 'bg-stop-50 text-stop-800'] };
export function PaymentsTab({ orders, open }) {
  const [page, setPage] = useState(1);
  const all = orders.flatMap((o) => o.payments.map((p) => ({ ...p, o }))).sort((a, b) => b.date.localeCompare(a.date));
  if (!all.length) return <Empty>No payments yet.</Empty>;
  const now = Math.min(page, Math.ceil(all.length / 25));
  return <><ul className="divide-y divide-paper-100">{all.slice((now - 1) * 25, now * 25).map((p) => { const [w, tone] = PAY[p.status] || PAY.Pending; return (
    <Row key={p.id} title={niceDate(p.date) || 'Date not recorded'} side={<><p className={`text-base font-semibold tabular-nums ${p.status === 'Verified' ? 'text-go-700' : p.status === 'Rejected' ? 'text-paper-500 line-through' : 'text-gold-800'}`}>₹{money(p.amount)}</p><Chip tone={tone}>{w}</Chip></>}>
      <p>{[p.method, p.reference && `ref ${p.reference}`, p.number].filter(Boolean).join(', ')}</p><button type="button" onClick={() => open(p.o.id)} className="py-1 font-semibold text-ink-700 underline decoration-ink-200 underline-offset-4 hover:decoration-ink-600">{p.o.number}</button>
    </Row>); })}</ul>{all.length > 25 && <div className="border-t border-paper-200 p-4"><Pager page={now} size={25} total={all.length} onPage={setPage} /></div>}</>;
}

const Heading = ({ children }) => <h3 className="border-b border-paper-100 px-4 pb-2 pt-4 text-base font-semibold text-paper-900">{children}</h3>;
export const ProspectTab = (p) => (
  <>
    <Heading>Prospect</Heading>
    <Paged {...p} what="prospect" empty="This client was not entered as a prospect.">{(x) => (
      <Row key={x._id} title={x.company || x.name} side={<Chip>{x.stage || 'Prospect'}</Chip>}>
        <p>Entered on {day(x.createdDate || x.createdAt)}{x.source ? `, from ${x.source}` : ''}</p>{x.requirement?.service && <p className="break-words">Asked for {x.requirement.service}</p>}{x.assignedTo?.name && <p>With {x.assignedTo.name}</p>}{x.remarks && <p className="break-words">{x.remarks}</p>}
      </Row>)}</Paged>
    <Heading>Follow-ups</Heading>
    <Paged {...p} what="followups" empty="No follow-ups yet.">{(x) => (
      <Row key={x._id} title={words(x.type || 'Follow-up')} side={<><p>{day(x.date)}</p><Chip>{words(x.status)}</Chip></>}>{x.outcome && <p>{words(x.outcome)}</p>}{x.notes && <p className="break-words">{x.notes}</p>}{x.createdBy?.name && <p>By {x.createdBy.name}</p>}</Row>)}</Paged>
  </>
);
export const AppointmentsTab = (p) => <Paged {...p} what="appointments" empty="No appointments yet.">{(x) => (
  <Row key={x._id} title={x.meetingType || 'Appointment'} side={<><p>{day(x.date)}</p><p>{x.time}</p><Chip tone={x.status === 'SALE_CONFIRMED' ? 'bg-go-50 text-go-800' : ['LOST', 'CANCELLED'].includes(x.status) ? 'bg-stop-50 text-stop-800' : undefined}>{words(x.status)}</Chip></>}>
    {x.venue && <p className="break-words">{x.venue}</p>}<p>{[x.createdBy?.name && `Booked by ${x.createdBy.name}`, x.assignedTo?.name && `visit by ${x.assignedTo.name}`].filter(Boolean).join(', ')}</p>{(x.closingRemark || x.assigneeRemark || x.remark) && <p className="break-words">{x.closingRemark || x.assigneeRemark || x.remark}</p>}
  </Row>)}</Paged>;
export const TimelineTab = (p) => <Paged {...p} what="timeline" size={20} empty="Nothing recorded yet.">{(x, i) => <Row key={`${x._id}-${i}`} title={x.title} side={day(x.date)}>{x.description && <p className="break-words">{x.description}</p>}{x.user && x.user !== 'System' && <p>By {x.user}</p>}</Row>}</Paged>;
export const DocumentsTab = (p) => <Paged {...p} what="documents" empty="No files yet.">{(x, i) => <Row key={i} title={x.name} side={<a href={x.url} target="_blank" rel="noreferrer" className={`${btnQuiet} h-11`}><ExternalLink className="h-4 w-4" aria-hidden="true" /> Open</a>}><p>{x.type}, {day(x.date)}</p></Row>}</Paged>;

const Fact = ({ k, children }) => <div className="grid gap-0.5 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4"><dt className="text-sm text-paper-600">{k}</dt><dd className="min-w-0 break-words text-sm font-medium text-paper-900">{children || 'Not given'}</dd></div>;
export function DetailsTab({ data, billTo }) {
  const p = data.profile; const b = billTo || {};
  return (
    <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[1fr_24rem]">
      <dl className="divide-y divide-paper-100"><Fact k="Business">{b.company || p.company}</Fact><Fact k="Contact person">{b.name || p.name}</Fact><Fact k="Mobile">{[p.phone, p.alternatePhone].filter(Boolean).join(', ')}</Fact><Fact k="Email">{b.email || p.email}</Fact><Fact k="GST number">{b.gst || p.gst}</Fact><Fact k="Address">{b.address || p.city}</Fact><Fact k="Came from">{p.source}</Fact><Fact k="First contact">{day(p.firstSeen)}</Fact><Fact k="Handled by">{p.owner}</Fact></dl>
      {data.record?.orders > 0 && <div>{data.businesses.length > 1 && <p className="mb-2 text-sm text-paper-600">All {data.businesses.length} businesses on this number together</p>}<ClientRecord record={data.record} /></div>}
    </div>
  );
}
