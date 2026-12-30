import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import api, { clientApprovalApi } from '../../services/api';
import { Field } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { FormDialog, Notice, Panel } from '../people/peopleParts';
import { SettleModal } from '../sales/components/SettlementCard';
import ClientRecord from '../../components/common/ClientRecord';
import { faultName, inr, isTop } from '../../utils/settle';
import { Chip, List, Loaded, Page, Tabs } from './parts';
import { day } from './reviewUtils';

const RESULT = { Approved: ['Approved', 'go'], Rejected: ['Not approved', 'stop'], Cancelled: ['Request cancelled', 'plain'] };
const Empty = ({ children }) => <p className="rounded-3xl bg-white px-5 py-12 text-center text-sm text-paper-600 ring-1 ring-paper-200">{children}</p>;
const Line = ({ label, children }) => <div className="flex justify-between gap-4 text-sm"><dt className="shrink-0 text-paper-600">{label}</dt><dd className="min-w-0 break-words text-right font-medium text-ink-950">{children}</dd></div>;
const Buttons = ({ onNo, onYes }) => (
  <div className="grid grid-cols-2 gap-2">
    <button type="button" className={`${btnQuiet} h-11`} onClick={onNo}>Do not approve</button>
    <button type="button" className={`${btnPrimary} h-11`} onClick={onYes}>Approve</button>
  </div>
);

function Decide({ row, kind, what, token, onClose, onDone }) {
  const [note, setNote] = useState('');
  const order = kind === 'order';
  const save = async () => {
    if (order) await clientApprovalApi.order(row.id, what, note, token);
    else await clientApprovalApi.settle(row.id, row.request, what, note, token);
    onDone(what === 'cancel' ? `The request to settle ${inr(row.amount)} is cancelled.` : `${order ? `Order ${row.orderNumber}` : `The settlement of ${inr(row.amount)}`} is ${what === 'approve' ? 'approved' : 'not approved'}.`);
  };
  const title = what === 'cancel' ? 'Cancel this request?' : what === 'approve' ? (order ? `Take this order from ${row.client}?` : `Settle ${inr(row.amount)}?`) : (order ? 'Do not take this order?' : `Keep ${inr(row.amount)} to be collected?`);
  return (
    <FormDialog title={title} action={what === 'cancel' ? 'Cancel request' : what === 'approve' ? 'Approve' : 'Do not approve'} danger={what === 'reject'} ready={what !== 'reject' || note.trim().length > 2} save={save} onClose={onClose}>
      {what === 'approve' && <p className="text-sm text-paper-800">{order ? 'The order goes on to the next step. The old dues stay to be collected.' : `${inr(row.amount)} is given up on order ${row.orderNumber} and will not be collected from ${row.client}.`}</p>}
      {what === 'reject' && order && <p className="text-sm text-paper-800">The order goes back to the sales person as a draft. They can ask again, for example after the client pays.</p>}
      {what !== 'cancel' && <Field label={what === 'reject' ? 'Why not?' : 'Note (optional)'}><textarea required={what === 'reject'} maxLength={500} rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
    </FormDialog>
  );
}

/** A branch head has no orders page: the branch's unpaid orders are found and settled here. */
function SettleTab({ user, onDone }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => setSearch(typed.trim()), 350); return () => clearTimeout(t); }, [typed]);
  const list = useApi(`/client-approvals/unpaid?search=${encodeURIComponent(search)}`);
  return (
    <>
      <input type="search" aria-label="Search orders" placeholder="Order number, client or phone" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} className={`${inputCls} h-11`} />
      <Loaded api={list}>
        <List rows={list.data?.data || []} rowKey={(r) => r.id} empty="No order in your branch has a balance."
          cols={[
            ['Order', (r) => <><b className="text-ink-950">{r.client}</b><div className="text-xs text-paper-600">{r.orderNumber}</div></>, { head: true }],
            ['Pending', (r) => <span className="font-semibold text-stop-700">{inr(r.balance)}</span>, { right: true, head: true }],
            ['Order value', (r) => inr(r.value), { right: true }],
            ['Received', (r) => inr(r.received), { right: true }],
            ['Executive', (r) => r.executive || '—'],
            ['Settlement', (r) => (r.waiting ? <span className="font-medium text-settle-700">{inr(r.waiting)} waiting for CEO or MD</span> : <button type="button" className={`${btnQuiet} h-10`} onClick={() => setOpen(r)}>Settle balance</button>)],
          ]} />
        {list.data?.data?.length === 50 && <p className="text-sm text-paper-600">Showing the 50 biggest balances. Search to find another order.</p>}
      </Loaded>
      {open && <SettleModal order={{ _id: open.id, orderNumber: open.orderNumber }} due={open.balance} already={open.settled} user={user} onClose={() => setOpen(null)}
        onDone={(asked) => { setOpen(null); list.refetch(); onDone(asked ? 'Sent to CEO and MD for approval. The balance stays pending until then.' : `The balance of order ${open.orderNumber} is settled.`); }} />}
    </>
  );
}

/** New orders from clients with old dues, and settlements above the limit: who asked, the client's record, and yes or no. */
export default function ClientApprovals() {
  const { user } = useAuth();
  const list = useApi('/client-approvals');
  const [tab, setTab] = useState('orders');
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState('');
  const again = (m) => { setOpen(null); setProblem(''); if (m) setMsg(m); list.refetch(); window.dispatchEvent(new Event('refreshSidebarStats')); };
  const { orders = [], settles = [], decided = [], limit, decides } = list.data?.data || {};
  const askAgain = async (r) => {
    setAsking(r.id); setProblem('');
    try {
      const { data } = await api.post(`/orders/${r.id}/confirm`, {}, user.token);
      again(data?.clientHold?.status === 'Waiting' ? `Order ${r.orderNumber} was sent for approval again.` : `Order ${r.orderNumber} can go on. The client has no old dues now.`);
    } catch (x) { setProblem(x.message || 'It was not sent. Try again.'); }
    setAsking('');
  };
  const tabs = [['orders', `New orders${orders.length ? ` (${orders.length})` : ''}`], ...(decides ? [['settle', `Settlements${settles.length ? ` (${settles.length})` : ''}`]] : []), ...(user?.role === 'BRANCH_HEAD' ? [['due', 'Settle a balance']] : []), ['done', 'Decided']];

  return (
    <Page icon={ShieldAlert} title="Client approvals" text={!decides ? 'Your orders for clients with old dues. Work starts after approval.' : isTop(user) ? 'Orders from clients with old dues, and settlements above the limit.' : `You can decide up to ${inr(limit)}. Above that, CEO or MD decides.`} onRefresh={() => again()}>
      <Notice>{msg}</Notice>
      <Notice tone="gold">{problem}</Notice>
      <Tabs label="Show" options={tabs} value={tab} onChange={setTab} />
      {tab === 'due' ? <SettleTab user={user} onDone={again} /> : (
        <Loaded api={list}>
          {tab === 'orders' && (orders.length === 0 ? <Empty>No order is waiting.</Empty> : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {orders.map((r) => (
                <Panel key={r.id} title={r.client || r.contact} action={<Chip tone="gold">Waiting</Chip>}>
                  <div className="space-y-4">
                    <dl className="space-y-1.5"><Line label="New order">{r.orderNumber}, {inr(r.value)}</Line><Line label="Advance">{inr(r.received + r.checking)}{r.checking > 0 ? (r.received > 0 ? `, ${inr(r.checking)} not yet checked by Accounts` : ', not yet checked by Accounts') : ''}</Line><Line label="Entered by">{r.askedBy || r.executive}, {day(r.askedAt)}</Line></dl>
                    <ClientRecord record={r.record} />
                    {r.canDecide ? <Buttons onNo={() => setOpen([r, 'order', 'reject'])} onYes={() => setOpen([r, 'order', 'approve'])} /> : <p className="text-sm text-paper-600">{decides && r.amount > limit ? `${inr(r.amount)} is above your limit. CEO or MD decides.` : 'Waiting for a decision.'}</p>}
                  </div>
                </Panel>
              ))}
            </div>
          ))}
          {tab === 'settle' && (settles.length === 0 ? <Empty>No settlement is waiting.</Empty> : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {settles.map((r) => (
                <Panel key={r.request} title={r.client} action={<Chip tone="gold">Waiting</Chip>}>
                  <div className="space-y-4">
                    <p className="font-display text-2xl font-bold tabular-nums text-settle-700">{inr(r.amount)}<span className="ml-2 font-sans text-sm font-normal text-paper-600">to give up</span></p>
                    <dl className="space-y-1.5"><Line label="Order">{r.orderNumber}, {inr(r.value)}</Line><Line label="Received">{inr(r.received)}</Line><Line label="Pending now">{inr(r.balance)}</Line><Line label="Whose fault">{faultName(r.fault)}</Line><Line label="Reason">{r.reason}</Line><Line label="Asked by">{r.askedBy}, {day(r.askedAt)}</Line></dl>
                    {r.canDecide ? <Buttons onNo={() => setOpen([r, 'settle', 'reject'])} onYes={() => setOpen([r, 'settle', 'approve'])} /> : r.canCancel ? <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen([r, 'settle', 'cancel'])}>Cancel request</button> : <p className="text-sm text-paper-600">CEO or MD decides this.</p>}
                  </div>
                </Panel>
              ))}
            </div>
          ))}
          {tab === 'done' && (decided.length === 0 ? <Empty>Nothing was decided yet.</Empty> : (
            <Panel title="Decided">
              <ul className="divide-y divide-paper-100">
                {decided.map((r) => (
                  <li key={r.key} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="break-words font-semibold text-ink-950">{r.client}</p>
                      <p className="break-words text-paper-600">{r.kind === 'settle' ? `Settlement of ${inr(r.amount)} on order ${r.orderNumber}` : `Order ${r.orderNumber}, ${inr(r.value)}`}</p>
                      <p className="break-words text-paper-600">{r.by ? `${r.by}, ` : ''}{day(r.decidedAt)}{r.note ? `: ${r.note}` : ''}</p>
                      {r.canAskAgain && <button type="button" disabled={asking === r.id} className={`${btnQuiet} mt-2 h-10`} onClick={() => askAgain(r)}>{asking === r.id ? 'Sending…' : 'Ask again'}</button>}
                    </div>
                    <Chip tone={RESULT[r.result]?.[1]}>{RESULT[r.result]?.[0] || r.result}</Chip>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </Loaded>
      )}
      {open && <Decide row={open[0]} kind={open[1]} what={open[2]} token={user?.token} onClose={() => setOpen(null)} onDone={again} />}
    </Page>
  );
}
