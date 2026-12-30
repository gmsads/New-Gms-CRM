import { useEffect, useState } from 'react';
import api from '../../services/api';
import { FormDialog, Nothing } from '../../modules/people/peopleParts';
import { niceDay, roleName } from '../../modules/people/peopleUtils';
import { FormError } from '../../modules/finance/components/money';

/**
 * Gives one client who is waiting in Work Handover to one person: the order together with
 * the client's prospects, follow-ups and meetings, so the client never ends up with two people.
 */
export default function AssignPerson({ assign, client, from, token, onClose, onDone }) {
  const [people, setPeople] = useState(null);
  const [to, setTo] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    api.get(`/handover/receivers?lane=${assign.lane}&owner=${assign.owner}`, token)
      .then((r) => live && setPeople(r.data || [])).catch((e) => live && setErr(e.message || 'Could not load the team.'));
    return () => { live = false; };
  }, [assign.lane, assign.owner, token]);
  const save = async () => {
    await api.post('/handover/share', { owner: assign.owner, lane: assign.lane, to: [to], clients: [assign.client] }, token);
    onDone();
  };
  return (
    <FormDialog title={`Give ${client} to someone`} action="Assign" ready={!!to} save={save} onClose={onClose}>
      <p className="text-sm text-paper-700">They get this client&rsquo;s orders, follow-ups and meetings. {from ? `${from} keeps` : 'The first person keeps'} the credit for orders already closed. New orders count for the new person.</p>
      <FormError>{err}</FormError>
      {!people && !err && <Nothing>Loading people…</Nothing>}
      {people?.length === 0 && <Nothing>Nobody in this team can take this work. Add people to the team, or ask Admin.</Nothing>}
      {people?.length > 0 && (
        <fieldset className="grid max-h-72 gap-2 overflow-y-auto p-0.5">
          <legend className="sr-only">New person</legend>
          {people.map((p) => (
            <label key={p.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 ring-1 ${to === p.id ? 'bg-ink-50 ring-ink-500' : 'bg-white ring-paper-200'}`}>
              <input type="radio" name="new-person" className="h-5 w-5 shrink-0 accent-ink-600" checked={to === p.id} onChange={() => setTo(p.id)} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-ink-950">{p.name}</span>
                <span className={`block text-xs ${p.leaveUntil ? 'text-stop-700' : 'text-paper-600'}`}>{p.leaveUntil ? `On leave till ${niceDay(p.leaveUntil)}` : roleName(p.role)}</span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-paper-600">{p.load} open</span>
            </label>
          ))}
        </fieldset>
      )}
    </FormDialog>
  );
}
