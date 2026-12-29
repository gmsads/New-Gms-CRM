import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DoorOpen } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { btnPrimary } from '../finance/components/moneyUtils';
import { Chip, Filters, List, Loaded, Page, Tabs, Tile } from '../review/parts';
import { Notice, Person } from './peopleParts';
import LeaveForm from './LeaveForm';
import { EXIT, niceDay, plural } from './peopleUtils';

/** What is left to do, in a few words. */
const todo = (e) => {
  if (!e.check) return '—';
  const c = e.check;
  const list = [!c.work.done && 'work', !c.assets.done && plural(c.assets.open, 'item'), !c.money.done && 'money', !c.letters.done && 'letters'].filter(Boolean);
  return list.length ? list.join(', ') : 'All done, ready to close';
};

export default function ExitsPage() {
  const { user } = useAuth();
  const go = useNavigate();
  const res = useApi('/hr-exit');
  const [tab, setTab] = useState('open');
  const [f, setF] = useState({ search: '' });
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState('');
  const all = res.data?.data || [];
  const n = (s) => all.filter((e) => e.status === s).length;
  const words = f.search.trim().toLowerCase();
  const rows = all.filter((e) => (tab === 'open' ? !!e.check : tab === 'done' ? !e.check : true) && (!words || e.person.name.toLowerCase().includes(words)));
  const saved = (m, id, way) => {
    setAdding(false); setMsg(m);
    if (way === 'away') res.refetch(); else go(`/hr/exit/${id}`, { state: { said: m } });
  };
  return (
    <Page icon={DoorOpen} title="People leaving" text="Work, company items, money and letters, until everything is settled." onRefresh={res.refetch}
      action={<button type="button" className={`${btnPrimary} h-11 flex-1`} onClick={() => setAdding(true)}>Someone is leaving</button>}>
      <Notice>{msg}</Notice>
      <Loaded api={res}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="On notice" value={n('NOTICE')} />
          <Tile label="Last day reached" value={all.filter((e) => e.overdue || e.lastDayToday).length} tone="text-stop-700" sub="Login still on" />
          <Tile label="Left, still open" value={n('LEFT')} />
          <Tile label="Items not returned" value={all.reduce((s, e) => s + (e.check?.assets.open || 0), 0)} />
        </div>
        <Tabs label="Show" value={tab} onChange={setTab} options={[['open', 'Open'], ['done', 'Finished'], ['all', 'All']]} />
        <Filters f={f} set={(p) => setF((x) => ({ ...x, ...p }))} placeholder="Name" dates={false} />
        <List rows={rows} rowKey={(e) => e.id} empty={all.length ? 'Nobody here.' : 'Nobody is leaving. When someone resigns, start here.'} cols={[
          ['Person', (e) => <Person p={e.person} to={`/hr/exit/${e.person.id}`} />, { head: true }],
          ['Status', (e) => <Chip tone={e.overdue ? 'stop' : EXIT[e.status][1]}>{e.overdue ? 'Last day passed' : e.lastDayToday ? 'Last day today' : EXIT[e.status][0]}</Chip>],
          ['Last working day', (e) => niceDay(e.lastDay) || 'Not set'], ['Still to do', todo],
          ['Details', (e) => <button type="button" className="min-h-10 font-semibold text-ink-700 underline" onClick={() => go(`/hr/exit/${e.person.id}`)}>Open</button>, { right: true }],
        ]} />
      </Loaded>
      {adding && <LeaveForm token={user.token} onClose={() => setAdding(false)} onDone={saved} />}
    </Page>
  );
}
