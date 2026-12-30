import { useEffect, useState } from 'react';
import api, { employeeDeleteApi } from '../../services/api';
import { Field } from '../finance/components/money';
import { inputCls } from '../finance/components/moneyUtils';
import { FormDialog } from './peopleParts';
import { isAdmin, isWorking, plural } from './peopleUtils';

/** Admin deletes at once; for HR the same form sends a request. */
export default function DeletePerson({ user, person, onClose, onDone }) {
  const token = user?.token;
  const admin = isAdmin(user);
  const [reason, setReason] = useState('');
  const [work, setWork] = useState(null);
  const working = isWorking(person) || person.status === 'SUSPENDED';
  useEffect(() => {
    let live = true;
    if (working) api.get(`/handover/people/${person._id}`, token).then((r) => live && setWork(r.data)).catch(() => {});
    return () => { live = false; };
  }, [person._id, working, token]);

  const save = async () => {
    const { data: r } = await employeeDeleteApi.ask(person._id, reason, token);
    window.dispatchEvent(new Event('refreshSidebarStats'));
    onDone(r.deleted
      ? [`${person.name} is deleted.`, r.moved ? `${plural(r.moved, 'record')} went to ${r.manager?.name || 'the manager'} to share out.` : '', r.problem].filter(Boolean).join(' ')
      : `Your request to delete ${person.name} was sent. Nothing changes until it is approved.`);
  };

  return (
    <FormDialog title={admin ? `Delete ${person.name}?` : `Ask to delete ${person.name}?`} action={admin ? 'Delete employee' : 'Send for approval'} danger={admin} ready={reason.trim().length > 2} save={save} onClose={onClose}>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-paper-800">
        {!admin && <li>An Admin, CEO, MD or their branch head has to approve this first.</li>}
        {working && <li>{admin ? 'They cannot sign in any more.' : 'After approval they cannot sign in any more.'}</li>}
        <li>They are removed from the employee list.</li>
        <li>Their name stays on old orders, payments and payslips.</li>
        {work?.open > 0 && <li>{plural(work.open, 'open item')} {work.open === 1 ? 'goes' : 'go'} to {work.manager?.name || 'the manager'} to share out.</li>}
        <li>An Admin can bring them back later.</li>
      </ul>
      <Field label="Reason"><textarea required minLength={3} maxLength={300} rows={2} className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </FormDialog>
  );
}
