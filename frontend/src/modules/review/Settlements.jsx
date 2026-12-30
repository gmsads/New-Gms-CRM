import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Handshake } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import api from '../../services/api';
import { btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Filters, List, Loaded, Page, Tile } from './parts';
import { FAULTS, faultName } from '../../utils/settle';
import { day, rs, useFilters } from './reviewUtils';

/** Money given up on orders the clients did not pay in full. */
export default function Settlements() {
  const { user } = useAuth();
  const { f, set, query } = useFilters();
  const list = useApi(`/finance-review/settlements?${query}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const d = list.data;
  const save = async () => {
    setBusy(true); setError('');
    try {
      const q = new URLSearchParams(query);
      q.delete('page'); q.set('all', 'true');
      const [{ rows, clients }, XLSX] = await Promise.all([api.get(`/finance-review/settlements?${q}`, user?.token), import('xlsx')]);
      const sheet = XLSX.utils.json_to_sheet(rows.map((r) => ({ 'Settled on': day(r.at), Order: r.orderNumber, Business: r.company || '', Client: r.clientName || '', Executive: r.executive || '', 'Order value': r.value, Received: r.received, 'Given up': r.amount, 'Still to pay': r.balance, Fault: faultName(r.fault), Reason: r.reason, 'Settled by': r.by || '', 'Approved by': r.approvedBy || '' })));
      sheet['!cols'] = [14, 20, 26, 22, 20, 13, 13, 13, 13, 14, 40, 20, 20].map((wch) => ({ wch }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Settlements');
      if (clients.length) {
        const byClient = XLSX.utils.json_to_sheet(clients.map((c) => ({ Client: c.company || c.name || '', Phone: c.phone || '', Orders: c.orders, 'Given up': c.amount, 'Our company': c.ours, 'Client fault': c.client, Both: c.both })));
        byClient['!cols'] = [30, 14, 9, 13, 13, 13, 13].map((wch) => ({ wch }));
        XLSX.utils.book_append_sheet(book, byClient, 'By client');
      }
      XLSX.writeFile(book, 'GMS_Settlements.xlsx');
    } catch (x) { setError(x.message || 'The file was not made. Try again.'); }
    setBusy(false);
  };
  return (
    <Page icon={Handshake} title="Settlements" text="Balances given up because the client did not pay in full. Dates are the day of the settlement." onRefresh={list.refetch}
      action={<button type="button" onClick={save} disabled={busy || !d?.total} className={`${btnQuiet} h-11 disabled:opacity-50`}><Download className="h-4 w-4" /> {busy ? 'Preparing…' : 'Excel'}</button>}>
      <Filters f={f} set={set} placeholder="Order number or client">
        <label className="block lg:w-44"><span className="mb-1 block text-[11px] font-semibold text-paper-600">Whose fault</span>
          <select className={`${inputCls} h-10`} value={f.fault || ''} onChange={(e) => set({ fault: e.target.value })}><option value="">All</option>{FAULTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}<option value="NONE">Not recorded</option></select>
        </label>
      </Filters>
      {error && <p role="alert" className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
      <Loaded api={list}>
        {d && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Given up" value={rs(d.amount)} tone="text-settle-700" sub={`${d.orders.toLocaleString('en-IN')} order${d.orders === 1 ? '' : 's'}`} />
            <Tile label="Our company’s fault" value={rs(d.ours)} />
            <Tile label="Client’s fault" value={rs(d.client)} />
            <Tile label="Both" value={rs(d.both)} />
          </div>
        )}
        <List rows={d?.rows || []} rowKey={(r) => r.id} page={f.page} total={d?.total || 0} onPage={(page) => set({ page })} empty="No settlements in this list."
          cols={[
            ['Order', (r) => <><Link to={`/orders?search=${encodeURIComponent(r.orderNumber)}`} className="font-semibold text-ink-700 underline-offset-2 hover:underline">{r.orderNumber}</Link><div className="text-xs text-paper-600">{r.company || r.clientName}</div></>, { head: true }],
            ['Given up', (r) => <span className="font-semibold text-settle-700">{rs(r.amount)}</span>, { right: true, head: true }],
            ['Order value', (r) => rs(r.value), { right: true }],
            ['Received', (r) => rs(r.received), { right: true }],
            ['Fault', (r) => faultName(r.fault)],
            ['Reason', (r) => r.reason],
            ['Executive', (r) => r.executive || '—'],
            ['Settled by', (r) => <>{r.by || '—'}<div className="text-xs text-paper-600">{day(r.at)}{r.approvedBy ? `, approved by ${r.approvedBy}` : ''}</div></>],
          ]} />
        {d?.clients.length > 0 && (
          <section aria-label="By client" className="space-y-3">
            <h2 className="font-display text-lg font-bold text-ink-950">By client</h2>
            <List rows={d.clients} rowKey={(r) => r._id || 'none'} empty=""
              cols={[
                ['Client', (r) => <><b className="text-ink-950">{r.company || r.name || 'No name'}</b><div className="text-xs text-paper-600">{r.phone}</div></>, { head: true }],
                ['Given up', (r) => <span className="font-semibold text-settle-700">{rs(r.amount)}</span>, { right: true, head: true }],
                ['Our fault', (r) => rs(r.ours), { right: true }],
                ['Client’s fault', (r) => rs(r.client), { right: true }],
                ['Both', (r) => rs(r.both), { right: true }],
                ['Orders', (r) => r.orders, { right: true }],
              ]} />
          </section>
        )}
        {d?.people.length > 1 && (
          <section aria-label="By executive" className="space-y-3">
            <h2 className="font-display text-lg font-bold text-ink-950">By executive</h2>
            <List rows={d.people} rowKey={(r) => r._id || 'none'} empty=""
              cols={[
                ['Executive', (r) => <b className="text-ink-950">{r.name || 'No one'}</b>, { head: true }],
                ['Given up', (r) => rs(r.amount), { right: true, head: true }],
                ['Orders', (r) => r.orders, { right: true }],
              ]} />
          </section>
        )}
      </Loaded>
    </Page>
  );
}
