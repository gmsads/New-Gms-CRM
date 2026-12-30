import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { roleName } from '../../modules/support/supportRoles';
import { niceDay } from '../../modules/payroll/payFormat';
import { CAN_ASSIGN, closerOf, sinceText, stateText } from '../../utils/orderPeople';
import AssignPerson from './AssignPerson';

const Tag = ({ p, dark }) => {
  const t = stateText(p);
  if (!t) return null;
  const tone = p.state === 'AWAY' ? (dark ? 'bg-gold-400/20 text-gold-100' : 'bg-gold-50 text-gold-800') : (dark ? 'bg-white/15 text-white' : 'bg-paper-100 text-paper-700');
  return <span className={`ml-1.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium leading-none ${tone}`}>{t}</span>;
};

/** Small, for cards, lists and job screens: one line for the closer, a second only when someone else handles it. */
export function PeopleLines({ order, closerLabel = 'Closed by', className = 'text-xs text-paper-600' }) {
  const people = order?.people;
  const closer = closerOf(order);
  if (!closer && !people?.handler) return null;
  const name = 'font-semibold text-paper-900';
  return (
    <div className={`space-y-1 break-words ${className}`}>
      {closer && <p>{closerLabel} <span className={name}>{closer.name}</span><Tag p={closer} /></p>}
      {people?.needsPerson
        ? <p className="font-semibold text-stop-700">Needs a new person</p>
        : people?.handler && <p>Handled by <span className={name}>{people.handler.name}</span>{sinceText(people) && ` ${sinceText(people)}`}<Tag p={people.handler} /></p>}
    </div>
  );
}

/** Order details, on the dark header: both names, the history, and a way to give the order to someone. */
export default function OrderPeople({ order, onAssigned }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const people = order.people;
  const closer = closerOf(order);
  const field = people?.field || order.fieldExec;
  const handler = people?.handler;
  const history = people?.history || [];
  const name = 'font-semibold text-white';
  const present = handler || closer;
  const action = 'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-ink-800 hover:bg-ink-50';
  return (
    <div className="mt-2 space-y-1 text-sm text-ink-200 break-words">
      <p>
        Closed by <span className={name}>{closer?.name || 'not recorded'}</span>
        {closer?.role && <span className="text-xs"> ({roleName(closer.role)})</span>}
        <Tag p={closer} dark />
        {field?.name && <>, with <span className={name}>{field.name}</span><span className="text-xs"> (Field Exec)</span><Tag p={field} dark /></>}
      </p>
      {people?.needsPerson ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p><span className="font-semibold text-gold-100">Needs a new person</span>{handler && people.contact && <span className="text-xs"> (with {handler.name} for now)</span>}</p>
          {CAN_ASSIGN.includes(user?.role) && (people.assign
            ? <button type="button" onClick={() => setAssigning(true)} className={action}><UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Assign</button>
            : present?.id && <Link to={`/handover?tab=person&id=${present.id}`} className={action}><UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Hand over their work</Link>)}
        </div>
      ) : handler && (
        <p>
          Handled by <span className={name}>{handler.name}</span>
          {handler.role && <span className="text-xs"> ({roleName(handler.role)})</span>}
          {sinceText(people) && ` ${sinceText(people)}`}
          <Tag p={handler} dark />
        </p>
      )}
      {history.length > 0 && (
        <div>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-8 items-center text-xs font-semibold text-white underline underline-offset-2">{open ? 'Hide history' : 'History'}</button>
          {open && (
            <ol className="mt-1 max-h-40 space-y-1.5 overflow-y-auto border-l-2 border-white/25 pl-3 text-xs">
              {history.map((h, i) => <li key={i}>{niceDay(h.at)}: <span className="text-white">{h.from || 'nobody'} to {h.to || 'nobody'}</span>{h.by ? `, by ${h.by}` : ''}</li>)}
            </ol>
          )}
        </div>
      )}
      {assigning && createPortal(<AssignPerson assign={people.assign} client={order.clientSnapshot?.company || order.clientSnapshot?.name || 'this client'} from={closer?.name} token={user.token} onClose={() => setAssigning(false)} onDone={() => { setAssigning(false); onAssigned?.(); }} />, document.body)}
    </div>
  );
}
