import { BarChart2, Workflow } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { Filters, List, Loaded, Page, Tile } from './parts';
import { STAGES, rs, useFilters } from './reviewUtils';

const monthName = (m) => (m ? new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' }) : 'No date');
const Bar = ({ part, whole }) => (
  <div aria-hidden="true" className="mt-1.5 h-1.5 w-full rounded-full bg-paper-100"><div className="h-full rounded-full bg-ink-600" style={{ width: `${whole > 0 ? Math.max(1, (part / whole) * 100) : 0}%` }} /></div>
);

export function RevenueReport() {
  const { f, set, query } = useFilters();
  const api = useApi(`/finance-review/revenue?${query}`);
  const t = api.data?.totals;
  const rows = api.data?.rows || [];
  const top = Math.max(0, ...rows.map((r) => r.booked));
  return (
    <Page icon={BarChart2} title="Revenue reports" text="Order value by month, with what has been paid so far. Cancelled orders are left out." onRefresh={api.refetch}>
      <Filters f={f} set={set} />
      <Loaded api={api}>
        {t && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Tile label="Orders" value={t.orders.toLocaleString('en-IN')} />
            <Tile label="Order value" value={rs(t.booked)} />
            <Tile label="Paid so far" value={rs(t.collected)} tone="text-go-700" />
            <Tile label="Settled (given up)" value={rs(t.settled)} />
            <Tile label="Still to come" value={rs(t.outstanding)} tone="text-stop-700" />
          </div>
        )}
        <List rows={rows} rowKey={(r) => r._id || 'none'} empty="No orders in these dates."
          cols={[
            ['Month', (r) => <div className="min-w-32"><b className="text-ink-950">{monthName(r._id)}</b><Bar part={r.booked} whole={top} /></div>, { head: true }],
            ['Orders', (r) => r.orders, { right: true }],
            ['Order value', (r) => rs(r.booked), { right: true }],
            ['Paid so far', (r) => rs(r.collected), { right: true }],
            ['Settled', (r) => rs(r.settled), { right: true }],
            ['Still to come', (r) => rs(r.outstanding), { right: true }],
          ]} />
      </Loaded>
    </Page>
  );
}

export function WorkflowReport() {
  const { f, set, query } = useFilters();
  const api = useApi(`/finance-review/workflow?${query}`);
  const by = Object.fromEntries((api.data?.rows || []).map((r) => [r._id, r]));
  const known = STAGES.map(([k, label]) => ({ key: k, label, count: by[k]?.count || 0, booked: by[k]?.booked || 0 }));
  const other = (api.data?.rows || []).filter((r) => !STAGES.some(([k]) => k === r._id)).map((r) => ({ key: r._id || 'none', label: r._id || 'No stage', count: r.count, booked: r.booked }));
  const rows = [...known, ...other];
  const total = api.data?.total || 0;
  const n = (...keys) => rows.filter((r) => keys.includes(r.key)).reduce((s, r) => s + r.count, 0);
  const ended = n('Completed', 'Cancelled');
  return (
    <Page icon={Workflow} title="Workflow reports" text="Where every order stands right now" onRefresh={api.refetch}>
      <Filters f={f} set={set} />
      <Loaded api={api}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="All orders" value={total} />
          <Tile label="Still open" value={total - ended} />
          <Tile label="Completed" value={n('Completed')} tone="text-go-700" />
          <Tile label="Cancelled" value={n('Cancelled')} tone="text-stop-700" />
        </div>
        <List rows={total ? rows : []} rowKey={(r) => r.key} empty="No orders in these dates."
          cols={[
            ['Stage', (r) => <div className="min-w-40"><b className="text-ink-950">{r.label}</b><Bar part={r.count} whole={r.count ? total : 0} /></div>, { head: true }],
            ['Orders', (r) => <b>{r.count}</b>, { right: true, head: true }],
            ['Order value', (r) => rs(r.booked), { right: true }],
          ]} />
      </Loaded>
    </Page>
  );
}
