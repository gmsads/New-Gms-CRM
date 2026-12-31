// Type a name to find a person. Arrow keys, Enter and Escape work too.
import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Users } from 'lucide-react';
import UserAvatar from '../../../components/common/UserAvatar';
import { ROLE_LABEL } from './perfFormat';

/** people: [{ _id, name, role }]. `value` is '' for the whole team, which is offered when `wholeTeam` is set. */
export default function PersonPicker({ people, value, onChange, me, wholeTeam }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef(null);
  const list = useRef(null);
  const id = useId();

  const close = () => { setOpen(false); setText(''); setAt(0); };
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!box.current?.contains(e.target)) close(); };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [open]);
  useEffect(() => { list.current?.querySelector('[data-at="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at, open]);

  const label = (p) => (String(p._id) === String(me) ? `${p.name} (me)` : p.name);
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // People whose name matches come first, then people matched by their role.
  const has = (s) => words.every((w) => s.toLowerCase().includes(w));
  const byName = people.filter((p) => has(p.name || ''));
  const found = [...byName, ...people.filter((p) => !byName.includes(p) && has(`${p.name} ${ROLE_LABEL(p.role)}`))];
  const options = [...(wholeTeam && !words.length ? [{ _id: '', name: 'Whole team' }] : []), ...found];
  const chosen = people.find((p) => String(p._id) === String(value));
  const pick = (o) => { onChange(String(o._id)); close(); };
  const keys = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, Math.min(options.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
    else if (e.key === 'Enter' && options[at]) { e.preventDefault(); pick(options[at]); }
  };

  return (
    <div ref={box} className="relative w-full sm:w-[250px]">
      <button type="button" onClick={() => (open ? close() : setOpen(true))} aria-haspopup="listbox" aria-expanded={open} aria-label={`Show performance for ${chosen ? label(chosen) : 'the whole team'}`}
        className="flex h-11 w-full items-center gap-2 rounded-xl border border-paper-200 bg-white pl-3 pr-2.5 text-left text-sm font-medium text-ink-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink-300">
        {chosen ? <UserAvatar name={chosen.name} photo={chosen.profileImage} size={24} /> : <Users className="h-4 w-4 text-ink-500" />}
        <span className="min-w-0 flex-1 truncate">{chosen ? label(chosen) : 'Whole team'}</span>
        <ChevronDown className={`h-4 w-4 text-paper-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 rounded-2xl border border-paper-200 bg-white p-2 shadow-xl sm:left-auto sm:right-0 sm:w-[340px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-paper-400" />
            <input autoFocus role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={options[at] ? `${id}-${at}` : undefined} aria-label="Type a name" placeholder="Type a name"
              value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} onKeyDown={keys}
              className="h-11 w-full rounded-xl bg-paper-50 pl-9 pr-3 text-base sm:text-sm text-ink-950 focus:outline-none focus:ring-2 focus:ring-ink-300" />
          </div>
          <ul ref={list} id={id} role="listbox" aria-label="People" className="mt-2 max-h-72 overflow-y-auto">
            {options.map((o, i) => {
              const on = String(o._id) === String(value || '');
              return (
                <li key={o._id || 'team'} id={`${id}-${i}`} role="option" aria-selected={on} data-at={i === at} onClick={() => pick(o)} onMouseEnter={() => setAt(i)}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 ${i === at ? 'bg-ink-50' : ''}`}>
                  {o._id ? <UserAvatar name={o.name} photo={o.profileImage} size={28} /> : <Users className="mx-1.5 h-4 w-4 text-ink-500" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-950">{o._id ? label(o) : o.name}</span>
                  {o.role && <span className="shrink-0 rounded-md bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-700">{ROLE_LABEL(o.role)}</span>}
                  {on && <Check className="h-4 w-4 shrink-0 text-go-600" />}
                </li>
              );
            })}
            {!options.length && <li className="px-3 py-6 text-center text-sm text-paper-500">No one matches “{text}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
