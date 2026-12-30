import { useEffect, useState } from 'react';
import { CalendarOff } from 'lucide-react';
import useApi from '../../hooks/useApi';
import api from '../../services/api';
import { btnPrimary, btnQuiet } from '../finance/components/moneyUtils';
import { Chip, Loaded } from '../review/parts';
import { FormDialog, Notice, Nothing, Panel, Person } from './peopleParts';
import { niceDay, plural, roleName } from './peopleUtils';

const span = (l) => (l.from === l.to ? niceDay(l.from) : `${niceDay(l.from)} to ${niceDay(l.to)}`);
const STATE = { OPEN: ['Not decided', 'stop'], PLANNED: ['Planned', 'gold'], MOVED: ['Covered', 'go'], KEPT: ['Work stays', 'plain'] };
const listed = (names) => (names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** What happens to the work of one person on leave, in one or two sentences. */
function said(l) {
  const w = l.work;
  if (l.state === 'MOVED') return `${plural(l.moved, 'item')} moved${l.people.length ? ` to ${listed(l.people.map((p) => p.name))}` : ''}. What is still open goes back on its own the day after the leave.`;
  if (l.state === 'KEPT') return 'You chose to leave the work with them.';
  if (l.state === 'PLANNED') return `On ${niceDay(l.from)}, ${l.scope === 'ALL' ? 'all open work moves' : 'the work due in those days moves'} ${l.people.length ? `to ${listed(l.people.map((p) => p.name))}` : 'to the manager to share out'}.`;
  if (!w?.open) return 'No open work in their name.';
  return `${w.due ? `${plural(w.due, 'item')} due by the end of this leave` : 'Nothing is due in these days'}, ${w.open} open in all${w.noDate ? ` (${plural(w.noDate, 'job')} without a due date)` : ''}.`;
}

function PlanForm({ l, token, onClose, onSaved }) {
  const [scope, setScope] = useState(l.scope || l.suggested);
  const [to, setTo] = useState(() => new Set(l.people.map((p) => p.id)));
  const [people, setPeople] = useState(null);
  const [err, setErr] = useState('');
  const lanes = l.work.lanes.map((x) => x.lane).join();
  useEffect(() => {
    let live = true;
    Promise.all(lanes.split(',').map((lane) => api.get(`/handover/receivers?lane=${lane}&owner=${l.person.id}`, token)))
      .then((all) => { if (live) setPeople([...new Map(all.flatMap((r) => r.data).map((p) => [p.id, p])).values()]); })
      .catch((e) => { if (live) { setErr(e.message); setPeople([]); } });
    return () => { live = false; };
  }, [lanes, l.person.id, token]);
  const flip = (id) => setTo((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const save = async () => {
    const { data } = await api.post(`/handover/leaves/${l.id}`, { scope, people: [...to] }, token);
    onSaved(data.state === 'MOVED' ? `${plural(data.moved, 'item')} moved. ${data.problem || (to.size ? '' : 'Share it out under "To share out".')}`.trim()
      : data.state === 'PLANNED' ? `Saved. The work moves on ${niceDay(l.from)}, and comes back after the leave.` : `Saved. The work stays with ${l.person.name}.`);
  };
  const choices = [
    ['DUE', 'Only what is due', `Clients with something due or overdue by ${niceDay(l.to)}: ${plural(l.work.dueMoves, 'item')}`],
    ['ALL', 'All open work', `${plural(l.work.open, 'item')}. Best for a long leave`],
    ['NONE', 'Nothing moves', 'They will do it when they are back'],
  ];
  return (
    <FormDialog title={`While ${l.person.name} is away`} action={l.now && scope !== 'NONE' ? 'Move the work now' : 'Save'} save={save} onClose={onClose} size="md">
      <p className="text-sm text-paper-700">{span(l)}, {plural(l.days, 'day')}.</p>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink-950">What moves?</legend>
        <div className="grid gap-2">
          {choices.map(([v, title, hint]) => (
            <label key={v} className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 ring-1 ${scope === v ? 'bg-ink-50 ring-ink-500' : 'bg-white ring-paper-200'}`}>
              <input type="radio" name="scope" className="mt-0.5 h-5 w-5 shrink-0 accent-ink-600" checked={scope === v} onChange={() => setScope(v)} />
              <span className="min-w-0"><span className="block text-sm font-semibold text-ink-950">{title}{v === l.suggested ? ' (suggested)' : ''}</span><span className="block text-sm text-paper-600">{hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      {scope !== 'NONE' && (
        <fieldset>
          <legend className="mb-1 text-sm font-semibold text-ink-950">Who looks after it?</legend>
          <p className="mb-2 text-sm text-paper-600">Pick one or more. Pick nobody to share it out yourself.</p>
          {people === null && <Nothing>Loading people…</Nothing>}
          {people?.length === 0 && <Nothing>{err || 'Nobody else in this team can take this work. It goes to the manager.'}</Nothing>}
          <div className="grid max-h-64 gap-2 overflow-y-auto p-0.5">
            {(people || []).map((p) => (
              <label key={p.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 ring-1 ${to.has(p.id) ? 'bg-ink-50 ring-ink-500' : 'bg-white ring-paper-200'}`}>
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-ink-600" checked={to.has(p.id)} onChange={() => flip(p.id)} />
                <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold text-ink-950">{p.name}</span><span className={`block text-xs ${p.leaveUntil ? 'text-stop-700' : 'text-paper-600'}`}>{p.leaveUntil ? `On leave until ${niceDay(p.leaveUntil)}` : roleName(p.role)}</span></span>
                <span className="shrink-0 text-xs tabular-nums text-paper-600">{p.load} open</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </FormDialog>
  );
}

function Row({ l, onPlan, onShare, onBack }) {
  const [label, tone] = l.state === 'OPEN' && !l.work?.open ? ['Nothing open', 'plain'] : STATE[l.state];
  return (
    <li className="grid gap-3 py-4 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] lg:items-center">
      <Person p={l.person} />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-950"><span>{span(l)} ({plural(l.days, 'day')})</span>{l.now && <Chip tone="gold">Away now</Chip>}<Chip tone={tone}>{label}</Chip></p>
        <p className="mt-1 break-words text-sm text-paper-600">{said(l)}</p>
        {l.elsewhere > l.waiting && <p className="mt-1 break-words text-sm text-gold-900">{plural(l.elsewhere - l.waiting, 'item')} waiting with another manager to be given out.</p>}
        {l.problem && l.waiting > 0 && <p className="mt-1 break-words text-sm text-gold-900">{l.problem}</p>}
      </div>
      <div className="flex flex-wrap gap-2 lg:justify-end">
        {l.waiting > 0 && <button type="button" className={`${btnPrimary} h-11`} onClick={onShare}>Share out {l.waiting}</button>}
        {l.state === 'MOVED' && <button type="button" className={`${btnQuiet} h-11`} onClick={() => onBack(l)}>Back early</button>}
        {l.state !== 'MOVED' && l.work?.open > 0 && <button type="button" className={`${l.state === 'OPEN' ? btnPrimary : btnQuiet} h-11`} onClick={() => onPlan(l)}>{l.state === 'OPEN' ? 'Choose cover' : 'Change'}</button>}
      </div>
    </li>
  );
}

/** Everyone in the team with approved leave now or soon, and who does their work meanwhile. */
export default function LeaveCover({ token, onShare }) {
  const res = useApi('/handover/leaves');
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const [bad, setBad] = useState('');
  const list = res.data?.data || [];
  const back = async (l) => {
    if (!window.confirm(`Is ${l.person.name} back at work? What is still open goes back to them now.`)) return;
    setBad('');
    try { const r = await api.post(`/handover/people/${l.person.id}/give-back`, {}, token); setMsg(`${plural(r.data.back, 'item')} went back to ${l.person.name}.`); res.refetch(); } catch (e) { setMsg(''); setBad(e.message); }
  };
  return (
    <Loaded api={res}>
      <Notice>{msg}</Notice>
      <Notice tone="gold">{bad}</Notice>
      <Panel title="Work during leave">
        <p className="text-sm text-paper-600">Choose who looks after the clients and jobs of anyone on approved leave. The work moves on the first day of leave and comes back by itself when it ends.</p>
        {list.length === 0
          ? <div className="mt-4 flex items-center gap-3 rounded-2xl bg-paper-50 p-4"><CalendarOff className="h-5 w-5 shrink-0 text-paper-500" aria-hidden="true" /><Nothing>Nobody in your team has approved leave in the next 60 days.</Nothing></div>
          : <ul className="mt-2 divide-y divide-paper-100">{list.map((l) => <Row key={l.id} l={l} onPlan={setForm} onShare={onShare} onBack={back} />)}</ul>}
      </Panel>
      {form && <PlanForm l={form} token={token} onClose={() => setForm(null)} onSaved={(m) => { setForm(null); setBad(''); setMsg(m); res.refetch(); }} />}
    </Loaded>
  );
}
