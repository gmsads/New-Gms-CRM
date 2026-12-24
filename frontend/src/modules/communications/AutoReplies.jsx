// Automatic replies to clients who write on WhatsApp: the button menu and AI answers.
import { useEffect, useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { inboxApi } from '../../services/api';

const CARD = 'rounded-3xl border border-white/80 bg-white/70 p-5 sm:p-6';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const plain = `${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`;
const solid = `${btn} bg-ink-700 text-white hover:bg-ink-800`;
const input = 'h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-sm';
const AI = { claude: { name: 'Claude', keys: 'https://platform.claude.com/settings/keys' }, openai: { name: 'ChatGPT', keys: 'https://platform.openai.com/api-keys' } };
const HOOK = `${(import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '')}/webhooks/whatsapp`;

function Switch({ label, hint, on, onChange, disabled }) {
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1"><h3 className="font-semibold text-slate-900">{label}</h3><p className="max-w-xl text-sm text-slate-600">{hint}</p></div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} disabled={disabled} className="flex h-11 shrink-0 items-center gap-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
        <span className="w-6 text-right">{on ? 'On' : 'Off'}</span>
        <span className={`relative h-7 w-12 rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} /></span>
      </button>
    </div>
  );
}

function Receiving({ r }) {
  const [copied, setCopied] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(HOOK); setCopied('Copied'); } catch { setCopied('Could not copy'); }
    setTimeout(() => setCopied(''), 2000);
  };
  const missing = [
    !r.secretSet && 'Add the App secret above. Without it, messages from clients are refused.',
    !r.verifySet && 'Set WEBHOOK_VERIFY_TOKEN in the server settings. Meta asks for the same word.',
  ].filter(Boolean);
  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-slate-900">Receive messages from clients</h3>
      <p className="max-w-2xl text-sm text-slate-600">In your Meta app, open WhatsApp, then Configuration. Paste this address as the callback URL and subscribe to "messages".</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 max-w-full break-all rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-900 ring-1 ring-slate-200">{HOOK}</code>
        <button type="button" onClick={copy} className={plain}>{copied === 'Copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copied || 'Copy'}</button>
      </div>
      {missing.map((m) => <p key={m} className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{m}</p>)}
    </div>
  );
}

function Try({ token, name }) {
  const [question, setQuestion] = useState('');
  const [state, setState] = useState({});
  const ask = async (e) => {
    e.preventDefault();
    setState({ busy: true });
    try { setState({ out: (await inboxApi.tryQuestion(question, token)).data }); } catch (err) { setState({ error: err.message }); }
  };
  return (
    <form onSubmit={ask} className="space-y-2">
      <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Try a question</span>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} placeholder="Do you print flex banners?" className={input} /></label>
      <button type="submit" disabled={state.busy || !question.trim()} className={plain}>{state.busy ? `Asking ${name}…` : `Ask ${name}`}</button>
      <p className="text-xs text-slate-600">Uses your saved settings. Nothing goes to WhatsApp.</p>
      {state.out && (
        <div role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-900 ring-1 ring-slate-200">
          {state.out.action === 'reply' ? <p className="whitespace-pre-line [overflow-wrap:anywhere]">{state.out.text}</p> : <p><b className="font-semibold">Passes to your team.</b> {state.out.why}.</p>}
        </div>
      )}
      {state.error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
    </form>
  );
}

const formOf = (d) => ({ provider: d.provider, claudeModel: d.claudeModel, openaiModel: d.openaiModel, facts: d.facts, perChatPerDay: String(d.perChatPerDay), aiPerDay: String(d.aiPerDay), claudeKey: '', openaiKey: '' });

export default function AutoReplies({ token }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  useEffect(() => { inboxApi.settings(token).then((r) => { setData(r.data); setForm(formOf(r.data)); }).catch((e) => setNote({ text: e.message })); }, [token]);

  const save = async (change, all) => {
    setBusy(true); setNote(null);
    try {
      const r = await inboxApi.saveSettings(change, token);
      setData(r.data);
      if (all) setForm(formOf(r.data)); // a switch must not wipe what is being typed below
      setNote({ ok: true, text: r.message });
    } catch (e) { setNote({ text: e.message }); }
    setBusy(false);
  };
  if (!data) return note ? <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{note.text}</p> : null;
  const { provider } = form;
  const ai = AI[provider];
  const model = data.models[provider].find((m) => m.id === form[`${provider}Model`]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = (e) => { e.preventDefault(); save({ ...form, perChatPerDay: Number(form.perChatPerDay), aiPerDay: Number(form.aiPerDay) }, true); };

  return (
    <section className={`${CARD} space-y-6`} aria-labelledby="wa-replies">
      <div><h2 id="wa-replies" className="font-bold text-slate-900">Replies to clients</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">When a client writes, these answer first. If they cannot help, the chat goes to your team in WhatsApp chats.</p></div>
      <Receiving r={data.receiving} />
      <Switch label="Button menu" hint="A greeting with three buttons: Track my order, Ask for a price, Talk to a person." on={data.menuOn} disabled={busy} onChange={(v) => save({ menuOn: v })} />
      <Switch label="AI replies" hint="Answers questions from the details you write below and the client's own order. Prices, payments and complaints always go to your team." on={data.aiOn} disabled={busy} onChange={(v) => save({ aiOn: v })} />
      {data.lastProblem && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800"><b className="font-semibold">Last AI problem:</b> {data.lastProblem.text} {new Date(data.lastProblem.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
      {note && <p role={note.ok ? 'status' : 'alert'} className={`rounded-xl px-3 py-2 text-sm ${note.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{note.text}</p>}

      <form onSubmit={submit} className="space-y-5 border-t border-slate-200 pt-5">
        <fieldset><legend className="mb-2 text-sm font-semibold text-slate-700">Which AI</legend>
          <div className="flex gap-2">
            {Object.entries(AI).map(([key, a]) => (
              <label key={key} className={`flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${provider === key ? 'border-ink-600 bg-ink-50 text-ink-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                <input type="radio" name="ai" checked={provider === key} onChange={() => setForm((f) => ({ ...f, provider: key }))} className="h-4 w-4 accent-ink-700" />{a.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0"><span className="mb-1 block text-sm font-semibold text-slate-700">Model</span>
            <select value={form[`${provider}Model`]} onChange={set(`${provider}Model`)} className={input}>
              {data.models[provider].map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <span className="mt-1 block text-xs text-slate-600">{model?.about}. Roughly ${model?.cost.toFixed(2)} for 100 replies, paid to {ai.name}. Meta charges for WhatsApp separately.</span></label>
          <label className="block min-w-0"><span className="mb-1 block text-sm font-semibold text-slate-700">{ai.name} key</span>
            <input type="password" autoComplete="new-password" value={form[`${provider}Key`]} onChange={set(`${provider}Key`)} disabled={!data.encryptionReady} placeholder={data[`${provider}KeySet`] ? '••••••••  saved' : ''} className={input} />
            <span className="mt-1 block text-xs text-slate-600">{data.encryptionReady ? <>{data[`${provider}KeySet`] ? 'Saved. Leave empty to keep it. ' : ''}<a href={ai.keys} target="_blank" rel="noreferrer" className="font-semibold text-ink-700 underline underline-offset-2">Get a key</a></> : 'Set INTEGRATION_ENCRYPTION_KEY on the server first, so the key can be stored safely.'}</span></label>
        </div>
        <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">What the AI may tell clients</span>
          <textarea rows={8} maxLength={12000} value={form.facts} onChange={set('facts')} className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm"
            placeholder={'Office hours: \nAddress: \nAreas we serve: \nWhat we do: \nUsual delivery time: \nHow to send a design file: '} />
          <span className="mt-1 block text-xs text-slate-600">Write only what any client may know. The AI already knows your product names.</span></label>
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Automatic replies per chat, each day</span><input type="number" inputMode="numeric" min={1} max={200} value={form.perChatPerDay} onChange={set('perChatPerDay')} className={input} /></label>
          <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">AI requests in total, each day</span><input type="number" inputMode="numeric" min={1} max={10000} value={form.aiPerDay} onChange={set('aiPerDay')} className={input} /></label>
        </div>
        <button type="submit" disabled={busy} className={solid}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
      {data[`${data.provider}KeySet`] && <Try token={token} name={AI[data.provider].name} />}
    </section>
  );
}
