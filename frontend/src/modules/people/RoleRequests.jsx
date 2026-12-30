import { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { promotionApi } from '../../services/api';
import { Field } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, Loaded, Page } from '../review/parts';
import { Facts, FormDialog, Notice, Panel, Person } from './peopleParts';
import { niceDay } from './peopleUtils';

const RESULT = { APPROVED: ['Approved', 'go'], REJECTED: ['Not approved', 'stop'], CANCELLED: ['Request closed', 'plain'] };
const TITLE = { approve: 'Approve this change?', reject: 'Do not approve?', cancel: 'Cancel this request?' };
const ACTION = { approve: 'Approve', reject: 'Do not approve', cancel: 'Cancel request' };

function Decide({ row, what, token, onClose, onDone }) {
  const [note, setNote] = useState('');
  const { name } = row.person;
  const save = async () => {
    await promotionApi[what](row.id, note, token);
    onDone(what === 'approve' ? `${name} is now ${row.to}.` : what === 'reject' ? `${name} stays ${row.from}.` : `The request for ${name} is cancelled.`);
  };
  return (
    <FormDialog title={TITLE[what]} action={ACTION[what]} ready={what !== 'reject' || note.trim().length > 2} save={save} onClose={onClose}>
      {what === 'approve' && <p className="text-sm text-paper-800">{name} becomes {row.to}. They get the new screens the next time they open the CRM. Their employee ID, password, clients and orders stay.{row.reports.length ? ` ${row.reports.join(', ')} will report to them.` : ''}</p>}
      {what === 'cancel' && <p className="text-sm text-paper-800">{name} stays {row.from} and nothing changes.</p>}
      {what === 'reject' && <p className="text-sm text-paper-800">{name} stays {row.from}.</p>}
      {what === 'reject' && <Field label="Why not?"><textarea required minLength={3} maxLength={300} rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="HR will see this" /></Field>}
    </FormDialog>
  );
}

/** HR's requests to promote someone or change a role: Admin, CEO, MD and the branch head decide, HR follows them here. */
export default function RoleRequests() {
  const { user } = useAuth();
  const hr = user?.role === 'HR';
  const api = useApi('/promotions');
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const again = (m) => { setOpen(null); if (m) setMsg(m); api.refetch(); window.dispatchEvent(new Event('refreshSidebarStats')); };
  const { waiting = [], decided = [] } = api.data?.data || {};

  return (
    <Page icon={TrendingUp} title="Promotions" text={hr ? 'Your requests, and what was decided. To ask for one, open the employee and press Promote or change role.' : 'HR asked for these promotions and role changes. Nothing changes until you approve.'} onRefresh={() => again()}>
      <Notice>{msg}</Notice>
      <Loaded api={api}>
        {waiting.length === 0 && <p className="rounded-3xl bg-white px-5 py-12 text-center text-sm text-paper-600 ring-1 ring-paper-200">No request is waiting.</p>}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {waiting.map((r) => (
            <Panel key={r.id} title={<Person p={r.person} sub={[r.from, r.person.department].filter(Boolean).join(', ')} />} action={<Chip tone="gold">Waiting</Chip>}>
              <div className="space-y-4">
                <Facts rows={[['New role', r.to], ['Department', r.department], ['Will report to', r.reportsTo || 'No one'], ['Their team', r.reports.join(', ')], ['Reason', r.reason], ['Asked by', `${r.askedBy || 'HR'}, ${niceDay(r.askedAt)}`], ['Branch', r.person.branch || 'No branch']]} />
                {r.canDecide && (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen([r, 'reject'])}>Do not approve</button>
                    <button type="button" className={`${btnPrimary} h-11`} onClick={() => setOpen([r, 'approve'])}>Approve</button>
                  </div>
                )}
                {r.canCancel && <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen([r, 'cancel'])}>Cancel request</button>}
              </div>
            </Panel>
          ))}
        </div>
        {decided.length > 0 && (
          <Panel title="Decided">
            <ul className="divide-y divide-paper-100">
              {decided.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0"><p className="break-words font-semibold text-ink-950">{r.person.name}</p><p className="break-words text-paper-600">{r.from} to {r.to}. {r.decidedBy ? `${r.decidedBy}, ` : ''}{niceDay(r.decidedAt)}{r.note ? `. ${r.note}` : ''}</p></div>
                  <Chip tone={RESULT[r.status]?.[1]}>{RESULT[r.status]?.[0] || r.status}</Chip>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </Loaded>
      {open && <Decide row={open[0]} what={open[1]} token={user?.token} onClose={() => setOpen(null)} onDone={again} />}
    </Page>
  );
}
