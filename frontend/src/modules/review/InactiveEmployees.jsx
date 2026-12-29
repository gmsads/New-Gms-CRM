import { useState } from 'react';
import { Link } from 'react-router-dom';
import { UserX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import api from '../../services/api';
import Modal from '../../components/ui/Modal';
import { FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet } from '../finance/components/moneyUtils';
import { Filters, List, Loaded, Page, Tabs } from './parts';
import { day, roleName, useFilters } from './reviewUtils';

const WHY = { RESIGNED: 'Resigned', SUSPENDED: 'Suspended', OTHER: 'Other' };

export default function InactiveEmployees() {
  const { user } = useAuth();
  const { f, set, query } = useFilters({ status: 'INACTIVE' });
  const list = useApi(`/employees?limit=25&${query}`);
  const [person, setPerson] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const activate = async () => {
    setBusy(true); setError('');
    try {
      const r = await api.put(`/employees/${person._id}/status`, { status: 'ACTIVE', reason: 'Made active from the inactive employees list' }, user?.token);
      setDone([`${person.name} is active again and can sign in.`, r.back ? `${r.back} of their records came back to them.` : '', r.problem].filter(Boolean).join(' ')); setPerson(null); list.refetch();
    } catch (x) { setError(x.message || 'It was not saved.'); } finally { setBusy(false); }
  };
  const gone = f.status === 'INACTIVE';
  return (
    <Page icon={UserX} title="Inactive employees" text="People who left or are suspended. They cannot sign in." onRefresh={list.refetch}>
      <Filters f={f} set={set} placeholder="Name, email or employee ID" dates={false} />
      <Tabs label="Status" value={f.status} onChange={(status) => set({ status })} options={[['INACTIVE', 'Inactive'], ['SUSPENDED', 'Suspended']]} />
      {done && <p role="status" className="rounded-2xl bg-go-50 px-4 py-3 text-sm text-go-800">{done}</p>}
      <Loaded api={list}>
        <List rows={list.data?.employees || []} rowKey={(r) => r._id} page={f.page} total={list.data?.total || 0} onPage={(page) => set({ page })} empty={gone ? 'No inactive employees.' : 'Nobody is suspended.'}
          cols={[
            ['Name', (r) => <><Link to={`/hr/employees/${r._id}`} className="font-semibold text-ink-700 underline-offset-2 hover:underline">{r.name}</Link><div className="text-xs text-paper-600">{r.username}</div></>, { head: true }],
            ['Role', (r) => roleName(r.role)],
            ['Department', (r) => r.department || '—'],
            ['Reason', (r) => r.inactiveRemark || r.exitReason || WHY[r.inactiveReason] || '—'],
            [gone ? 'Left on' : 'Suspended', (r) => (gone ? day(r.exitDate || r.resignationDate) : r.suspendFrom ? `${day(r.suspendFrom)}${r.suspendTo ? ` to ${day(r.suspendTo)}` : ''}` : '—')],
            ['Action', (r) => <button type="button" className={btnQuiet} onClick={() => { setError(''); setDone(''); setPerson(r); }}>Make active</button>],
          ]} />
      </Loaded>
      {person && (
        <Modal open onClose={() => setPerson(null)} title="Make active again?" size="sm">
          <div className="space-y-4">
            <p className="text-sm text-paper-800"><b>{person.name}</b> will be able to sign in again with the same role, {roleName(person.role).toLowerCase()}. The saved leaving date and reason are cleared.</p>
            <FormError>{error}</FormError>
            <div className="flex justify-end gap-2"><button type="button" className={btnQuiet} onClick={() => setPerson(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy} onClick={activate}>{busy ? 'Saving…' : 'Make active'}</button></div>
          </div>
        </Modal>
      )}
    </Page>
  );
}
