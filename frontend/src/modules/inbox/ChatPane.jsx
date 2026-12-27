import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dial } from '../../modules/calls/openCall';
import { ArrowLeft, Check, CheckCheck, Clock3, CircleAlert, FileText, Phone, Send } from 'lucide-react';
import { inboxApi } from '../../services/api';
import { primary, quiet } from '../vendors/bits';
import useLive from './useLive';

const IST = { timeZone: 'Asia/Kolkata' };
const time = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', ...IST });
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', ...IST });
const FROM = { ai: 'AI reply', menu: 'Automatic reply', auto: 'Automatic message' };
const KIND = { image: 'Photo', video: 'Video', audio: 'Voice message', document: 'File', sticker: 'Sticker' };
const TICK = { sending: [Clock3, 'Sending'], sent: [Check, 'Sent'], delivered: [CheckCheck, 'Delivered'], read: [CheckCheck, 'Read'], failed: [CircleAlert, 'Not sent'] };

function Attachment({ m, token }) {
  const [state, setState] = useState({});
  const url = useRef('');
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; if (url.current) URL.revokeObjectURL(url.current); }; }, []);
  const open = async () => {
    setState({ busy: true });
    try {
      const blob = await inboxApi.file(m._id, token);
      if (gone.current) return;
      url.current = URL.createObjectURL(blob);
      setState({ url: url.current, type: blob.type });
    } catch (e) { if (!gone.current) setState({ error: e.message }); }
  };
  const name = m.file.name || KIND[m.type] || 'File';
  if (state.url) {
    const save = <a href={state.url} download={m.file.name || `whatsapp-${m._id}`} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink-700 underline underline-offset-2">Save {name}</a>;
    if (/^image\/(jpeg|png|webp)$/.test(state.type)) return <><img src={state.url} alt={m.text || 'Photo from the client'} className="max-h-80 max-w-full rounded-lg" />{save}</>;
    if (state.type.startsWith('audio/')) return <><audio controls src={state.url} className="w-64 max-w-full" />{save}</>;
    if (state.type.startsWith('video/')) return <><video controls src={state.url} className="max-h-80 max-w-full rounded-lg" />{save}</>;
    return save;
  }
  return (
    <>
      <button type="button" onClick={open} disabled={state.busy} className={`${quiet} max-w-full`}><FileText className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{state.busy ? 'Opening…' : `Open ${name}`}</span></button>
      {state.error && <p role="alert" className="text-sm text-stop-700">{state.error}</p>}
    </>
  );
}

function Bubble({ m, token }) {
  const theirs = m.by === 'client';
  const [Icon, label] = TICK[m.status] || [];
  const text = m.text || (m.file ? '' : theirs ? 'This kind of message can only be seen on the phone.' : m.label);
  return (
    <li className={`flex ${theirs ? 'justify-start' : 'justify-end'}`}>
      <div className={`min-w-0 max-w-[85%] space-y-1.5 rounded-2xl px-3.5 py-2.5 sm:max-w-[70%] ${theirs ? 'bg-paper-100' : 'bg-ink-50'}`}>
        {!theirs && <p className="text-xs font-semibold text-ink-700">{m.by === 'staff' ? m.user || 'Team' : m.label || FROM[m.by]}</p>}
        {m.file && <Attachment m={m} token={token} />}
        {text && <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-950 [overflow-wrap:anywhere]">{text}</p>}
        {m.buttons?.length > 0 && <p className="text-xs text-paper-600">Buttons: {m.buttons.join(', ')}</p>}
        <p className="flex items-center justify-end gap-1 text-xs text-paper-600">
          {time(m.at)}
          {!theirs && Icon && <span className={`inline-flex items-center gap-1 ${m.status === 'failed' ? 'font-semibold text-stop-700' : m.status === 'read' ? 'text-ink-600' : ''}`}><Icon className="h-3.5 w-3.5" aria-hidden="true" /><span className={m.status === 'failed' ? '' : 'sr-only'}>{label}</span></span>}
        </p>
        {m.status === 'failed' && m.error && <p className="text-xs text-stop-700 [overflow-wrap:anywhere]">{m.error}</p>}
      </div>
    </li>
  );
}

function Assign({ chat, token, onDone }) {
  const [people, setPeople] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { inboxApi.people(token).then((r) => setPeople(r.data)).catch((e) => setError(e.message)); }, [token]);
  const now = chat.assignedTo;
  const give = async (e) => {
    try { await inboxApi.assign(chat._id, e.target.value, token); setError(''); onDone(); } catch (err) { setError(err.message); }
  };
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm text-paper-600">
      <span className="shrink-0">Looked after by</span>
      <select value={now?._id || ''} onChange={give} className="h-11 min-w-0 max-w-[200px] rounded-xl border border-paper-200 bg-white px-2 text-base font-medium text-ink-950 sm:h-9 sm:text-sm">
        {!now && <option value="" disabled>Nobody yet</option>}
        {now && !people.some((p) => p._id === now._id) && <option value={now._id}>{now.name}</option>}
        {people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
      </select>
      {error && <span role="alert" className="text-stop-700">{error}</span>}
    </label>
  );
}

function Header({ chat, orders, token, onBack, act, busy, reload }) {
  return (
    <header className="space-y-2 border-b border-paper-200 p-3 sm:px-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label="Back to chats" className="-ml-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-800 hover:bg-paper-100 lg:hidden"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></button>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 break-words font-semibold leading-snug text-ink-950 sm:line-clamp-1">{chat.name || `+${chat.phone}`}</h2>
          <p className="break-words text-sm text-paper-600">{chat.name ? `+${chat.phone}` : 'Not in the CRM yet'}{orders.length > 0 && `, ${orders.map((o) => o.orderNumber).slice(0, 2).join(', ')}`}</p>
        </div>
        <a href={`tel:+${chat.phone}`} onClick={dial} aria-label={`Call ${chat.name || chat.phone}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink-800 hover:bg-paper-100"><Phone className="h-5 w-5" aria-hidden="true" /></a>
        {chat.mode === 'person'
          ? <button type="button" onClick={() => act('done')} disabled={busy} className={`${quiet} shrink-0 px-3`}>Mark as done</button>
          : <button type="button" onClick={() => act('take')} disabled={busy} className={`${quiet} shrink-0 px-3`}>Take over</button>}
      </div>
      {chat.canAssign && chat.kind !== 'vendor' && <Assign chat={chat} token={token} onDone={reload} />}
      {chat.needsReply && <p className="rounded-xl bg-gold-50 px-3 py-2 text-sm text-gold-800"><b className="font-semibold">Needs your reply.</b> {chat.why}.</p>}
    </header>
  );
}

const left = (end) => {
  const min = Math.max(1, Math.round((new Date(end) - Date.now()) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} hours` : `${min} minutes`;
};

export default function ChatPane({ id, token, onBack, onChanged }) {
  const [data, setData] = useState(null);
  const [older, setOlder] = useState([]);
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null);
  const atEnd = useRef(true);
  const asked = useRef(0);
  const newest = data?.messages[data.messages.length - 1]?._id;

  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const r = await inboxApi.thread(id, '', token);
      if (mine !== asked.current) return;
      setData(r.data);
      setOlder((o) => { if (!o.length) setMore(r.data.more); return o; });
    } catch (e) { if (mine === asked.current) setError(e.message || 'Could not load this chat.'); }
  }, [id, token]);
  useLive(load, 5000);

  // Follow new messages only when the reader is already at the end.
  useLayoutEffect(() => { if (atEnd.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [newest]);

  const seen = new Set();
  const messages = [...older, ...(data?.messages || [])].filter((m) => !seen.has(m._id) && seen.add(m._id));
  const loadOlder = async () => {
    const el = box.current;
    const fromEnd = el.scrollHeight - el.scrollTop;
    try {
      const r = await inboxApi.thread(id, messages[0].at, token);
      setOlder((o) => [...r.data.messages, ...o]); setMore(r.data.more);
      requestAnimationFrame(() => { el.scrollTop = el.scrollHeight - fromEnd; });
    } catch (e) { setError(e.message); }
  };

  const act = async (what) => {
    setBusy(true); setError('');
    try { await inboxApi[what](id, token); await load(); onChanged(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const send = async (e) => {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError('');
    atEnd.current = true;
    try { await inboxApi.reply(id, text.trim(), token); setText(''); } catch (err) { setError(err.message); }
    await load(); onChanged();
    setBusy(false);
  };
  // Enter sends on a computer. On a phone Enter is the only way to start a new line.
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
  };

  if (!data) return <div className="m-auto space-y-3 p-6 text-center text-sm text-paper-600"><p role={error ? 'alert' : undefined}>{error || 'Loading…'}</p>{error && <button type="button" onClick={onBack} className={quiet}>Back to chats</button>}</div>;
  const { chat, orders } = data;
  return (
    <>
      <Header chat={chat} orders={orders} token={token} onBack={onBack} act={act} busy={busy} reload={() => { load(); onChanged(); }} />
      <div ref={box} tabIndex={0} aria-label="Messages" onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }} className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        {more && <div className="mb-3 text-center"><button type="button" onClick={loadOlder} className={quiet}>Show older messages</button></div>}
        <ol className="space-y-2">
          {messages.map((m, i) => (
            <Fragment key={m._id}>
              {(i === 0 || day(messages[i - 1].at) !== day(m.at)) && <li className="py-2 text-center text-xs font-medium text-paper-600">{day(m.at)}</li>}
              <Bubble m={m} token={token} />
            </Fragment>
          ))}
        </ol>
      </div>
      <footer className="border-t border-paper-200 p-3 sm:px-4">
        {error && <p role="alert" className="mb-2 rounded-xl bg-stop-50 px-3 py-2 text-sm text-stop-700">{error}</p>}
        {chat.windowOpen ? (
          <form onSubmit={send} className="space-y-1.5">
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Your reply</span>
                <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} maxLength={4000} placeholder="Write a reply"
                  className="block w-full resize-none rounded-xl border border-paper-200 px-3 py-2 text-base text-ink-950 placeholder:text-paper-600 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink-100 sm:text-sm" />
              </label>
              <button type="submit" disabled={busy || !text.trim()} className={`${primary} shrink-0`}><Send className="h-4 w-4" aria-hidden="true" />{busy ? 'Sending…' : 'Send'}</button>
            </div>
            <p className="text-xs text-paper-600">{chat.mode === 'auto' ? 'Sending a reply stops automatic replies in this chat. ' : ''}You can reply for {left(chat.windowEnds)} more.</p>
          </form>
        ) : <p className="text-sm text-paper-600">WhatsApp allows replies only within 24 hours of the client's last message. Call them, or wait until they write again.</p>}
      </footer>
    </>
  );
}
