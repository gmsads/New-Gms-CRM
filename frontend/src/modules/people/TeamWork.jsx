// Home page of the digital marketing and video teams, and the work page of the IT team.
import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import api, { teamWorkApi } from '../../services/api';
import DateInput from '../../components/ui/DateInput';
import { Field, FormError } from '../finance/components/money';
import { btnPrimary, btnQuiet, inputCls } from '../finance/components/moneyUtils';
import { Chip, Loaded, Page, Tabs, Tile } from '../review/parts';
import { FormDialog, Notice, Panel, Person } from './peopleParts';
import { istToday, niceDay, plural } from './peopleUtils';

const DONE = 'Done';
const dayOf = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const late = (t) => t.status !== DONE && t.dueDate && dayOf(t.dueDate) < istToday();
const today = (t) => t.status !== DONE && t.dueDate && dayOf(t.dueDate) === istToday();
const openOf = (list) => list.filter((t) => t.status !== DONE);

function Row({ t, onMove, busy }) {
  const next = { 'To Do': ['In Progress', 'Start'], 'In Progress': [DONE, 'Mark done'], Done: ['To Do', 'Open again'] }[t.status];
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 text-sm">
      <div className="min-w-0 flex-1 basis-56">
        <p className={`break-words font-medium ${t.status === DONE ? 'text-paper-600 line-through' : 'text-ink-950'}`}>{t.title}</p>
        {t.description && <p className="break-words text-paper-600">{t.description}</p>}
        <p className={late(t) ? 'font-medium text-stop-700' : 'text-paper-600'}>{[t.dueDate ? `${late(t) ? 'Was due' : 'Due'} ${niceDay(t.dueDate)}` : 'No date', t.givenBy && `given by ${t.givenBy}`].filter(Boolean).join(', ')}</p>
      </div>
      <div className="flex items-center gap-2">
        {['High', 'Urgent'].includes(t.priority) && t.status !== DONE && <Chip tone="stop">{t.priority}</Chip>}
        {t.status === 'In Progress' && <Chip tone="gold">In progress</Chip>}
        <button type="button" disabled={busy} aria-label={`${next[1]}: ${t.title}`} className={`${btnQuiet} h-11`} onClick={() => onMove(t, next[0])}>{next[1]}</button>
      </div>
    </li>
  );
}

const Tasks = ({ list, empty, ...rest }) => (list.length ? <ul className="divide-y divide-paper-100">{list.map((t) => <Row key={t.id} t={t} {...rest} />)}</ul> : <p className="py-6 text-center text-sm text-paper-600">{empty}</p>);

function TaskForm({ team, to, token, onClose, onDone }) {
  const [f, setF] = useState({ title: '', description: '', priority: 'Medium', dueDate: '', assignedTo: to || '' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => { await teamWorkApi.add({ ...f, assignedTo: f.assignedTo || undefined, dueDate: f.dueDate || undefined }, token); onDone('Task added.'); };
  return (
    <FormDialog title="Add a task" action="Add task" ready={f.title.trim().length > 2} save={save} onClose={onClose}>
      <Field label="What has to be done"><input required minLength={3} maxLength={200} className={inputCls} value={f.title} onChange={set('title')} /></Field>
      <Field label="Details"><textarea rows={2} maxLength={1000} className={inputCls} value={f.description} onChange={set('description')} /></Field>
      {team.length > 0 && <Field label="Who does it"><select className={inputCls} value={f.assignedTo} onChange={set('assignedTo')}><option value="">Me</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.title})</option>)}</select></Field>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Finish by"><DateInput className={inputCls} value={f.dueDate} onChange={set('dueDate')} /></Field>
        <Field label="Priority"><select className={inputCls} value={f.priority} onChange={set('priority')}>{['Low', 'Medium', 'High', 'Urgent'].map((x) => <option key={x}>{x}</option>)}</select></Field>
      </div>
    </FormDialog>
  );
}

export default function TeamWork() {
  const { user } = useAuth();
  const res = useApi('/team-work');
  const [view, setView] = useState('mine');
  const [adding, setAdding] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const d = res.data?.data;
  const lead = !!d?.lead;
  const again = (m) => { setAdding(null); setErr(''); if (m) setMsg(m); res.refetch(); };
  const move = async (t, status) => {
    setBusy(t.id); setErr(''); setMsg('');
    try { await api.put(`/tasks/${t.id}`, { status }, user.token); res.refetch(); } catch (e) { setErr(e.message || 'Could not save.'); }
    setBusy('');
  };
  const list = !d ? [] : view === 'team' && lead ? d.team.flatMap((p) => p.tasks) : d.mine;
  const doneList = list.filter((t) => t.status === DONE);

  return (
    <Page icon={ClipboardList} title={`Hello, ${user?.name || ''}`} text={d?.title || 'Your work'} onRefresh={() => again()} action={<button type="button" className={`${btnPrimary} h-11 flex-1`} onClick={() => setAdding({})}><Plus className="h-4 w-4" aria-hidden="true" />Add task</button>}>
      <Notice>{msg}</Notice>
      <FormError>{err}</FormError>
      <Loaded api={res}>
        {d && (
          <>
            {lead && <Tabs label="Show" value={view} options={[['mine', 'My work'], ['team', `My team (${d.team.length})`]]} onChange={setView} />}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile label="Open tasks" value={openOf(list).length} />
              <Tile label="Due today" value={list.filter(today).length} />
              <Tile label="Late" value={list.filter(late).length} tone={list.some(late) ? 'text-stop-700' : undefined} />
              <Tile label="Done, last 30 days" value={doneList.length} />
            </div>
            {view === 'mine' || !lead ? (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <Panel title="To do"><Tasks list={openOf(d.mine)} empty="Nothing to do. Tasks your manager gives you show here." onMove={move} busy={!!busy} /></Panel>
                <Panel title="Done in the last 30 days"><Tasks list={doneList} empty="Nothing finished yet." onMove={move} busy={!!busy} /></Panel>
              </div>
            ) : d.team.length === 0 ? <p className="rounded-3xl bg-white px-5 py-12 text-center text-sm text-paper-600 ring-1 ring-paper-200">Nobody reports to you yet. HR or Admin adds your team on each employee&apos;s page, under Reports to.</p> : (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {d.team.map((p) => (
                  <Panel key={p.id} title={<Person p={p} sub={`${p.title}, ${plural(openOf(p.tasks).length, 'open task')}`} />} action={<button type="button" className={`${btnQuiet} h-11`} aria-label={`Give ${p.name} a task`} onClick={() => setAdding({ to: p.id })}>Give task</button>}>
                    <Tasks list={openOf(p.tasks)} empty="No open tasks." onMove={move} busy={!!busy} />
                  </Panel>
                ))}
              </div>
            )}
          </>
        )}
      </Loaded>
      {adding && <TaskForm team={lead ? d.team : []} to={adding.to} token={user.token} onClose={() => setAdding(null)} onDone={again} />}
    </Page>
  );
}
