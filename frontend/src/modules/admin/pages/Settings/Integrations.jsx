import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Loader2, Plus, Search } from 'lucide-react';
import api from '../../../../services/api';
import { useAuth } from '../../../../context/AuthContext';
import AppDialog from './integrations/AppDialog';
import CustomDialog from './integrations/CustomDialog';
import Gallery from './integrations/Gallery';
import SourceDialog from './integrations/SourceDialog';
import { WORDS } from './integrations/brands';
import { detailOf, input, main, quiet } from './integrations/look';
import { Badge, Tile } from './integrations/ui';

/**
 * Settings > Integrations (admins).
 * Everything the CRM is connected to, and the Add integration gallery. The windows are in ./integrations.
 */
const GROUPS = [
  ['own', 'Your own connections'], ['leads', 'Lead sources'], ['payments', 'Payments'], ['ai', 'AI'], ['calling', 'Voice calling'], ['messages', 'Messages'],
];
const FILTERS = [['all', 'All'], ['on', 'Connected'], ['fix', 'Needs attention']];
const card = 'flex h-full w-full min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const needsFix = (i) => i.status !== 'NOT_CONNECTED' && Boolean(i.lastError || i.keyUnreadable);

function Card({ item, onOpen }) {
  const inside = (
    <>
      <span className="flex w-full items-start gap-3">
        <Tile item={item} />
        <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-slate-900">{item.title}</span><span className="mt-0.5 block break-words text-sm text-slate-600">{item.desc}</span></span>
        <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
      </span>
      <span className="mt-auto pt-3"><Badge item={item} /></span>
      {item.status !== 'NOT_CONNECTED' && detailOf(item) && <span className={`mt-2 line-clamp-2 break-words text-xs ${needsFix(item) ? 'text-red-700' : 'text-slate-500'}`}>{detailOf(item)}</span>}
    </>
  );
  return item.kind === 'elsewhere' ? <Link to="/communications/whatsapp" className={card}>{inside}</Link> : <button type="button" onClick={() => onOpen(item.provider)} className={card}>{inside}</button>;
}

export default function Integrations() {
  const { user } = useAuth();
  const token = user?.token;
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const [adding, setAdding] = useState(null); // 'gallery', or the starting point that was picked
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setError('');
    try { setItems((await api.get('/integrations', token)).data); } catch (e) { setError(e.message || 'Could not load.'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const word = text.trim().toLowerCase();
  const shown = (items || []).filter((i) => i.group !== 'later' && `${i.title} ${i.desc} ${WORDS[i.provider] || ''}`.toLowerCase().includes(word)
    && (filter === 'all' || (filter === 'on' ? i.status === 'CONNECTED' : needsFix(i))));
  const later = (items || []).filter((i) => i.group === 'later');
  const current = items?.find((i) => i.provider === open);
  const preset = adding && adding !== 'gallery' ? adding : null;

  const change = (d) => setItems((all) => (all.some((i) => i.provider === d.provider) ? all.map((i) => (i.provider === d.provider ? d : i)) : [...all, d]));
  const close = () => { setOpen(''); setAdding(null); load(); };
  const pick = (i) => {
    if (i.kind === 'elsewhere') { navigate('/communications/whatsapp'); return; }
    if (i.provider) { setAdding(null); setOpen(i.provider); } else setAdding(i);
  };
  const shared = { token, onChange: change, onRefresh: load, onClose: close };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-slate-900">Integrations</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Connect the services you use. Enquiries from lead sources go to <Link to="/telecrm/pool" className="font-medium text-blue-700 underline">Lead Pool Master</Link> with their source name.</p>
        </div>
        <button type="button" disabled={!items} onClick={() => setAdding('gallery')} className={`${main} w-full sm:w-auto`}><Plus className="h-5 w-5" aria-hidden="true" />Add integration</button>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-700">
          <span className="min-w-0 flex-1">{error}</span><button type="button" onClick={load} className={quiet}>Try again</button>
        </div>
      )}
      {!items && !error && <div role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>}

      {items && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block sm:w-72"><span className="sr-only">Search integrations</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search" className={`${input} pl-10`} /></label>
            <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
              {FILTERS.map(([id, label]) => {
                const n = items.filter((i) => i.group !== 'later' && (id === 'all' || (id === 'on' ? i.status === 'CONNECTED' : needsFix(i)))).length;
                return <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`min-h-11 rounded-full border px-4 text-sm font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${filter === id ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{label} {n}</button>;
              })}
            </div>
          </div>

          {!shown.length && <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">{filter === 'fix' && !word ? 'Nothing needs attention.' : 'Nothing found here. Press Add integration to connect something new.'}</p>}
          {GROUPS.map(([id, title]) => {
            const list = shown.filter((i) => i.group === id);
            return list.length > 0 && (
              <section key={id} aria-labelledby={`g-${id}`}>
                <h2 id={`g-${id}`} className="mb-3 text-base font-semibold text-slate-900">{title}</h2>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((i) => <li key={i.provider} className="min-w-0"><Card item={i} onOpen={setOpen} /></li>)}</ul>
              </section>
            );
          })}

          {filter === 'all' && !word && later.length > 0 && (
            <section aria-labelledby="g-later">
              <h2 id="g-later" className="mb-3 text-base font-semibold text-slate-900">Not available yet</h2>
              <ul className="grid gap-x-6 gap-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                {later.map((i) => <li key={i.provider}><span className="font-medium text-slate-800">{i.title}</span><span className="block text-slate-600">{i.desc}</span></li>)}
              </ul>
            </section>
          )}
        </>
      )}

      {adding === 'gallery' && <Gallery items={items} onPick={pick} onClose={() => setAdding(null)} />}
      {(preset || current?.kind === 'custom') && (
        // One window from "new" to "saved", so the test result stays on screen.
        <CustomDialog key={preset ? `new-${preset.preset}` : current.provider} item={current} preset={preset} phone={user?.phone || ''} {...shared} onDelete={() => { setItems((all) => all.filter((i) => i.provider !== open)); close(); }}
          onChange={(d) => { change(d); setOpen(d.provider); }} />
      )}
      {current && ['razorpay', 'ai', 'exotel', 'outpero'].includes(current.kind) && <AppDialog key={current.provider} item={current} {...shared} />}
      {current && !['razorpay', 'ai', 'exotel', 'outpero', 'custom', 'elsewhere'].includes(current.kind) && <SourceDialog key={current.provider} item={current} {...shared} />}
    </div>
  );
}
