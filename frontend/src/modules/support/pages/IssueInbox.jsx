// Issues raised to me (or my department): filter by status, reply, mark resolved.
import { useEffect, useState } from 'react';
import { Inbox } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import IssueCard from '../components/IssueCard';

const FILTERS = [
  { key: 'active', label: 'Needs action' },
  { key: 'Open', label: 'New' },
  { key: 'In progress', label: 'In progress' },
  { key: 'Resolved', label: 'Resolved' },
  { key: 'all', label: 'All' },
];

export default function IssueInbox() {
  const { user } = useAuth();
  const token = user?.token;
  const [filter, setFilter] = useState('active');
  const [s, setS] = useState({ key: null, items: [], counts: {} });
  const [cats, setCats] = useState([]);
  const [reload, setReload] = useState(0);
  const path = `/issues/inbox${filter === 'all' ? '' : `?status=${encodeURIComponent(filter)}`}`;

  useEffect(() => {
    let live = true;
    api.get(path, token).then((r) => { if (live) setS({ key: path, items: r.data || [], counts: r.counts || {} }); }).catch(() => { if (live) setS({ key: path, items: [], counts: {} }); });
    return () => { live = false; };
  }, [path, token, reload]);
  useEffect(() => {
    let live = true;
    api.get('/issues/options', token).then((r) => { if (live) setCats(r.data?.categories || []); }).catch(() => {});
    return () => { live = false; };
  }, [token]);

  const c = s.counts;
  const countOf = (k) => (k === 'active' ? (c.Open || 0) + (c['In progress'] || 0) : k === 'all' ? Object.values(c).reduce((a, b) => a + b, 0) : c[k] || 0);
  const replace = (u) => { setS((x) => ({ ...x, items: x.items.map((i) => (i._id === u._id ? u : i)) })); setReload((r) => r + 1); };
  const loading = s.key !== path && !s.items.length;

  return (
    <div className="mx-auto max-w-[900px] space-y-5 pb-10">
      <header className="flex items-center gap-3">
        <span className="h-12 w-12 rounded-2xl text-white flex items-center justify-center shadow-sm" style={{ background: 'linear-gradient(135deg, #2559A7, #2A2470)' }}><Inbox className="h-6 w-6" /></span>
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-paper-900">Issues raised to me</h1>
          <p className="text-sm text-paper-500">Problems your people have raised. Reply, then mark them resolved.</p>
        </div>
      </header>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}
            className={`rounded-2xl px-3 py-2.5 text-left ring-1 transition ${filter === f.key ? 'bg-ink-700 text-white ring-ink-700 shadow-sm' : 'bg-white ring-paper-200 hover:ring-ink-200'}`}>
            <span className={`block text-xl font-bold tabular-nums ${filter === f.key ? 'text-white' : 'text-paper-900'}`}>{countOf(f.key)}</span>
            <span className={`block text-xs font-medium ${filter === f.key ? 'text-ink-100' : 'text-paper-500'}`}>{f.label}</span>
          </button>
        ))}
      </div>

      <div className={`space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
        {!loading && !s.items.length && <div className="rounded-3xl border border-dashed border-paper-300 p-10 text-center text-sm text-paper-500">Nothing here. Issues raised to you will appear in this list.</div>}
        {s.items.map((i) => <IssueCard key={i._id} issue={i} categories={cats} token={token} asHandler onChange={replace} />)}
      </div>
    </div>
  );
}
