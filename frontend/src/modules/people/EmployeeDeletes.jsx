import { useState } from 'react';
import { UserMinus } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { employeeDeleteApi } from '../../services/api';
import { Field } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, Loaded, Page } from '../review/parts';
import { Facts, FormDialog, Notice, Panel, Person } from './peopleParts';
import { niceDay, plural, roleName } from './peopleUtils';

const RESULT = { APPROVED: ['Deleted', 'stop'], REJECTED: ['Not approved', 'gold'], CANCELLED: ['Request cancelled', 'plain'] };
const TITLE = { approve: (n) => `Delete ${n}?`, reject: (n) => `Keep ${n}?`, cancel: () => 'Cancel this request?' };
const ACTION = { approve: 'Approve and delete', reject: 'Do not delete', cancel: 'Cancel request' };

function Decide({ row, what, token, onClose, onDone }) {
  const [note, setNote] = useState('');
  const { name } = row.person;
  const save = async () => {
    const { data: r } = await employeeDeleteApi[what](row.id, note, token);
    onDone(what === 'approve' ? [`${name} is deleted.`, r.moved ? `${plural(r.moved, 'record')} went to ${r.manager?.name || 'the manager'} to share out.` : '', r.problem].filter(Boolean).join(' ')
      : what === 'reject' ? `${name} was not deleted.` : `The request to delete ${name} is cancelled.`);
  };
  return (
    <FormDialog title={TITLE[what](name)} action={ACTION[what]} danger={what === 'approve'} ready={what !== 'reject' || note.trim().length > 2} save={save} onClose={onClose}>
      {what === 'approve' && <p className="text-sm text-paper-800">Their login goes off and they leave the employee list. {row.openWork > 0 ? `${plural(row.openWork, 'open item')} ${row.openWork === 1 ? 'goes' : 'go'} to their manager to share out. ` : ''}Their name stays on old records, and an Admin can bring them back.</p>}
      {what === 'cancel' && <p className="text-sm text-paper-800">{name} stays an employee and nothing changes.</p>}
      {what === 'reject' && <Field label="Why not?"><textarea required minLength={3} maxLength={300} rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="HR will see this" /></Field>}
    </FormDialog>
  );
}

/** HR's requests to delete an employee: Admin, CEO, MD and the branch head decide, HR follows them here. */
export default function EmployeeDeletes() {
  const { user } = useAuth();
  const hr = user?.role === 'HR';
  const api = useApi('/employee-removals');
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const again = (m) => { setOpen(null); if (m) setMsg(m); api.refetch(); window.dispatchEvent(new Event('refreshSidebarStats')); };
  const { waiting = [], decided = [] } = api.data?.data || {};

  return (
    <Page icon={UserMinus} title="Employee delete requests" text={hr ? 'Your requests, and what was decided.' : 'HR asked to delete these employees. Nothing changes until you approve.'} onRefresh={() => again()}>
      <Notice>{msg}</Notice>
      <Loaded api={api}>
        {waiting.length === 0 && <p className="rounded-3xl bg-white px-5 py-12 text-center text-sm text-paper-600 ring-1 ring-paper-200">No request is waiting.</p>}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {waiting.map((r) => (
            <Panel key={r.id} title={<Person p={r.person} sub={[roleName(r.person.role), r.person.department].filter(Boolean).join(', ')} />} action={<Chip tone="gold">Waiting</Chip>}>
              <div className="space-y-4">
                <Facts rows={[['Reason', r.reason], ['Asked by', `${r.askedBy?.name || 'HR'}, ${niceDay(r.askedAt)}`], ['Branch', r.person.branch || 'No branch'], ['Open work', r.openWork === null ? null : String(r.openWork)], ['Joined', r.person.joined ? niceDay(r.person.joined) : null]]} />
                {r.canDecide && (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className={`${btnQuiet} h-11`} onClick={() => setOpen([r, 'reject'])}>Do not delete</button>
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
                  <div className="min-w-0"><p className="break-words font-semibold text-ink-950">{r.person.name}</p><p className="break-words text-paper-600">{r.decidedBy ? `${r.decidedBy}, ` : ''}{niceDay(r.decidedAt)}{r.note ? `. ${r.note}` : ''}</p></div>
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
