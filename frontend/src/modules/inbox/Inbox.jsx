// WhatsApp chats: the list on the left, the open chat on the right. On a phone, one at a time.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { inboxApi } from '../../services/api';
import { field, quiet } from '../vendors/bits';
import useLive from './useLive';
import ChatPane from './ChatPane';

const FILTERS = [['', 'All'], ['needs', 'Needs reply'], ['unassigned', 'Not assigned']];
const MANAGERS = ['ADMIN', 'MD_CEO', 'MD', 'CEO', 'COO', 'BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const istDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const when = (d) => (istDay(d) === istDay(Date.now())
  ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
  : new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }));

function ChatRow({ c, open, onOpen }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(c._id)} aria-current={open ? 'true' : undefined}
        className={`block w-full px-4 py-3 text-left ${open ? 'bg-ink-50' : 'hover:bg-paper-50'}`}>
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-semibold text-ink-950">{c.name || `+${c.phone}`}</span>
          <span className="shrink-0 text-xs text-paper-600">{when(c.lastMessageAt)}</span>
        </span>
        <span className="mt-0.5 block truncate text-sm text-paper-600">{c.lastFrom === 'out' ? 'You: ' : ''}{c.lastText}</span>
        {(c.needsReply || c.kind === 'vendor' || c.stopped) && (
          <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-semibold">
            {c.needsReply && <span className="rounded-full bg-gold-50 px-2 py-0.5 text-gold-800 ring-1 ring-gold-200">Needs reply</span>}
            {c.kind === 'vendor' && <span className="rounded-full bg-paper-100 px-2 py-0.5 text-ink-900">Vendor</span>}
            {c.stopped && <span className="rounded-full bg-paper-100 px-2 py-0.5 text-ink-900">Sent STOP</span>}
          </span>
        )}
      </button>
    </li>
  );
}

export default function Inbox() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const chatId = params.get('chat');
  const [filter, setFilter] = useState('');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [firstMore, setFirstMore] = useState(false);
  const [old, setOld] = useState({ key: '', rows: [], more: false }); // older pages, for one search only
  const [error, setError] = useState('');
  const asked = useRef(0);

  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 300); return () => clearTimeout(t); }, [typed]);
  const query = useCallback((before) => `?${new URLSearchParams({ ...(filter && { filter }), ...(q && { q }), ...(before && { before }) })}`, [filter, q]);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const r = await inboxApi.list(query(), user.token);
      if (mine !== asked.current) return; // the filter changed while this was loading
      setRows(r.data); setFirstMore(r.more); setError('');
    } catch (e) { if (mine === asked.current) setError(e.message || 'Could not load the chats.'); }
  }, [query, user.token]);
  useLive(load, 10000);

  const key = `${filter}|${q}`;
  const older = old.key === key ? old.rows : [];
  const more = old.key === key ? old.more : firstMore;

  const loadOlder = async () => {
    const all = [...rows, ...older];
    try {
      const r = await inboxApi.list(query(all[all.length - 1].lastMessageAt), user.token);
      setOld({ key, rows: [...older, ...r.data], more: r.more });
    } catch (e) { setError(e.message); }
  };
  const open = (id) => setParams(id ? { chat: id } : {});
  const changed = useCallback(() => { load(); window.dispatchEvent(new Event('refreshSidebarStats')); }, [load]);

  const seen = new Set((rows || []).map((r) => r._id));
  const shown = rows && [...rows, ...older.filter((r) => !seen.has(r._id))];
  const filters = MANAGERS.includes(user.role) ? FILTERS : FILTERS.slice(0, 2);

  return (
    <div className="flex h-[calc(100dvh-7rem-var(--dock,0px))] min-h-[440px] flex-col gap-4 lg:h-[calc(100dvh-9rem-var(--dock,0px))]">
      <h1 className={`text-2xl font-semibold text-ink-950 ${chatId ? 'hidden lg:block' : ''}`}>WhatsApp chats</h1>
      <div className="grid min-h-0 flex-1 overflow-hidden rounded-2xl bg-white ring-1 ring-paper-200 lg:grid-cols-[340px_minmax(0,1fr)]">
        <section aria-label="Chats" className={`min-h-0 flex-col border-paper-200 lg:flex lg:border-r ${chatId ? 'hidden' : 'flex'}`}>
          <div className="space-y-3 border-b border-paper-200 p-3">
            <label className="relative block">
              <span className="sr-only">Search by name or number</span>
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-paper-600" aria-hidden="true" />
              <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name or number" className={`${field} pl-9`} />
            </label>
            <div className="flex gap-1.5" role="group" aria-label="Show">
              {filters.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                  className={`h-11 whitespace-nowrap rounded-xl px-3 text-sm font-semibold sm:h-9 ${filter === key ? 'bg-ink-700 text-white' : 'text-ink-800 hover:bg-paper-100'}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {error && <p role="alert" className="m-3 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
            {!rows && !error && <p className="p-4 text-sm text-paper-600">Loading chats…</p>}
            {shown?.length === 0 && <p className="p-4 text-sm text-paper-600">{q ? 'No chat matches this search.' : filter === 'needs' ? 'Nobody is waiting for a reply.' : filter ? 'Every chat has someone looking after it.' : 'No chats yet. When a client writes to your WhatsApp number, the chat shows here.'}</p>}
            {shown?.length > 0 && <ul className="divide-y divide-paper-200">{shown.map((c) => <ChatRow key={c._id} c={c} open={c._id === chatId} onOpen={open} />)}</ul>}
            {more && shown?.length > 0 && <div className="p-3"><button type="button" onClick={loadOlder} className={`${quiet} w-full`}>Show older chats</button></div>}
          </div>
        </section>
        <section aria-label="Open chat" className={`min-h-0 min-w-0 flex-col lg:flex ${chatId ? 'flex' : 'hidden'}`}>
          {chatId ? <ChatPane key={chatId} id={chatId} token={user.token} onBack={() => open(null)} onChanged={changed} />
            : <p className="m-auto p-6 text-sm text-paper-600">Pick a chat to read it.</p>}
        </section>
      </div>
    </div>
  );
}
