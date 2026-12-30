import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { UserX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import api, { employeeDeleteApi } from '../../services/api';
import { isAdmin } from '../people/peopleUtils';
import Modal from '../../components/ui/Modal';
import { FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet } from '../finance/components/moneyUtils';
import { Filters, List, Loaded, Page, Tabs } from './parts';
import { day, roleName, useFilters } from './reviewUtils';

const WHY = { RESIGNED: 'Resigned', SUSPENDED: 'Suspended', OTHER: 'Other' };

export default function InactiveEmployees() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const { f, set, query } = useFilters({ status: ['SUSPENDED', 'DELETED'].includes(params.get('status')) ? params.get('status') : 'INACTIVE' });
  const deleted = f.status === 'DELETED';
  const admin = isAdmin(user);
  const list = useApi(`/employees?limit=25&${deleted ? `removed=true&${query.replace(/&?status=DELETED/, '')}` : query}`);
  const [person, setPerson] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const activate = async () => {
    setBusy(true); setError('');
    try {
      if (deleted) {
        await employeeDeleteApi.restore(person._id, user?.token);
        setDone(`${person.name} is back under Inactive. Use Make active there to switch the login on.`); setPerson(null); list.refetch();
        return;
      }
      const r = await api.put(`/employees/${person._id}/status`, { status: 'ACTIVE', reason: 'Made active from the inactive employees list' }, user?.token);
      setDone([`${person.name} is active again and can sign in.`, r.back ? `${r.back} of their records came back to them.` : '', r.problem].filter(Boolean).join(' ')); setPerson(null); list.refetch();
    } catch (x) { setError(x.message || 'It was not saved.'); } finally { setBusy(false); }
  };
  const gone = f.status === 'INACTIVE';
  return (
    <Page icon={UserX} title="Inactive employees" text="People who left, are suspended or were deleted. They cannot sign in." onRefresh={list.refetch}>
      <Filters f={f} set={set} placeholder="Name, email or employee ID" dates={false} />
      <Tabs label="Status" value={f.status} onChange={(status) => set({ status })} options={[['INACTIVE', 'Inactive'], ['SUSPENDED', 'Suspended'], ['DELETED', 'Deleted']]} />
      {done && <p role="status" className="rounded-2xl bg-go-50 px-4 py-3 text-sm text-go-800">{done}</p>}
      <Loaded api={list}>
        <List rows={list.data?.employees || []} rowKey={(r) => r._id} page={f.page} total={list.data?.total || 0} onPage={(page) => set({ page })} empty={deleted ? 'Nobody was deleted.' : gone ? 'No inactive employees.' : 'Nobody is suspended.'}
          cols={[
            ['Name', (r) => <><Link to={`/hr/employees/${r._id}`} className="font-semibold text-ink-700 underline-offset-2 hover:underline">{r.name}</Link><div className="text-xs text-paper-600">{r.username}</div></>, { head: true }],
            ['Role', (r) => roleName(r.role)],
            ['Department', (r) => r.department || '—'],
            ['Reason', (r) => deleted ? r.removeReason || '—' : r.inactiveRemark || r.exitReason || WHY[r.inactiveReason] || '—'],
            [deleted ? 'Deleted on' : gone ? 'Left on' : 'Suspended', (r) => (deleted ? `${day(r.removedAt)}${r.removedBy?.name ? ` by ${r.removedBy.name}` : ''}` : gone ? day(r.exitDate || r.resignationDate) : r.suspendFrom ? `${day(r.suspendFrom)}${r.suspendTo ? ` to ${day(r.suspendTo)}` : ''}` : '—')],
            ['Action', (r) => deleted && !admin ? '—' : <button type="button" className={btnQuiet} onClick={() => { setError(''); setDone(''); setPerson(r); }}>{deleted ? 'Bring back' : 'Make active'}</button>],
          ]} />
      </Loaded>
      {person && (
        <Modal open onClose={() => setPerson(null)} title={deleted ? 'Bring back?' : 'Make active again?'} size="sm">
          <div className="space-y-4">
            {deleted ? <p className="text-sm text-paper-800"><b>{person.name}</b> goes back to the Inactive list. The login stays off until someone makes them active.</p> : <p className="text-sm text-paper-800"><b>{person.name}</b> will be able to sign in again with the same role, {roleName(person.role).toLowerCase()}. The saved leaving date and reason are cleared.</p>}
            <FormError>{error}</FormError>
            <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={() => setPerson(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={activate}>{busy ? 'Saving…' : deleted ? 'Bring back' : 'Make active'}</button></div>
          </div>
        </Modal>
      )}
    </Page>
  );
}
