// The automatic WhatsApp messages: switch each one on or off, copy its text for Meta,
// send a test to one phone, and see what happened to the latest ones.
import { useCallback, useEffect, useState } from 'react';
import { Copy, Check, Send, RotateCw } from 'lucide-react';
import api from '../../services/api';

const CARD = 'rounded-3xl border border-white/80 bg-white/70 p-5 sm:p-6';
const btn = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const plain = `${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`;
const LANG = { en: 'English', en_US: 'English (US)', en_GB: 'English (UK)' };
const STATUS = {
  QUEUED: ['Waiting to go', 'bg-slate-100 text-slate-700'], PROCESSING: ['Sending', 'bg-slate-100 text-slate-700'],
  SENT: ['Sent', 'bg-emerald-50 text-emerald-800'], DELIVERED: ['Delivered', 'bg-emerald-50 text-emerald-800'], READ: ['Read', 'bg-emerald-50 text-emerald-800'],
  FAILED: ['Failed', 'bg-red-50 text-red-700'], DLQ: ['Failed', 'bg-red-50 text-red-700'],
  NOT_CONFIGURED: ['WhatsApp not connected', 'bg-amber-50 text-amber-800'], SKIPPED: ['Not sent, no permission', 'bg-amber-50 text-amber-800'],
};

function CopyButton({ text, label }) {
  const [state, setState] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('Copied'); } catch { setState('Could not copy'); }
    setTimeout(() => setState(''), 2000);
  };
  return <button type="button" onClick={copy} className={plain}>{state === 'Copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{state || label}</button>;
}

function MessageRow({ m, language, testTo, token, onChange }) {
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const run = async (what, fn) => {
    setBusy(what); setNote(null);
    try { setNote({ ok: true, text: (await fn()).message }); } catch (e) { setNote({ ok: false, text: e.message }); }
    setBusy('');
  };
  const toggle = () => run('toggle', async () => {
    const res = await api.patch(`/whatsapp/messages/${m.event}`, { enabled: !m.enabled }, token);
    onChange(m.event, !m.enabled);
    return res;
  });
  const test = () => run('test', () => api.post(`/whatsapp/messages/${m.event}/test`, { to: testTo }, token));

  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-900">{m.label} <span className="font-normal text-slate-600">to the {m.to.toLowerCase()}</span></h3>
          <p className="text-sm text-slate-600">{m.when}</p>
        </div>
        <button type="button" role="switch" aria-checked={m.enabled} aria-label={m.label} onClick={toggle} disabled={!!busy} className="flex h-11 shrink-0 items-center gap-2 text-sm font-semibold text-slate-700">
          <span className="w-6 text-right">{m.enabled ? 'On' : 'Off'}</span>
          <span className={`relative h-7 w-12 rounded-full transition-colors ${m.enabled ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${m.enabled ? 'left-[22px]' : 'left-0.5'}`} /></span>
        </button>
      </div>
      <details className="mt-2">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-[#3F45A8]">Text for Meta</summary>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div className="min-w-0"><dt className="text-slate-600">Name</dt><dd className="break-all font-medium text-slate-900">{m.templateName}</dd></div>
          <div><dt className="text-slate-600">Category</dt><dd className="font-medium text-slate-900">Utility</dd></div>
          <div><dt className="text-slate-600">Language</dt><dd className="font-medium text-slate-900">{LANG[language] || language}</dd></div>
        </dl>
        <p className="mt-3 whitespace-pre-line break-words rounded-xl bg-slate-50 p-3 text-sm text-slate-900 ring-1 ring-slate-200">{m.body}</p>
        <p className="mt-3 text-sm text-slate-600">Meta asks for an example of each variable. Use these:</p>
        <ol className="mt-1 space-y-0.5 text-sm text-slate-900">{m.examples.map((x, i) => <li key={i} className="break-all">{`{{${i + 1}}} ${x}`}</li>)}</ol>
        <div className="mt-3 flex flex-wrap gap-2"><CopyButton text={m.templateName} label="Copy name" /><CopyButton text={m.body} label="Copy text" /></div>
      </details>
      <button type="button" onClick={test} disabled={!!busy || testTo.replace(/\D/g, '').length < 10} className={`${plain} mt-2`}><Send className="h-4 w-4" aria-hidden="true" />{busy === 'test' ? 'Sending…' : 'Send test'}</button>
      {note && <p role={note.ok ? 'status' : 'alert'} className={`mt-2 rounded-xl px-3 py-2 text-sm ${note.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{note.text}</p>}
    </li>
  );
}

function Recent({ labels, token }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.get(`/whatsapp/logs?limit=10&page=${page}`, token).then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message)), [page, token]);
  useEffect(() => { load(); }, [load]);
  const retry = async (id) => { try { await api.post(`/whatsapp/logs/${id}/retry`, {}, token); setTimeout(load, 1500); } catch (e) { setError(e.message); } };

  return (
    <section className={CARD} aria-labelledby="wa-recent">
      <div className="flex items-center justify-between gap-3">
        <h2 id="wa-recent" className="font-bold text-slate-900">Latest messages</h2>
        <button type="button" onClick={load} className={plain}><RotateCw className="h-4 w-4" aria-hidden="true" />Refresh</button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {data && data.data.length === 0 && <p className="mt-3 text-sm text-slate-600">No messages yet. They show here as soon as the first one goes out.</p>}
      {data?.data.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-200">
          {data.data.map((x) => {
            const [text, tone] = STATUS[x.status] || [x.status, 'bg-slate-100 text-slate-700'];
            return (
              <li key={x.notificationId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-medium text-slate-900">{labels[x.eventName] || x.eventName}</p>
                  <p className="text-sm text-slate-600">{x.recipientPhone}, {new Date(x.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                  {x.errorMessage && x.status !== 'SKIPPED' && <p className="break-words text-sm text-red-700">{x.errorMessage}</p>}
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{text}</span>
                {['FAILED', 'DLQ', 'NOT_CONFIGURED'].includes(x.status) && <button type="button" onClick={() => retry(x.notificationId)} className={plain}>Send again</button>}
              </li>
            );
          })}
        </ul>
      )}
      {data?.pagination.pages > 1 && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <button type="button" className={plain} disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
          <p className="text-sm text-slate-600">Page {page} of {data.pagination.pages}</p>
          <button type="button" className={plain} disabled={page >= data.pagination.pages} onClick={() => setPage(page + 1)}>Older</button>
        </div>
      )}
    </section>
  );
}

export default function WhatsAppMessages({ token }) {
  const [list, setList] = useState(null);
  const [language, setLanguage] = useState('en_US');
  const [error, setError] = useState('');
  const [testTo, setTestTo] = useState('');
  useEffect(() => {
    api.get('/whatsapp/messages', token).then((r) => { setList(r.data); setLanguage(r.language); }).catch((e) => setError(e.message));
  }, [token]);
  const onChange = (event, enabled) => setList((l) => l.map((m) => (m.event === event ? { ...m, enabled } : m)));

  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!list) return null;
  return (
    <>
      <section className={CARD} aria-labelledby="wa-auto">
        <h2 id="wa-auto" className="font-bold text-slate-900">Automatic messages</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">Create each text in Meta first and wait for approval. Then send yourself a test and switch it on. Messages go only to clients and vendors who agreed to WhatsApp updates.</p>
        <label className="mb-5 mt-4 block max-w-xs">
          <span className="mb-1 block text-sm font-semibold text-slate-700">Your number for tests</span>
          <input type="tel" inputMode="tel" autoComplete="off" value={testTo} onChange={(e) => setTestTo(e.target.value)} maxLength={16} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 sm:text-sm" />
        </label>
        <ul className="divide-y divide-slate-200 border-t border-slate-200 pt-5">{list.map((m) => <MessageRow key={m.event} m={m} language={language} testTo={testTo} token={token} onChange={onChange} />)}</ul>
      </section>
      <Recent labels={Object.fromEntries(list.map((m) => [m.event, m.label]))} token={token} />
    </>
  );
}
