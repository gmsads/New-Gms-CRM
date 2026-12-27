// Setting up Razorpay, Exotel, Outpero, Claude and ChatGPT.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../../../services/api';
import FieldRows from './FieldRows';
import { API, btn, danger, detailOf, input, main, quiet } from './look';
import { Badge, CopyBox, Dialog, Field, Note, RecentLog, Section, Spin, Steps, Switch, Tile, Tip } from './ui';

const startOf = (item) => {
  const c = item.config;
  if (item.kind === 'razorpay') return { keyId: c.keyId, keySecret: '', options: c.options };
  if (item.kind === 'exotel') return { sid: c.sid, apiKey: '', apiToken: '', region: c.region, number: c.number, options: c.options };
  if (item.kind === 'ai') return { key: '', model: c.model, use: c.chosen };
  return { leadUrl: c.leadUrl, leadSecret: '', signSecret: '', noSigning: false, options: c.options };
};
const REMOVE = {
  razorpay: 'New payment links cannot be made, and payments on links already sent will not be added by themselves.',
  outpero: 'The AI will stop calling your leads, and results will not come back.',
  exotel: 'Staff will call from their own phones, without recording or talk time. Saved recordings stay.',
  ai: 'The saved key is deleted. If it is answering on WhatsApp now, automatic replies stop.',
};
const HOURS = Array.from({ length: 25 }, (_, h) => [h, h === 0 || h === 24 ? 'Midnight' : h === 12 ? '12 noon' : h < 12 ? `${h} am` : `${h - 12} pm`]);

function Razorpay({ item, form, set, opt, on }) {
  const c = item.config; const o = form.options;
  return (
    <>
      <Section title="Your Razorpay key" hint="In the Razorpay dashboard, open Account and Settings, then API Keys.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Key ID" value={form.keyId} onChange={(e) => set({ keyId: e.target.value })} hint="Starts with rzp_live_" />
          <Field label="Key Secret" secret saved={c.keySecretSet} value={form.keySecret} onChange={(e) => set({ keySecret: e.target.value })} hint="Shown once, when the key is made" />
        </div>
        {/^rzp_test/.test(form.keyId) && <Tip>This is a test key. You can try payment links, but the payments are not real and are not added to orders.</Tip>}
      </Section>
      <Section title="Payment links">
        <label className="block text-sm font-medium text-slate-700">Link works for (days)
          <input type="number" inputMode="numeric" min={1} max={180} value={o.expiryDays} onChange={(e) => opt({ expiryDays: e.target.value === '' ? '' : Number(e.target.value) })} className={`mt-1 ${input} sm:w-40`} />
        </label>
        <Switch label="Client can pay in parts" on={o.acceptPartial} onChange={(v) => opt({ acceptPartial: v })} />
        <Switch label="Razorpay sends the link by SMS" on={o.notifySms} onChange={(v) => opt({ notifySms: v })} />
        <Switch label="Razorpay sends the link by email" hint="Only when the client has an email" on={o.notifyEmail} onChange={(v) => opt({ notifyEmail: v })} />
        <Switch label="Razorpay reminds the client before the link ends" on={o.remind} onChange={(v) => opt({ remind: v })} />
      </Section>
      <Section title="When a client pays">
        <Switch label="Confirm the payment by itself" hint={o.autoVerify ? 'The order balance changes at once, with no approval.' : 'Off: the payment waits in Payment Verification, like any other.'} on={o.autoVerify} onChange={(v) => opt({ autoVerify: v })} />
      </Section>
      {on && (
        <Section title="Tell Razorpay where to report payments" hint="Without this, the CRM still checks open links every half hour.">
          <CopyBox label="Webhook URL" value={`${API}${c.path}`} />
          <CopyBox label="Webhook secret" value={c.key} />
          <Steps list={['In Razorpay, open Account and Settings, then Webhooks, and add a new one.', 'Paste the URL and the secret above.', 'Tick payment_link.paid, payment_link.partially_paid, payment_link.expired and payment_link.cancelled, then save.']} />
          <p className="text-sm text-slate-600">To send a link, open an order and use the Razorpay payment link box.</p>
        </Section>
      )}
    </>
  );
}

function Ai({ item, form, set }) {
  const c = item.config; const gpt = item.provider === 'CHATGPT';
  return (
    <>
      <Section title={`Your ${item.title} key`} hint={gpt ? 'Make one at platform.openai.com, under API keys. It is separate from a ChatGPT Plus plan and needs its own credit.' : 'Make one at platform.claude.com, under API keys. It is separate from a Claude Pro plan and needs its own credit.'}>
        <Field label="API key" secret saved={c.keySet} value={form.key} onChange={(e) => set({ key: e.target.value })} />
      </Section>
      <Section title="Model">
        <div role="radiogroup" aria-label="Model" className="grid gap-2">
          {c.models.map((m) => (
            <label key={m.id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border p-3 ${form.model === m.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
              <input type="radio" name="model" checked={form.model === m.id} onChange={() => set({ model: m.id })} className="h-4 w-4" />
              <span className="min-w-0"><span className="block text-sm font-medium text-slate-900">{m.name}</span><span className="block text-xs text-slate-600">{m.about}</span></span>
            </label>
          ))}
        </div>
      </Section>
      <Section title="WhatsApp replies">
        {c.chosen
          ? <p className="text-sm text-slate-700">{item.title} is the one chosen to answer on WhatsApp.</p>
          : <Switch label={`Use ${item.title} for WhatsApp replies`} hint={`Replaces ${gpt ? 'Claude' : 'ChatGPT'}. Only one answers at a time.`} on={form.use} onChange={(v) => set({ use: v })} />}
        <p className="text-sm text-slate-600">Automatic replies are {c.repliesOn ? 'on' : 'off'}. Turn them on or off, and tell the AI about your business, in <Link to="/communications/whatsapp" className="font-medium text-blue-700 underline">WhatsApp settings</Link>.</p>
      </Section>
    </>
  );
}

function Outpero({ item, form, set, opt, on, sources }) {
  const c = item.config; const o = form.options;
  const pick = (s) => opt({ sources: o.sources.includes(s) ? o.sources.filter((x) => x !== s) : [...o.sources, s] });
  const hour = (label, key, list) => (
    <label className="block text-sm font-medium text-slate-700">{label}
      <select value={o[key]} onChange={(e) => opt({ [key]: Number(e.target.value) })} className={`mt-1 ${input}`}>{list.map(([h, t]) => <option key={h} value={h}>{t}</option>)}</select>
    </label>
  );
  return (
    <>
      <Section title="Your AI employee" hint="In Outpero, open your AI employee, then Instant leads, then Connect leads. You need an Outpero phone number and calling credit there.">
        <Field label="Lead link" value={form.leadUrl} onChange={(e) => set({ leadUrl: e.target.value })} placeholder="https://.../lead-intake/..." inputMode="url" />
        <Field label="Lead secret" secret saved={c.leadSecretSet} value={form.leadSecret} onChange={(e) => set({ leadSecret: e.target.value })} />
      </Section>
      <Section title="When to call">
        <p className="text-sm text-slate-700">Your team can press AI call on any lead.</p>
        <Switch label="Also call new leads by itself" hint="Imported lists are never called by themselves." on={o.auto} onChange={(v) => opt({ auto: v })} />
        {o.auto && (
          <fieldset><legend className="mb-2 text-sm font-medium text-slate-700">Call new leads from</legend>
            <div className="flex flex-wrap gap-2">
              {[...new Set([...sources, ...o.sources])].map((s) => (
                <button key={s} type="button" aria-pressed={o.sources.includes(s)} onClick={() => pick(s)} className={`min-h-11 rounded-full border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${o.sources.includes(s) ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{s}</button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          {hour('Call from', 'fromHour', HOURS.slice(0, 24))}
          {hour('Until', 'toHour', HOURS.slice(1))}
          <label className="block text-sm font-medium text-slate-700">Most calls a day
            <input type="number" inputMode="numeric" min={1} max={1000} value={o.dailyLimit} onChange={(e) => opt({ dailyLimit: e.target.value === '' ? '' : Number(e.target.value) })} className={`mt-1 ${input}`} />
          </label>
        </div>
        {on && <p className="text-sm text-slate-600">{item.usedToday} of {c.options.dailyLimit} calls used today.</p>}
      </Section>
      <Section title="What the AI knows before it calls" hint="Use the same names as in your AI employee’s script. The phone number is always sent.">
        <FieldRows rows={o.fields} onChange={(fields) => opt({ fields })} options={c.leadFields} />
      </Section>
      {on && (
        <Section title="Bring the result back" hint="The outcome, summary and recording are added to the lead’s history.">
          <CopyBox label="Results link" value={`${API}${c.path}`} />
          <Steps list={['In Outpero, open your AI employee, then Post-Call, then Post-Call Webhooks.', 'Add this link and save.']} />
          <Field label="Signing secret (optional)" secret saved={c.signSecretSet && !form.noSigning} value={form.signSecret} onChange={(e) => set({ signSecret: e.target.value })} hint="If you turned on signing in Outpero, paste its secret here." />
          {c.signSecretSet && <Switch label="Stop checking the signature" on={form.noSigning} onChange={(v) => set({ noSigning: v })} />}
        </Section>
      )}
    </>
  );
}

function Exotel({ item, form, set, opt, on }) {
  const c = item.config; const o = form.options;
  const add = (id) => id && opt({ backup: [...o.backup.filter((x) => x !== id), id].slice(0, 5) });
  return (
    <>
      <Section title="Your Exotel account" hint="In Exotel, open Settings, then API Settings. Your own staff phone numbers come from their CRM profiles.">
        <Field label="Account SID" value={form.sid} onChange={(e) => set({ sid: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="API key" secret saved={c.apiKeySet} value={form.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
          <Field label="API token" secret saved={c.apiTokenSet} value={form.apiToken} onChange={(e) => set({ apiToken: e.target.value })} />
          <Field label="Company number (ExoPhone)" inputMode="tel" value={form.number} onChange={(e) => set({ number: e.target.value })} hint="Clients see this number" />
          <label className="block text-sm font-medium text-slate-700">Account is in
            <select value={form.region} onChange={(e) => set({ region: e.target.value })} className={`mt-1 ${input}`}><option value="mumbai">Mumbai</option><option value="singapore">Singapore</option></select>
          </label>
        </div>
      </Section>
      <Section title="Recording">
        <Switch label="Record calls" hint="Admin hears every call, managers their own team, staff their own." on={o.record} onChange={(v) => opt({ record: v })} />
        <Switch label="Say “This call is being recorded” first" hint="Both sides hear it when the call connects" on={o.announce} onChange={(v) => opt({ announce: v })} />
        {o.record && !o.announce && <Tip>Without the message, clients do not know they are recorded. Ask your legal adviser before you turn it off.</Tip>}
      </Section>
      <Section title="When a client calls the company number" hint="It rings the staff member who last called that client. If there is nobody, it rings these people.">
        {o.backup.length > 0 && <ul className="flex flex-wrap gap-2">{o.backup.map((id) => <li key={id}><button type="button" onClick={() => opt({ backup: o.backup.filter((x) => x !== id) })} className={`${quiet} !rounded-full`} aria-label={`Remove ${c.staff.find((s) => s.id === id)?.name || 'former staff'}`}>{c.staff.find((s) => s.id === id)?.name || 'Former staff'} <span aria-hidden="true">×</span></button></li>)}</ul>}
        {o.backup.length < 5 && <select aria-label="Add a person" value="" onChange={(e) => add(e.target.value)} className={input}><option value="">Add a person</option>{c.staff.filter((s) => !o.backup.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      </Section>
      {on && (
        <Section title="Connect incoming calls" hint="Calling out works without this. Do it once in Exotel, under App Bazaar.">
          <CopyBox label="Link 1: who to ring" value={`${API}${c.path}`} />
          <CopyBox label="Link 2: how it ended" value={`${API}${c.endedPath}`} />
          <Steps list={['Make a new app (flow) in Exotel and add the Connect applet.', 'In Connect, choose to get the numbers from a URL, and paste link 1.', 'After Connect, add a Passthru applet, both for “conversation ends” and for “nobody answers”. Paste link 2 and choose async.', 'Save the flow, then assign it to your company number (ExoPhone).']} />
        </Section>
      )}
    </>
  );
}

const PART = { razorpay: Razorpay, ai: Ai, outpero: Outpero, exotel: Exotel };

export default function AppDialog({ item, token, onChange, onRefresh, onClose }) {
  const [form, setForm] = useState(() => startOf(item));
  const [sources, setSources] = useState([]);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const [asking, setAsking] = useState('');
  const on = item.status !== 'NOT_CONNECTED';
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(startOf(item)), [form, item]);
  const Part = PART[item.kind];

  useEffect(() => { if (item.kind === 'outpero') api.get('/integrations/catalogue', token).then((r) => setSources(r.data.sources), () => {}); }, [item.kind, token]);

  const send = async (what, path, body, keep) => {
    setBusy(what); setNote(null); setAsking('');
    try {
      const res = await api.post(`/integrations/${path}`, { provider: item.provider, ...body }, token);
      onChange(res.data);
      if (!keep) setForm(startOf(res.data));
      if (res.message) setNote({ bad: res.problem, text: res.message });
    } catch (e) { setNote({ bad: true, text: e.message }); }
    setBusy('');
  };
  const save = (e) => { e.preventDefault(); send('save', 'connect', item.kind === 'exotel' ? { ...form, apiBase: new URL(API, window.location.origin).href } : form); };
  const set = (change) => { setNote(null); setForm((f) => ({ ...f, ...change })); };
  const opt = (change) => { setNote(null); setForm((f) => ({ ...f, options: { ...f.options, ...change } })); };

  const footer = (
    <>
      <Note note={note} />
      {asking ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-700">{asking === 'off' ? `Disconnect ${item.title}? ${REMOVE[item.kind]}` : `Make a new ${item.kind === 'razorpay' ? 'webhook secret' : item.kind === 'exotel' ? 'pair of links' : 'results link'}? The old one stops working at once, so you must replace it in ${item.title}.`}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => (asking === 'off' ? send('off', 'disconnect') : send('link', 'connect', { newLink: true }, true))} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>{asking === 'off' ? 'Disconnect' : 'Make a new one'}</button>
            <button type="button" onClick={() => setAsking('')} className={quiet}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="submit" form="app-form" disabled={Boolean(busy) || (on && !dirty)} className={main}>{busy === 'save' && <Spin />}{busy === 'save' ? 'Checking…' : on ? 'Save changes' : 'Connect'}</button>
          {on && item.kind !== 'ai' && <button type="button" disabled={Boolean(busy)} onClick={() => send('toggle', 'toggle', { isActive: !item.isActive }, true)} className={quiet}>{item.isActive ? 'Turn off' : 'Turn on'}</button>}
          {on && item.config.path && <button type="button" disabled={Boolean(busy)} onClick={() => setAsking('link')} className={quiet}>{item.kind === 'razorpay' ? 'New webhook secret' : item.kind === 'exotel' ? 'New links' : 'New results link'}</button>}
          {on && <button type="button" disabled={Boolean(busy)} onClick={() => setAsking('off')} className={danger}>Disconnect</button>}
        </div>
      )}
    </>
  );

  return (
    <Dialog title={item.title} tile={<Tile item={item} />} badge={<Badge item={item} />} dirty={dirty} footer={footer} onClose={onClose}>
      {(item.keyUnreadable || item.lastError) && !note && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{detailOf(item)}</p>}
      <form id="app-form" onSubmit={save} noValidate className="space-y-5"><Part item={item} form={form} set={set} opt={opt} on={on} sources={sources} /></form>
      {on && item.kind === 'razorpay' && <RecentLog provider={item.provider} token={token} onRefresh={onRefresh} title="Recent payments" added="Added to order" />}
      {on && item.kind === 'outpero' && <><RecentLog sent provider={item.provider} token={token} title="Recent calls" /><RecentLog provider={item.provider} token={token} onRefresh={onRefresh} title="Recent results" added="Added to lead" /></>}
    </Dialog>
  );
}
