import { Link } from 'react-router-dom';
import { IndianRupee } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { Chip, Filters, List, Loaded, Page, Tabs, Tile } from './parts';
import { day, rs, time, useFilters } from './reviewUtils';

const TONE = { Verified: 'go', Pending: 'gold', Rejected: 'stop' };
const WORD = { Verified: 'Verified', Pending: 'Waiting', Rejected: 'Rejected' };

export default function Transactions() {
  const { f, set, query } = useFilters({ status: '' });
  const api = useApi(`/finance-review/transactions?${query}`);
  const sum = (s) => api.data?.sums.find((x) => x._id === s) || { amount: 0, count: 0 };
  return (
    <Page icon={IndianRupee} title="Transactions" text="Every client payment entered against an order" onRefresh={api.refetch}>
      <Filters f={f} set={set} placeholder="Order number or client" />
      <Tabs label="Payment status" value={f.status} onChange={(status) => set({ status })} options={[['', 'All'], ['Verified', 'Verified'], ['Pending', 'Waiting'], ['Rejected', 'Rejected']]} />
      <Loaded api={api}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {['Verified', 'Pending', 'Rejected'].filter((s) => !f.status || s === f.status).map((s) => (
            <Tile key={s} label={WORD[s]} value={rs(sum(s).amount)} sub={`${sum(s).count} payment${sum(s).count === 1 ? '' : 's'}`} tone={s === 'Verified' ? 'text-go-700' : s === 'Rejected' ? 'text-stop-700' : 'text-ink-950'} />
          ))}
        </div>
        <List rows={api.data?.rows || []} rowKey={(r) => `${r.orderId}${r.receiptId}`} page={f.page} total={api.data?.total || 0} onPage={(page) => set({ page })} empty="No payments match."
          cols={[
            ['Order', (r) => <><Link to={`/orders?search=${encodeURIComponent(r.orderNumber)}`} className="font-semibold text-ink-700 underline-offset-2 hover:underline">{r.orderNumber}</Link><div className="text-xs text-paper-600">{r.company || r.clientName}</div></>, { head: true }],
            ['Amount', (r) => <span className="font-semibold text-ink-950">{rs(r.amount)}</span>, { right: true, head: true }],
            ['Date', (r) => `${day(r.receivedAt)}, ${time(r.receivedAt)}`],
            ['Paid by', (r) => r.method || '—'],
            ['Type', (r) => (r.paymentType === 'Receipt' ? '—' : r.paymentType)],
            ['Status', (r) => <Chip tone={TONE[r.status]}>{WORD[r.status] || '—'}</Chip>],
          ]} />
      </Loaded>
    </Page>
  );
}
