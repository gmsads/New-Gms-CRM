import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, FileSpreadsheet, FileText, MessageCircle, Phone, Printer } from 'lucide-react';
import DateRangeFields from '../../../components/ui/DateRangeFields';
import useApi from '../../../hooks/useApi';
import { dial } from '../../calls/openCall';
import { btnPrimary, btnQuiet, inputCls } from '../../finance/components/moneyUtils';
import LedgerTab from '../ledger/LedgerTab';
import { AppointmentsTab, DetailsTab, DocumentsTab, PaymentsTab, ProspectTab, TimelineTab } from '../ledger/MoreTabs';
import OrderPanel from '../ledger/OrderPanel';
import StatementPreview from '../ledger/StatementPreview';
import { balanceWord, clientName, makeStatement, money, niceDate, periodsFor } from '../ledger/statementMath';
import { fileName } from '../ledger/statementPdf';

const rs = (n) => `₹${money(n)}`;
const TABS = [['ledger', 'Ledger'], ['payments', 'Payments'], ['prospect', 'Prospect history'], ['appointments', 'Appointments'], ['timeline', 'Timeline'], ['documents', 'Files'], ['details', 'Client details']];
// Four to a row on a phone, with the icon above the word.
const small = `${btnQuiet} min-h-14 !flex-col !gap-1 !px-1 !py-1.5 !text-xs sm:min-h-0 sm:h-11 sm:!flex-row sm:!gap-2 sm:!px-4 sm:!text-sm`;
const Money = ({ label, value, tone = 'text-ink-950', sub }) => <div className="min-w-0 px-4 py-3 sm:px-6"><dt className="text-sm text-paper-600">{label}</dt><dd className={`mt-0.5 break-words text-xl font-semibold tabular-nums tracking-tight sm:text-2xl ${tone}`}>{value}</dd>{sub && <dd className="text-sm text-paper-600">{sub}</dd>}</div>;

/** A client's full ledger: what they ordered, paid and still owe, with every order and payment behind it. */
export default function Client360Ledger() {
  const { phone, clientId } = useParams();
  const navigate = useNavigate();
  const number = phone || clientId;
  const api = useApi(`/clients/mobile/${encodeURIComponent(number)}/statement`);
  const back = <button type="button" onClick={() => navigate(-1)} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-paper-700 hover:text-ink-800"><ChevronLeft className="h-5 w-5" aria-hidden="true" /> Back</button>;
  if (api.data?.data) return <Ledger key={number} data={api.data.data} back={back} />;
  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6">{back}
      {api.error
        ? <div className="mt-16 text-center"><h1 className="text-xl font-semibold text-paper-900">This ledger could not be opened</h1><p role="alert" className="mx-auto mt-2 max-w-md text-sm text-paper-600">{api.error}</p><button type="button" onClick={() => api.refetch()} className={`${btnPrimary} mt-5 h-11`}>Try again</button></div>
        : <div className="mt-4 space-y-4" role="status" aria-label="Loading the ledger"><div className="h-52 rounded-3xl bg-paper-100 motion-safe:animate-pulse" /><div className="h-96 rounded-3xl bg-paper-100 motion-safe:animate-pulse" /></div>}
    </div>
  );
}

function Ledger({ data, back }) {
  const [params, setParams] = useSearchParams();
  const asked = (params.get('company') || '').toLowerCase();
  const business = data.businesses.find((b) => b.key === asked || b.name.toLowerCase() === asked)?.key || '';
  const periods = useMemo(() => periodsFor(data.today), [data.today]);
  const [period, setPeriod] = useState('all');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [tab, setTab] = useState('ledger');
  const [order, setOrder] = useState('');
  const [paper, setPaper] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { from, to } = period === 'pick' ? dates : periods.find((p) => p.id === period);

  const s = useMemo(() => makeStatement(data, { business, from, to }), [data, business, from, to]);
  const who = clientName(data, business);
  const mine = data.orders.filter((o) => !business || o.businessKey === business);
  const t = s.total; const p = data.profile;
  const pct = (n) => (t.value > 0 ? `${Math.min(100, Math.max(0, (n / t.value) * 100))}%` : '0%');
  const excel = async () => { setSaving(true); setError(''); try { const { saveExcel } = await import('../ledger/statementExcel'); await saveExcel(s, { who, file: fileName(who, '', data.today) }); } catch { setError('The Excel file was not made. Try again.'); } setSaving(false); };
  const lists = { phone: p.phone, company: business ? who : '' };

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6">
      {back}
      <section className="mt-1 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-paper-200">
        <div className="flex flex-col gap-4 p-4 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold tracking-tight text-ink-950 sm:text-3xl">{who}</h1>
            <p className="mt-1 break-words text-sm text-paper-600">{[s.billTo?.name !== who && s.billTo?.name, p.phone, s.billTo?.gst && `GST ${s.billTo.gst}`, p.owner && `Handled by ${p.owner}`].filter(Boolean).join(', ')}</p>
            <p className="mt-1 text-sm text-paper-600">{t.count ? `${t.count} order${t.count === 1 ? '' : 's'}, ${s.services} service${s.services === 1 ? '' : 's'}, ${to && to < data.today ? `up to ${niceDate(to)}` : `since ${niceDate(s.since)}`}` : 'No orders yet'}</p>
          </div>
          <div className="grid shrink-0 grid-cols-4 gap-2 sm:flex sm:flex-wrap lg:justify-end">
            <button type="button" onClick={() => setPaper(true)} disabled={!t.count} className={`${btnPrimary} col-span-4 h-11`}><FileText className="h-4 w-4" aria-hidden="true" /> Ledger PDF</button>
            <button type="button" onClick={() => setPaper(true)} disabled={!t.count} className={small}><Printer className="h-4 w-4" aria-hidden="true" /> Print</button>
            <button type="button" onClick={excel} disabled={!t.count || saving} className={small}><FileSpreadsheet className="h-4 w-4" aria-hidden="true" /> {saving ? 'Making…' : 'Excel'}</button>
            <a href={`tel:+91${p.phone}`} onClick={dial} className={small}><Phone className="h-4 w-4" aria-hidden="true" /> Call</a>
            <a href={`https://wa.me/91${p.phone}`} target="_blank" rel="noreferrer" className={small}><MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp</a>
          </div>
        </div>
        {error && <p role="alert" className="mx-4 mb-4 rounded-xl bg-stop-50 px-4 py-3 text-sm text-stop-800 sm:mx-6">{error}</p>}
        <dl className={`grid grid-cols-2 border-t border-paper-200 bg-paper-50/70 ${t.settled > 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          <Money label="Total order value" value={rs(t.value)} />
          <Money label="Paid" value={rs(t.paid)} tone="text-go-700" />
          {t.settled > 0 && <Money label="Settled" value={rs(t.settled)} tone="text-settle-700" />}
          <Money label={balanceWord(t.balance)} value={rs(Math.abs(t.balance))} tone={t.balance > 0 ? 'text-stop-700' : 'text-go-700'} sub={s.pending.length ? `${s.pending.length} unpaid order${s.pending.length === 1 ? '' : 's'}` : ''} />
        </dl>
        {t.value > 0 && <div className="flex h-1.5 bg-stop-100" role="img" aria-label={`${Math.round((t.paid / t.value) * 100)}% of the order value is paid`}><span className="bg-go-600" style={{ width: pct(t.paid) }} /><span className="bg-settle-500" style={{ width: pct(t.settled) }} /></div>}
      </section>

        {data.businesses.length > 1 && <label className="mt-4 block sm:flex sm:w-fit sm:items-center sm:gap-3"><span className="mb-1 block text-sm font-medium text-paper-700 sm:mb-0">Business</span><select className={`${inputCls} h-11 sm:!w-80`} value={business} onChange={(e) => setParams(e.target.value ? { company: e.target.value } : {}, { replace: true })}><option value="">All {data.businesses.length} businesses</option>{data.businesses.map((b) => <option key={b.key} value={b.key}>{b.name} ({b.orders})</option>)}</select></label>}

      <section className="mt-4 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-paper-200">
        <div className="flex gap-1 overflow-x-auto border-b border-paper-200 px-2" role="tablist" aria-label="Client pages">
          {TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-12 shrink-0 whitespace-nowrap border-b-2 px-4 text-sm font-semibold ${tab === id ? 'border-ink-600 text-ink-700' : 'border-transparent text-paper-600 hover:text-paper-900'}`}>{name}</button>)}
        </div>
        <div role="tabpanel" aria-label={TABS.find(([id]) => id === tab)[1]}>
          {tab === 'ledger' && (
            <LedgerTab s={s} open={setOrder}>
              <select aria-label="Period" className={`${inputCls} h-12 sm:!w-52`} value={period} onChange={(e) => setPeriod(e.target.value)}>{periods.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
              {period === 'pick' && <DateRangeFields from={dates.from} to={dates.to} onChange={setDates} className="sm:w-80" fieldClassName="!h-11" />}
            </LedgerTab>
          )}
          {tab === 'payments' && <PaymentsTab orders={mine} open={setOrder} />}
          {tab === 'prospect' && <ProspectTab key={business} {...lists} />}
          {tab === 'appointments' && <AppointmentsTab key={business} {...lists} />}
          {tab === 'timeline' && <TimelineTab key={business} {...lists} />}
          {tab === 'documents' && <DocumentsTab key={business} {...lists} />}
          {tab === 'details' && <DetailsTab data={data} billTo={s.billTo} />}
        </div>
      </section>
      {order && <OrderPanel data={data} orderId={order} onClose={() => setOrder('')} />}
      {paper && <StatementPreview data={data} business={business} from={from} to={to} onClose={() => setPaper(false)} />}
    </div>
  );
}
