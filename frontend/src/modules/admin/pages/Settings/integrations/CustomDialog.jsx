// The admin's own connection: send CRM details to any service, receive leads from it, or both.
import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, RefreshCw } from 'lucide-react';
import api from '../../../../../services/api';
import { COLOURS } from './brands';
import FieldRows from './FieldRows';
import { API, btn, danger, detailOf, input, main, quiet } from './look';
import { Badge, CopyBox, Dialog, Field, Note, RecentLog, Section, Spin, Steps, Switch, Tile, Tip } from './ui';

const AUTH = [['none', 'No key needed'], ['bearer', 'API key or token (Bearer)'], ['header', 'Key in a header'], ['query', 'Key in the address'], ['basic', 'User name and password']];
const MAP = [['name', 'Name'], ['phone', 'Phone'], ['email', 'Email'], ['company', 'Company'], ['city', 'City'], ['product', 'Requirement'], ['message', 'Message']];
const EMPTY = { on: false, events: ['LEAD_ADDED'], method: 'POST', url: '', format: 'json', once: false, auth: { type: 'none', name: '', value: '' }, headers: [], fields: [] };

const fromPreset = (p) => ({
  name: p.name ?? p.title, preset: p.preset, colour: p.colour, note: '', send: { ...EMPTY, on: Boolean(p.send), ...p.send, auth: { ...EMPTY.auth, ...p.send?.auth } }, receive: { on: Boolean(p.receive), map: {} },
});
const fromItem = (i) => ({
  name: i.title, preset: i.preset, colour: i.colour, note: i.note || '', receive: { on: i.receive.on, map: i.receive.map },
  send: { ...EMPTY, ...i.send, url: '', events: i.send.on ? i.send.events : EMPTY.events, auth: { ...i.send.auth, value: '' }, headers: i.send.headers.map((h) => ({ ...h, value: '' })) },
});

function preview(send, labels) {
  const say = (r) => (r.secret ? '•••' : r.value.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, id) => (labels[id] ? `[${labels[id]}]` : '')));
  const out = {};
  for (const r of send.fields.filter((f) => f.key)) {
    if (send.format === 'form' || send.method === 'GET') { out[r.key] = say(r); continue; }
    const path = r.key.split('.'); let at = out;
    for (const p of path.slice(0, -1)) at = typeof at[p] === 'object' ? at[p] : (at[p] = {});
    at[path.at(-1)] = say(r);
  }
  return JSON.stringify(out, null, 2);
}

function Send({ send, item, preset, set, cat }) {
  const labels = cat?.fields || {};
  const ids = [...new Set(['event', 'time', ...send.events.flatMap((e) => cat?.events.find((x) => x.id === e)?.fields || [])])];
  const options = ids.map((id) => ({ id, label: labels[id] || id }));
  const pick = (e) => set({ events: send.events.includes(e) ? send.events.filter((x) => x !== e) : [...send.events, e] });
  const a = send.auth; const auth = (change) => set({ auth: { ...a, ...change } });
  const same = item?.send.auth.type === a.type && item.send.auth.saved;
  return (
    <>
      <Section title="When to send">
        <div className="flex flex-wrap gap-2">
          {(cat?.events || []).map((e) => {
            const on = send.events.includes(e.id);
            return <button key={e.id} type="button" aria-pressed={on} onClick={() => pick(e.id)} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{on && <Check className="h-4 w-4" aria-hidden="true" />}{e.title}</button>;
          })}
        </div>
      </Section>
      <Section title="Where to send">
        {preset?.steps && <Steps list={preset.steps} />}
        <Field label="Web address" inputMode="url" value={send.url} onChange={(e) => set({ url: e.target.value })} placeholder={item?.send.urlHost ? `Saved: ${item.send.urlHost}. Leave empty to keep it` : preset?.hint || 'https://'} hint="Starts with https://" />
        <label className="block text-sm font-medium text-slate-700">How to sign in
          <select value={a.type} onChange={(e) => auth({ type: e.target.value, name: '', value: '' })} className={`mt-1 ${input}`}>{AUTH.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
        </label>
        {a.type !== 'none' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {a.type !== 'bearer' && <Field label={{ header: 'Header name', query: 'Name of the key', basic: 'User name' }[a.type]} value={a.name} placeholder={{ header: 'X-Api-Key', query: 'api_key' }[a.type]} onChange={(e) => auth({ name: e.target.value })} />}
            <Field label={a.type === 'basic' ? 'Password' : 'Key'} secret saved={same} value={a.value} onChange={(e) => auth({ value: e.target.value })} />
          </div>
        )}
      </Section>
      <Section title="What to send" hint="Left: the name the service asks for. Right: the value, typed or taken from the CRM.">
        <FieldRows rows={send.fields} onChange={(fields) => set({ fields })} options={options} secrets />
      </Section>
      <details className="border-t border-slate-200 pt-3" open={send.headers.length > 0 || undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-900">More options</summary>
        <div className="space-y-4 pt-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Method<select value={send.method} onChange={(e) => set({ method: e.target.value })} className={`mt-1 ${input}`}>{['POST', 'PUT', 'PATCH', 'GET'].map((m) => <option key={m}>{m}</option>)}</select></label>
            {send.method !== 'GET' && <label className="block text-sm font-medium text-slate-700">Format<select value={send.format} onChange={(e) => set({ format: e.target.value })} className={`mt-1 ${input}`}><option value="json">JSON (most services)</option><option value="form">Form</option></select></label>}
          </div>
          <Switch label="Never send the same thing twice" hint="Turn on when a repeat would cost money or ring someone again. If an answer is lost, the CRM will not retry." on={send.once} onChange={(v) => set({ once: v })} />
          <div><p className="mb-2 text-sm font-medium text-slate-700">Extra headers</p><FieldRows rows={send.headers} onChange={(headers) => set({ headers })} always noun="header" /></div>
        </div>
      </details>
    </>
  );
}

function Receive({ item, map, set, token }) {
  const [last, setLast] = useState(undefined);
  const id = item?.id; const path = item?.receive.path;
  const load = useCallback(() => { if (id && path) api.get(`/integrations/custom/${id}/last`, token).then((r) => setLast(r.data), () => setLast(null)); }, [id, path, token]);
  useEffect(() => { load(); }, [load]);
  if (!path) return <Section title="Receive leads"><p className="text-sm text-slate-700">Save first. You then get a private link to paste into the other service.</p></Section>;
  return (
    <Section title="Receive leads" hint="Whatever is sent to this link becomes a lead in Lead Pool Master.">
      <CopyBox label="Your private link" value={`${API}${path}`} />
      <Steps list={['Paste this link in the other service, where it asks for a webhook or callback URL.', 'Send one test lead from there.', 'Come back and check that each detail below is right.']} />
      <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-medium text-slate-900">Which detail is which</h4><button type="button" onClick={load} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-blue-700 hover:underline"><RefreshCw className="h-4 w-4" />Look again</button></div>
      {last ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {MAP.map(([key, label]) => (
            <label key={key} className="block min-w-0 text-sm font-medium text-slate-700">{label}
              <select value={map[key] || ''} onChange={(e) => set({ ...map, [key]: e.target.value })} className={`mt-1 ${input}`}>
                <option value="">{last.read[key] && !map[key] ? `Found by itself: ${String(last.read[key]).slice(0, 40)}` : 'Find by itself'}</option>
                {map[key] && !last.paths.some((p) => p.path === map[key]) && <option value={map[key]}>{map[key]}</option>}
                {last.paths.map((p) => <option key={p.path} value={p.path}>{p.path}: {String(p.value).slice(0, 40)}</option>)}
              </select>
            </label>
          ))}
        </div>
      ) : <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{last === undefined ? 'Looking…' : 'Nothing has arrived yet. The CRM finds name, phone and other details by itself. After the first message you can correct them here.'}</p>}
    </Section>
  );
}

export default function CustomDialog({ item, preset, token, phone, onChange, onRefresh, onDelete, onClose }) {
  const [start, setStart] = useState(() => (item ? fromItem(item) : fromPreset(preset)));
  const [form, setForm] = useState(start);
  const [cat, setCat] = useState(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const [reply, setReply] = useState('');
  const [asking, setAsking] = useState('');
  const [testPhone, setTestPhone] = useState(phone);
  const [runs, setRuns] = useState(0);
  const dirty = JSON.stringify(form) !== JSON.stringify(start);
  const { send, receive } = form;
  const usesPhone = send.on && send.fields.some((f) => !f.secret && /\{\{\s*(vendor_)?phone/.test(f.value));

  useEffect(() => { api.get('/integrations/catalogue', token).then((r) => setCat(r.data), (e) => setNote({ bad: true, text: e.message })); }, [token]);
  const set = (change) => { setNote(null); setReply(''); setForm((f) => ({ ...f, ...change })); };
  const setSend = (change) => { setNote(null); setReply(''); setForm((f) => ({ ...f, send: { ...f.send, ...change } })); };

  const save = async (then, extra) => {
    if (then === 'test' && usesPhone && !/^[6-9]\d{9}$/.test(testPhone.replace(/\D/g, '').slice(-10))) { setNote({ bad: true, text: 'Enter your own 10-digit mobile number for the test.' }); return; }
    setBusy(then || 'save'); setNote(null); setReply(''); setAsking('');
    try {
      let now = item;
      if (!item || dirty || extra) {
        const res = await api.post('/integrations/custom', { id: item?.id, ...form, ...extra }, token);
        now = res.data; onChange(now);
        const fresh = fromItem(now); setStart(fresh); setForm(fresh); setNote({ text: 'Saved.' });
      }
      if (then === 'test') {
        const res = await api.post(`/integrations/custom/${now.id}/test`, { phone: testPhone }, token);
        setNote({ bad: res.problem, text: res.message }); setReply(res.data?.reply || ''); onRefresh();
      }
    } catch (e) { setNote({ bad: true, text: e.message }); }
    setBusy(''); setRuns((n) => n + 1);
  };
  const toggle = async () => {
    setBusy('toggle'); setNote(null);
    try { onChange((await api.post('/integrations/toggle', { provider: item.provider, isActive: !item.isActive }, token)).data); } catch (e) { setNote({ bad: true, text: e.message }); }
    setBusy('');
  };
  const remove = async () => {
    setBusy('delete'); setAsking('');
    try { await api.delete(`/integrations/custom/${item.id}`, token); onDelete(); } catch (e) { setNote({ bad: true, text: e.message }); setBusy(''); }
  };

  const footer = (
    <>
      <Note note={note} />
      {reply && <details className="text-xs" open><summary className="cursor-pointer py-1 font-medium text-blue-700">What it answered</summary><pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-2 text-slate-700">{reply}</pre></details>}
      {asking ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-700">{asking === 'delete' ? `Delete ${item.title}? Its keys and sending history are deleted and its link stops working. Leads you already have stay.` : 'Make a new link? The old one stops working at once, so you must replace it wherever you used it.'}</p>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={() => (asking === 'delete' ? remove() : save('', { newLink: true }))} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>{asking === 'delete' ? 'Delete' : 'Make a new link'}</button><button type="button" onClick={() => setAsking('')} className={quiet}>Cancel</button></div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" form="custom-form" disabled={Boolean(busy) || (item && !dirty)} className={main}>{busy === 'save' && <Spin />}Save</button>
          {send.on && <button type="button" disabled={Boolean(busy)} onClick={() => save('test')} className={quiet}>{busy === 'test' && <Spin />}{item && !dirty ? 'Send a test' : 'Save and test'}</button>}
          {item && <button type="button" disabled={Boolean(busy)} onClick={toggle} className={quiet}>{item.isActive ? 'Turn off' : 'Turn on'}</button>}
          {item?.receive.path && <button type="button" disabled={Boolean(busy)} onClick={() => setAsking('link')} className={quiet}>New link</button>}
          {item && <button type="button" disabled={Boolean(busy)} onClick={() => setAsking('delete')} className={danger}>Delete</button>}
        </div>
      )}
    </>
  );

  return (
    <Dialog wide={send.on} title={form.name || preset?.title || 'New connection'} tile={<Tile item={{ title: form.name || preset?.title, colour: form.colour, preset: form.preset }} />} badge={item && <Badge item={item} />} dirty={dirty} footer={footer} onClose={onClose}>
      {(item?.keyUnreadable || item?.lastError) && !note && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{detailOf(item)}</p>}
      {!item && preset?.warn && <Tip>{preset.warn}</Tip>}
      <div className={send.on ? 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]' : ''}>
        <form id="custom-form" noValidate onSubmit={(e) => { e.preventDefault(); save(''); }} className="min-w-0 space-y-5">
          <Section title="About">
            <Field label="Name" value={form.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} hint={receive.on ? 'Leads show this as their source.' : ''} />
            <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-1">
              {Object.entries(COLOURS).map(([id, hex]) => (
                <button key={id} type="button" role="radio" aria-checked={form.colour === id} aria-label={id} onClick={() => set({ colour: id })} className="grid h-11 w-11 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                  <span className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ background: hex }}>{form.colour === id && <Check className="h-4 w-4" />}</span>
                </button>
              ))}
            </div>
          </Section>
          <Section title="What it does">
            <Switch label={<span className="inline-flex items-center gap-1.5"><ArrowUpRight className="h-4 w-4 text-blue-700" aria-hidden="true" />Send details from the CRM</span>} hint="When a lead, order or payment comes in" on={send.on} onChange={(v) => setSend({ on: v })} />
            <Switch label={<span className="inline-flex items-center gap-1.5"><ArrowDownLeft className="h-4 w-4 text-emerald-700" aria-hidden="true" />Receive leads into the CRM</span>} hint="Through a private link" on={receive.on} onChange={(v) => set({ receive: { ...receive, on: v } })} />
          </Section>
          {send.on && <Send send={send} item={item} preset={preset} set={setSend} cat={cat} />}
          {receive.on && <Receive key={runs} item={item} map={receive.map} set={(map) => set({ receive: { ...receive, map } })} token={token} />}
        </form>
        {send.on && (
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-0 lg:self-start">
            <div><h3 className="mb-2 text-sm font-semibold text-slate-900">What the service will get</h3>
              <pre aria-label="Preview" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">{preview(send, cat?.fields || {})}</pre></div>
            {usesPhone && <Field label="Mobile number for the test" inputMode="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} hint="Use your own. A calling service will really ring it." />}
          </aside>
        )}
      </div>
      {item?.send.on && <RecentLog key={`s${runs}`} sent provider={item.provider} token={token} />}
      {item?.receive.on && <RecentLog key={`r${runs}`} provider={item.provider} token={token} onRefresh={onRefresh} />}
    </Dialog>
  );
}
