// Notifications: everyone's own list; senders also get "Send a notice" and "Sent".
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, Send, History, Megaphone, Users, Building2, UserCheck, Globe2, CheckCheck, AlertTriangle, Search, X, CheckCircle2 } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { canSendNotices, timeAgo, roleName } from '../supportRoles';

const AUDIENCES = [
  { key: 'all', label: 'Everyone', icon: Globe2 },
  { key: 'roles', label: 'By role', icon: UserCheck },
  { key: 'departments', label: 'By department', icon: Building2 },
  { key: 'people', label: 'Pick people', icon: Users },
];

const plural = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;

function useLoad(path, token, key) {
  const [s, setS] = useState({ path: null, data: null, extra: null, error: null });
  useEffect(() => {
    if (!path) return undefined;
    let live = true;
    api.get(path, token)
      .then((r) => { if (live) setS({ path, data: r.data ?? r, extra: r, error: null }); })
      .catch((e) => { if (live) setS({ path, data: null, extra: null, error: e.message || 'Could not load.' }); });
    return () => { live = false; };
  }, [path, token, key]);
  return { ...s, loading: !!path && s.path !== path };
}

function Inbox({ token }) {
  const [key, setKey] = useState(0);
  const list = useLoad('/notifications?limit=50', token, key);
  const items = list.data || [];
  const unread = list.extra?.unread || 0;
  const readAll = async () => { await api.patch('/notifications/read-all', {}, token).catch(() => {}); setKey((k) => k + 1); };
  const readOne = async (n) => { if (!n.isRead) { await api.patch(`/notifications/${n._id}/read`, {}, token).catch(() => {}); setKey((k) => k + 1); } };
  return (
    <section className="rounded-3xl border border-paper-200 bg-white overflow-hidden">
      <header className="flex items-center justify-between gap-3 px-5 py-4 border-b border-paper-100">
        <div>
          <h2 className="text-base font-bold text-paper-900">My notifications</h2>
          <p className="text-xs text-paper-500">{unread ? `${unread} unread` : 'All caught up'}</p>
        </div>
        {unread > 0 && <button type="button" onClick={readAll} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-ink-50"><CheckCheck className="h-4 w-4" /> Mark all read</button>}
      </header>
      {list.loading && !items.length && <p className="p-8 text-center text-sm text-paper-500">Loading…</p>}
      {!list.loading && !items.length && <p className="p-10 text-center text-sm text-paper-500">No notifications yet.</p>}
      <ul className="divide-y divide-paper-100">
        {items.map((n) => {
          const important = /^Important:|^Urgent/.test(n.title) || n.priority === 'HIGH';
          return (
            <li key={n._id}>
              <button type="button" onClick={() => readOne(n)} className={`w-full flex gap-3 px-5 py-4 text-left ${n.isRead ? '' : 'bg-ink-50/40'}`}>
                <span className={`h-10 w-10 shrink-0 rounded-2xl flex items-center justify-center ${important ? 'bg-stop-50 text-stop-600' : 'bg-ink-50 text-ink-700'}`}>
                  {important ? <AlertTriangle className="h-5 w-5" /> : <Megaphone className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15px] leading-snug ${n.isRead ? 'text-paper-800' : 'font-semibold text-paper-900'}`}>{n.title}</span>
                  <span className="block text-sm text-paper-600 mt-1 whitespace-pre-line">{n.message}</span>
                  <span className="block text-xs text-paper-400 mt-1.5">{n.sender?.name ? `From ${n.sender.name} (${roleName(n.sender.role)}) · ` : ''}{timeAgo(n.createdAt)}</span>
                </span>
                {!n.isRead && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-ink-600" aria-label="Unread" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Compose({ token, onSent }) {
  const opts = useLoad('/notifications/audience', token, 0);
  const o = opts.data;
  const [form, setForm] = useState({ title: '', message: '', priority: 'Normal', type: 'all', values: [] });
  const [find, setFind] = useState('');
  const [state, setState] = useState({ busy: false, error: '', done: null });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggle = (v) => setForm((f) => ({ ...f, values: f.values.includes(v) ? f.values.filter((x) => x !== v) : [...f.values, v] }));

  const choices = useMemo(() => {
    if (!o) return [];
    if (form.type === 'roles') return o.roles.map((r) => ({ value: r, label: roleName(r), sub: plural(o.people.filter((p) => p.role === r).length) }));
    if (form.type === 'departments') return o.departments.map((d) => ({ value: d, label: /^[A-Z_]+$/.test(d) ? roleName(d) : d, sub: plural(o.people.filter((p) => p.department === d).length) }));
    if (form.type === 'people') {
      const q = find.trim().toLowerCase();
      return o.people.filter((p) => !q || p.name.toLowerCase().includes(q) || (p.employeeId || '').toLowerCase().includes(q))
        .map((p) => ({ value: p._id, label: p.name, sub: `${roleName(p.role)}${p.department ? ` · ${p.department}` : ''}` }));
    }
    return [];
  }, [o, form.type, find]);

  const reachCount = !o ? 0 : form.type === 'all' ? o.people.length
    : form.type === 'roles' ? o.people.filter((p) => form.values.includes(p.role)).length
      : form.type === 'departments' ? o.people.filter((p) => form.values.includes(p.department)).length
        : form.values.length;

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '', done: null });
    try {
      const r = await api.post('/notifications/send', { title: form.title, message: form.message, priority: form.priority, audience: { type: form.type, values: form.values } }, token);
      setState({ busy: false, error: '', done: r.data });
      setForm({ title: '', message: '', priority: 'Normal', type: 'all', values: [] });
      onSent?.();
    } catch (err) { setState({ busy: false, error: err.message || 'Could not send.', done: null }); }
  };

  if (opts.error) return <p className="rounded-2xl bg-stop-50 p-4 text-sm text-stop-700">{opts.error}</p>;
  return (
    <form onSubmit={submit} className="rounded-3xl border border-paper-200 bg-white overflow-hidden">
      <header className="px-5 py-4 text-white" style={{ background: 'linear-gradient(135deg, #393185, #2A2470)' }}>
        <h2 className="text-base font-bold flex items-center gap-2"><Megaphone className="h-5 w-5" /> Send a notice</h2>
        <p className="text-xs text-ink-100 mt-0.5">{o?.scope === 'team' ? 'Goes to people in your team.' : 'Goes to anyone in the company.'} It appears in their bell straight away.</p>
      </header>
      <div className="p-5 space-y-5">
        {state.done && (
          <div className="flex items-center gap-2 rounded-2xl bg-go-50 px-4 py-3 text-sm text-go-800" role="status">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> Sent to {state.done.recipientCount} {state.done.recipientCount === 1 ? 'person' : 'people'} ({state.done.label}).
          </div>
        )}
        <div>
          <div className="text-sm font-semibold text-paper-800 mb-2">Who should get it</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AUDIENCES.map((a) => (
              <button key={a.key} type="button" onClick={() => setForm((f) => ({ ...f, type: a.key, values: [] }))}
                className={`flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold ring-1 transition ${form.type === a.key ? 'bg-ink-700 text-white ring-ink-700 shadow-sm' : 'bg-white text-paper-700 ring-paper-200 hover:ring-ink-300'}`}>
                <a.icon className="h-4 w-4" /> {a.key === 'all' && o?.scope === 'team' ? 'My team' : a.label}
              </button>
            ))}
          </div>
          {form.type !== 'all' && (
            <div className="mt-3 rounded-2xl ring-1 ring-paper-200 p-2">
              {form.type === 'people' && (
                <label className="relative block mb-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-paper-400" />
                  <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search by name or employee ID" className="h-10 w-full rounded-xl bg-paper-50 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ink-200" />
                </label>
              )}
              <div className="max-h-56 overflow-y-auto grid sm:grid-cols-2 gap-1">
                {choices.map((c) => {
                  const on = form.values.includes(c.value);
                  return (
                    <button key={c.value} type="button" onClick={() => toggle(c.value)} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left ${on ? 'bg-ink-50 ring-1 ring-ink-200' : 'hover:bg-paper-50'}`}>
                      <span className={`h-4 w-4 shrink-0 rounded border flex items-center justify-center ${on ? 'bg-ink-700 border-ink-700' : 'border-paper-300'}`}>{on && <CheckCircle2 className="h-3 w-3 text-white" />}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-paper-900 truncate">{c.label}</span>
                        <span className="block text-[11px] text-paper-500 truncate">{c.sub}</span>
                      </span>
                    </button>
                  );
                })}
                {!choices.length && <p className="col-span-full py-4 text-center text-sm text-paper-500">{opts.loading ? 'Loading…' : 'Nothing to pick.'}</p>}
              </div>
            </div>
          )}
          <p className="mt-2 text-xs text-paper-500">Will reach <strong className="text-paper-800">{reachCount}</strong> {reachCount === 1 ? 'person' : 'people'}.</p>
        </div>

        <label className="block">
          <span className="text-sm font-semibold text-paper-800">Title</span>
          <input required maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Office closed on Monday" className="mt-1.5 h-11 w-full rounded-xl border border-paper-200 px-3 text-sm outline-none focus:border-ink-400 focus:ring-2 focus:ring-ink-100" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold text-paper-800">Message</span>
          <textarea required maxLength={2000} rows={5} value={form.message} onChange={(e) => set('message', e.target.value)} placeholder="Write the details people need." className="mt-1.5 w-full rounded-xl border border-paper-200 px-3 py-2.5 text-sm outline-none focus:border-ink-400 focus:ring-2 focus:ring-ink-100" />
          <span className="block text-right text-[11px] text-paper-400">{form.message.length}/2000</span>
        </label>
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-center gap-2.5 text-sm text-paper-700 cursor-pointer">
            <input type="checkbox" checked={form.priority === 'Important'} onChange={(e) => set('priority', e.target.checked ? 'Important' : 'Normal')} className="h-4 w-4 rounded accent-[#C42F2F]" />
            Mark as important (shown in red)
          </label>
          <button type="submit" disabled={state.busy || !reachCount} className="h-11 px-6 rounded-xl text-sm font-bold text-white shadow-sm disabled:opacity-50 flex items-center justify-center gap-2" style={{ background: 'linear-gradient(135deg, #2559A7, #2A2470)' }}>
            <Send className="h-4 w-4" /> {state.busy ? 'Sending…' : `Send to ${reachCount}`}
          </button>
        </div>
        {state.error && <p className="rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700" role="alert">{state.error}</p>}
      </div>
    </form>
  );
}

function Sent({ token, refresh }) {
  const list = useLoad('/notifications/sent', token, refresh);
  const items = list.data || [];
  return (
    <section className="rounded-3xl border border-paper-200 bg-white overflow-hidden">
      <header className="px-5 py-4 border-b border-paper-100">
        <h2 className="text-base font-bold text-paper-900">Sent notices</h2>
        <p className="text-xs text-paper-500">The last 50 you sent</p>
      </header>
      {!items.length && <p className="p-10 text-center text-sm text-paper-500">{list.loading ? 'Loading…' : 'Nothing sent yet.'}</p>}
      <ul className="divide-y divide-paper-100">
        {items.map((b) => (
          <li key={b._id} className="px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-paper-900">{b.priority === 'Important' && <span className="mr-1.5 rounded-md bg-stop-50 px-1.5 py-0.5 text-[11px] font-bold text-stop-700 ring-1 ring-stop-200">Important</span>}{b.title}</div>
                <p className="mt-1 text-sm text-paper-600 line-clamp-2">{b.message}</p>
              </div>
              <span className="shrink-0 text-xs text-paper-400">{timeAgo(b.createdAt)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-ink-50 px-2.5 py-1 font-semibold text-ink-700">{b.audience?.label}</span>
              <span className="rounded-full bg-paper-100 px-2.5 py-1 font-semibold text-paper-600">{b.recipientCount} {b.recipientCount === 1 ? 'person' : 'people'}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const token = user?.token;
  const sender = canSendNotices(user?.role);
  const [params, setParams] = useSearchParams();
  const tab = sender && ['send', 'sent'].includes(params.get('tab')) ? params.get('tab') : 'inbox';
  const [refresh, setRefresh] = useState(0);
  const tabs = [
    { key: 'inbox', label: 'Inbox', icon: Bell },
    ...(sender ? [{ key: 'send', label: 'Send', icon: Send }, { key: 'sent', label: 'Sent', icon: History }] : []),
  ];
  return (
    <div className="mx-auto max-w-[900px] space-y-5 pb-10">
      <header>
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-paper-900">Notifications</h1>
        <p className="text-sm text-paper-500 mt-1">{sender ? 'Read your notifications and send notices to your people.' : 'Notices and updates sent to you.'}</p>
      </header>
      {tabs.length > 1 && (
        <div role="tablist" className="grid grid-cols-3 gap-1 rounded-2xl bg-paper-100 p-1 sm:w-fit">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setParams(t.key === 'inbox' ? {} : { tab: t.key })}
              className={`flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl text-sm font-semibold transition ${tab === t.key ? 'bg-white text-ink-800 shadow-sm ring-1 ring-paper-200' : 'text-paper-500 hover:text-paper-900'}`}>
              <t.icon className="h-4 w-4 shrink-0" /> <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>
      )}
      {tab === 'inbox' && <Inbox token={token} />}
      {tab === 'send' && <Compose token={token} onSent={() => setRefresh((r) => r + 1)} />}
      {tab === 'sent' && <Sent token={token} refresh={refresh} />}
      {params.get('tab') && !sender && <p className="text-xs text-paper-400 flex items-center gap-1"><X className="h-3 w-3" /> Only managers can send notices.</p>}
    </div>
  );
}
