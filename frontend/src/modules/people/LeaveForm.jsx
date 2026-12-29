import { useEffect, useState } from 'react';
import DateInput from '../../components/ui/DateInput';
import api from '../../services/api';
import { Field } from '../finance/components/money';
import { inputCls } from '../finance/components/moneyUtils';
import { FormDialog, StaffSelect } from './peopleParts';
import { EXIT_TYPES, istToday, plural, roleName, saidOf, useStaff } from './peopleUtils';

const WAYS = [
  ['notice', 'Leaving later', 'They keep working until the last day. New leads stop now.'],
  ['now', 'Already left', 'The login is switched off now and their work goes to the manager.'],
  ['away', 'Away for some time', 'The login is switched off. Their work is lent out and comes back with them.'],
];

/** Someone leaves, or is away. The one form for it, wherever it is opened. */
export default function LeaveForm({ token, person, way: first = 'notice', onClose, onDone }) {
  const people = useStaff(token, { open: !person }).filter((p) => !p.noticeUntil);
  const [way, setWay] = useState(first);
  const [f, setF] = useState({ employee: person?._id || person?.id || '', exitType: 'RESIGNED', resignationDate: istToday(), lastDay: '', from: istToday(), to: '', reason: '' });
  const [work, setWork] = useState(null);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    let live = true;
    if (f.employee) api.get(`/handover/people/${f.employee}`, token).then((r) => live && setWork(r.data)).catch(() => live && setWork(null));
    return () => { live = false; };
  }, [f.employee, token]);
  const name = person?.name || people.find((p) => p._id === f.employee)?.name || 'They';

  const save = async () => {
    if (way === 'away') {
      const r = await api.put(`/employees/${f.employee}/status`, { status: 'SUSPENDED', inactiveReason: 'SUSPENDED', suspendFrom: f.from, suspendTo: f.to, reason: f.reason }, token);
      return onDone(saidOf(name, r), f.employee, way);
    }
    const r = await api.post('/hr-exit', { employee: f.employee, exitType: f.exitType, resignationDate: f.resignationDate, lastDay: f.lastDay, reason: f.reason, leaveNow: way === 'now' }, token);
    return onDone(saidOf(name, r.data), f.employee, way);
  };
  const date = (label, key, limits) => <Field label={label}><DateInput aria-label={label} required {...limits} className={inputCls} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>;

  return (
    <FormDialog title={person ? `${person.name} is leaving or away` : 'Someone is leaving or away'} action={way === 'notice' ? 'Start notice' : 'Switch off login'} danger={way !== 'notice'} save={save} onClose={onClose}>
      {!person && <Field label="Who?"><StaffSelect people={people} value={f.employee} onChange={(employee) => set({ employee })} /></Field>}
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium text-paper-700">What is happening?</legend>
        {WAYS.map(([k, title, text]) => (
          <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 ${way === k ? 'bg-ink-50 ring-ink-500' : 'ring-paper-200'}`}>
            <input type="radio" name="way" className="mt-0.5 h-5 w-5 shrink-0 accent-ink-600" checked={way === k} onChange={() => setWay(k)} />
            <span className="min-w-0 text-sm"><span className="block font-semibold text-ink-950">{title}</span><span className="block text-paper-600">{text}</span></span>
          </label>
        ))}
      </fieldset>
      {way === 'away' ? (
        <div className="grid grid-cols-2 gap-3">{date('From', 'from', {})}{date('Expected back', 'to', { min: f.from })}</div>
      ) : (
        <>
          <Field label="Why are they leaving?"><select className={inputCls} value={f.exitType} onChange={(e) => set({ exitType: e.target.value })}>{EXIT_TYPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            {date(f.exitType === 'RESIGNED' ? 'Resigned on' : 'Told on', 'resignationDate', { max: istToday() })}
            {date('Last working day', 'lastDay', way === 'now' ? { min: f.resignationDate, max: istToday() } : { min: istToday() })}
          </div>
        </>
      )}
      <Field label="Reason"><textarea required rows={2} maxLength={1000} className={inputCls} value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
      {work && work.total > 0 && (
        <p className="rounded-2xl bg-paper-50 p-3 text-sm text-paper-800">
          {plural(work.open, 'open item')}{work.clients ? ` for ${plural(work.clients, 'client')}` : ''}{work.overdue ? `, ${work.overdue} overdue` : ''}. {way === 'notice' ? 'On the last day this goes' : 'This goes'} to {work.manager?.name || 'Admin'}, who shares it out.
        </p>
      )}
    </FormDialog>
  );
}

/** Someone comes back: the login works again, and work that was only lent returns to them. */
export function BackForm({ token, person, onClose, onDone }) {
  const save = async () => {
    const r = await api.put(`/employees/${person._id}/status`, { status: 'ACTIVE', reason: 'Made active again' }, token);
    onDone([`${person.name} is active again and can sign in.`, r.back ? `${plural(r.back, 'record')} came back to them.` : '', r.problem].filter(Boolean).join(' '));
  };
  return (
    <FormDialog title={`Make ${person.name} active again?`} action="Make active" save={save} onClose={onClose}>
      <p className="text-sm text-paper-800">{person.name} can sign in again with the same role, {roleName(person.role)}. {person.status === 'SUSPENDED' ? 'Work that was lent out and is still open comes back to them.' : 'Work given to others when they left stays with those people.'}</p>
    </FormDialog>
  );
}
