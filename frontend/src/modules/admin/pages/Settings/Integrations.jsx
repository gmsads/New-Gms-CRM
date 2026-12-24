// Settings > Integrations: connect the places enquiries come from. Each enquiry becomes a lead
// in Lead Pool Master with its source name. Saved keys never come back to the browser.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, CheckCircle2, ChevronRight, Circle, Copy, Loader2, PauseCircle, RefreshCw, X } from 'lucide-react';
import api from '../../../../services/api';
import { useAuth } from '../../../../context/AuthContext';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

const STEPS = {
  INDIAMART_LEADS: {
    before: 'Create your private link, then add it in IndiaMART.',
    after: ['Sign in at seller.indiamart.com and open Lead Manager.', 'Tap the three dots, then Import/Export Leads, then Push API.', 'Choose "Other", type GMS CRM as the platform name, and paste this link.', 'Confirm with the OTP IndiaMART sends you.'],
  },
  JUSTDIAL: {
    before: 'Create your private link, then send it to your Justdial account manager.',
    after: ['Send this link to your Justdial account manager.', 'Ask them to "send my leads to this API link".', 'They switch it on from their side. You cannot do it yourself.'],
    note: 'Justdial does not publish its format. When the first enquiry arrives, open Recent enquiries here and check that the name and phone are right.',
  },
  SULEKHA: {
    before: 'Create your private link, then send it to your Sulekha account manager.',
    after: ['Email this link to your Sulekha account manager.', 'Ask them to "send my leads to this API link".'],
    note: 'Sulekha does not publish its format. When the first enquiry arrives, open Recent enquiries here and check that the name and phone are right.',
  },
  WEBSITE: {
    before: 'Create your private link, then add it to the contact form on your website.',
    after: ['Open the settings of your website form and find Webhook.', 'Paste this link, with method POST.', 'Name the form fields name, phone, email, city, service and message.'],
    note: 'Keep this link in the form settings, not in the page itself, or visitors could see it.',
  },
  GOOGLE_ADS: {
    before: 'Create your link and key, then add them to your lead form in Google Ads.',
    after: ['In Google Ads, open your lead form and go to Export leads.', 'Open Other data integration options.', 'Paste the link and the key, then press Send test data.', 'The test shows under Recent enquiries here. It is not added as a lead.'],
    note: 'Do this for each lead form. The same link and key work for Google and YouTube ads.',
  },
  FACEBOOK_LEAD_ADS: {
    before: 'Create your callback link first. Then add your Page details.',
    after: ['In your Meta app, open Webhooks and choose Page.', 'Paste the callback link and verify token, then subscribe to leadgen.', 'Fill in the Page details below and press Save.'],
    note: 'The token needs these permissions: leads_retrieval, pages_manage_metadata, pages_show_list, pages_read_engagement and ads_management. Use a system user token so it does not expire.',
  },
  TRADEINDIA: {
    before: '',
    after: ['Sign in to TradeIndia and open Inquiries & Contacts, then My Inquiry API.', 'Copy the user ID, profile ID and key from that page into the boxes below.'],
    note: 'TradeIndia does not publish its format. After connecting, open Recent enquiries here and check that the name and phone are right.',
  },
};

const FIELDS = {
  FACEBOOK_LEAD_ADS: [
    { name: 'pageId', label: 'Facebook Page ID', view: 'pageId' },
    { name: 'accessToken', label: 'Access token', secret: 'accessTokenSet' },
    { name: 'appSecret', label: 'App secret', secret: 'appSecretSet' },
  ],
  TRADEINDIA: [
    { name: 'userId', label: 'User ID', view: 'userId' },
    { name: 'profileId', label: 'Profile ID', view: 'profileId' },
    { name: 'apiKey', label: 'Key', secret: 'apiKeySet' },
    { name: 'apiLink', label: 'API link (optional)', hint: 'Only if TradeIndia shows a different link. You can paste the full link here.' },
  ],
};

const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function statusOf(item) {
  if (item.kind === 'elsewhere') {
    return item.status === 'CONNECTED' && item.isActive ? { label: 'Set up', tone: 'text-emerald-700 bg-emerald-50', Icon: CheckCircle2 } : { label: 'Not set up', tone: 'text-slate-600 bg-slate-100', Icon: Circle };
  }
  if (item.status === 'NOT_CONNECTED') return { label: 'Not connected', tone: 'text-slate-600 bg-slate-100', Icon: Circle };
  if (item.keyUnreadable || item.lastError) return { label: 'Needs attention', tone: 'text-red-700 bg-red-50', Icon: AlertTriangle };
  if (item.status !== 'CONNECTED') return { label: 'Finish setup', tone: 'text-amber-800 bg-amber-50', Icon: AlertTriangle };
  if (!item.isActive) return { label: 'Off', tone: 'text-slate-600 bg-slate-100', Icon: PauseCircle };
  if (item.lastLeadAt || item.kind === 'pull') return { label: 'Connected', tone: 'text-emerald-700 bg-emerald-50', Icon: CheckCircle2 };
  return { label: 'Waiting for first enquiry', tone: 'text-sky-800 bg-sky-50', Icon: Circle };
}

function detailOf(item) {
  if (item.keyUnreadable) return 'The saved key cannot be read. Disconnect and set it up again.';
  if (item.lastError) return item.lastError;
  if (item.lastLeadAt) return `Last enquiry ${when(item.lastLeadAt)}`;
  if (item.lastCheckAt) return `Last checked ${when(item.lastCheckAt)}`;
  return '';
}

function Badge({ item }) {
  const s = statusOf(item);
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.tone}`}><s.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{s.label}</span>;
}

const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const quiet = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const main = `${btn} bg-blue-600 text-white hover:bg-blue-700`;

function CopyBox({ label, value }) {
  const [done, setDone] = useState('');
  const input = useRef(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone('Copied'); }
    catch { input.current?.select(); setDone('Press Ctrl+C'); }
    setTimeout(() => setDone(''), 2000);
  };
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">{label}
        <input ref={input} readOnly value={value} onFocus={(e) => e.target.select()} className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono text-xs font-normal text-slate-700" />
      </label>
      <button type="button" onClick={copy} className={`${quiet} w-full sm:w-auto`} aria-label={`Copy ${label.toLowerCase()}`}>
        {done === 'Copied' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}<span aria-live="polite">{done || 'Copy'}</span>
      </button>
    </div>
  );
}

const LOG_STATUS = {
  added: ['Added to pool', 'text-emerald-700 bg-emerald-50'], repeat: ['Same person again', 'text-sky-800 bg-sky-50'], test: ['Test', 'text-slate-600 bg-slate-100'],
  check: ['Needs checking', 'text-red-700 bg-red-50'], paused: ['Not added', 'text-amber-800 bg-amber-50'], retry: ['Trying again', 'text-amber-800 bg-amber-50'], new: ['Just arrived', 'text-slate-600 bg-slate-100'],
};

function RecentLog({ provider, token, onRefresh }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try { setRows((await api.get(`/integrations/log/${provider}`, token)).data || []); setError(''); } catch (e) { setError(e.message); }
  }, [provider, token]);
  useEffect(() => { load(); }, [load]);
  const retry = async (id) => {
    setBusy(id);
    try { await api.post(`/integrations/log/${id}/retry`, {}, token); await load(); } catch (e) { setError(e.message); }
    setBusy('');
  };
  return (
    <section aria-labelledby="recent-title">
      <div className="flex items-center justify-between gap-2">
        <h3 id="recent-title" className="text-sm font-semibold text-slate-900">Recent enquiries</h3>
        <button type="button" onClick={() => { load(); onRefresh(); }} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium text-blue-700 hover:underline"><RefreshCw className="h-4 w-4" />Refresh</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!rows && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Nothing has arrived yet.</p>}
      {rows?.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((r) => (
            <li key={r.id} className="p-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 break-words text-sm font-medium text-slate-900">{r.name || 'No name'}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LOG_STATUS[r.status]?.[1]}`}>{LOG_STATUS[r.status]?.[0]}</span>
                <span className="text-xs text-slate-500">{when(r.at)}{r.leadNumber ? `, ${r.leadNumber}` : ''}</span>
              </div>
              {r.why && <p className="mt-1 break-words text-xs text-slate-600">{r.why}</p>}
              <div className="flex flex-wrap items-start gap-x-4">
                <details className="min-w-0 max-w-full text-xs">
                  <summary className="cursor-pointer py-2 font-medium text-blue-700">What was sent</summary>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-2 text-slate-700">{r.raw}</pre>
                </details>
                {['check', 'paused', 'retry'].includes(r.status) && (
                  <button type="button" disabled={Boolean(busy)} onClick={() => retry(r.id)} className="py-2 text-xs font-medium text-blue-700 hover:underline disabled:opacity-50">{busy === r.id ? 'Trying…' : 'Try again'}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SourceDialog({ item, token, onChange, onRefresh, onClose }) {
  const steps = STEPS[item.provider];
  const fields = FIELDS[item.provider] || [];
  const c = item.config;
  const [form, setForm] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.view ? c[f.view] : ''])));
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const [asking, setAsking] = useState('');
  const box = useRef(null);
  const link = c.path ? `${API}${c.path}` : '';
  const showSteps = Boolean(link) || item.kind === 'pull';
  const showFields = fields.length > 0 && showSteps;

  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; before?.focus?.(); };
  }, []);

  // On the whole page: a pressed button can disappear and take the focus with it.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const all = [...box.current.querySelectorAll('a[href],button:not(:disabled),input,summary')].filter((n) => n.offsetParent);
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge || document.activeElement === box.current || !box.current.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0])?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const send = async (what, path, body) => {
    setBusy(what); setNote(null); setAsking('');
    try {
      const res = await api.post(`/integrations/${path}`, { provider: item.provider, ...body }, token);
      onChange(res.data);
      setForm((f) => Object.fromEntries(fields.map((x) => [x.name, x.view ? f[x.name] : ''])));
      if (res.message) setNote({ bad: res.problem, text: res.message });
    } catch (e) { setNote({ bad: true, text: e.message }); }
    setBusy('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="source-title" tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl bg-white shadow-xl outline-none sm:rounded-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
          <div className="min-w-0">
            <h2 id="source-title" className="text-lg font-semibold text-slate-900">{item.title}</h2>
            <div className="mt-1"><Badge item={item} /></div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {(item.keyUnreadable || item.lastError) && !note && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{detailOf(item)}</p>}
          {!showSteps && <p className="text-sm text-slate-700">{steps.before}</p>}
          {showSteps && (
            <>
              {link && <CopyBox label={item.kind === 'meta' ? 'Callback link' : 'Your private link'} value={link} />}
              {c.key && <CopyBox label={item.kind === 'meta' ? 'Verify token' : 'Key'} value={c.key} />}
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">{steps.after.map((s) => <li key={s}>{s}</li>)}</ol>
              {steps.note && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{steps.note}</p>}
            </>
          )}
          {showFields && (
            <form id="source-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); send('save', 'connect', form); }}>
              {fields.map((f) => (
                <label key={f.name} className="block text-sm font-medium text-slate-700">{f.label}
                  <input type={f.secret ? 'password' : 'text'} name={`${item.provider}-${f.name}`} autoComplete={f.secret ? 'new-password' : 'off'} value={form[f.name]}
                    placeholder={f.secret && c[f.secret] ? 'Saved. Leave empty to keep it' : ''} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 sm:text-sm" />
                  {f.hint && <span className="mt-1 block text-xs font-normal text-slate-500">{f.hint}</span>}
                </label>
              ))}
              {c.pageName && <p className="text-sm text-slate-600">Page: {c.pageName}</p>}
            </form>
          )}
          {item.status !== 'NOT_CONNECTED' && <RecentLog key={note?.text || ''} provider={item.provider} token={token} onRefresh={onRefresh} />}
        </div>

        <footer className="space-y-3 border-t border-slate-200 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {note && <p role={note.bad ? 'alert' : 'status'} className={`rounded-xl p-3 text-sm ${note.bad ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{note.text}</p>}
          {asking ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-700">{asking === 'off'
                ? `Disconnect ${item.title}? New enquiries will not reach the CRM. Leads you already have stay.`
                : 'Make a new link? The old one stops working at once, so you must replace it wherever you used it.'}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => (asking === 'off' ? send('off', 'disconnect') : send('link', 'connect', { newLink: true }))} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>{asking === 'off' ? 'Disconnect' : 'Make a new link'}</button>
                <button type="button" onClick={() => setAsking('')} className={quiet}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {!showSteps && <button type="button" disabled={Boolean(busy)} onClick={() => send('save', 'connect', {})} className={`${main} w-full sm:w-auto`}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create my link</button>}
              {showFields && <button type="submit" form="source-form" disabled={Boolean(busy)} className={main}>{busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />}Save</button>}
              {item.status === 'CONNECTED' && item.kind === 'pull' && <button type="button" disabled={Boolean(busy)} onClick={() => send('check', 'check')} className={quiet}>{busy === 'check' && <Loader2 className="h-4 w-4 animate-spin" />}Check now</button>}
              {item.status === 'CONNECTED' && <button type="button" disabled={Boolean(busy)} onClick={() => send('toggle', 'toggle', { isActive: !item.isActive })} className={quiet}>{item.isActive ? 'Turn off' : 'Turn on'}</button>}
              {link && <button type="button" disabled={Boolean(busy)} onClick={() => setAsking('link')} className={quiet}>New link</button>}
              {item.status !== 'NOT_CONNECTED' && <button type="button" disabled={Boolean(busy)} onClick={() => setAsking('off')} className={`${btn} text-red-700 hover:bg-red-50`}>Disconnect</button>}
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

const card = 'flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm';

export default function Integrations() {
  const { user } = useAuth();
  const token = user?.token;
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setItems((await api.get('/integrations', token)).data); } catch (e) { setError(e.message || 'Could not load.'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const group = (g) => (items || []).filter((i) => i.group === g);
  const current = items?.find((i) => i.provider === open);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Integrations</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">Connect the places your enquiries come from. Each one becomes a lead in <Link to="/telecrm/pool" className="font-medium text-blue-700 underline">Lead Pool Master</Link> with its source name.</p>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-700">
          <span className="min-w-0 flex-1">{error}</span><button type="button" onClick={load} className={quiet}>Try again</button>
        </div>
      )}
      {!items && !error && <div role="status" className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>}

      {items && (
        <>
          <section aria-labelledby="g-leads">
            <h2 id="g-leads" className="mb-3 text-base font-semibold text-slate-900">Lead sources</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group('leads').map((i) => (
                <button key={i.provider} type="button" onClick={() => setOpen(i.provider)} className={`${card} transition-colors hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}>
                  <span className="flex w-full items-center justify-between gap-2"><span className="font-semibold text-slate-900">{i.title}</span><ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" /></span>
                  <span className="mb-3 mt-1 text-sm text-slate-600">{i.desc}</span>
                  <span className="mt-auto"><Badge item={i} /></span>
                  {i.status !== 'NOT_CONNECTED' && detailOf(i) && <span className={`mt-2 line-clamp-2 break-words text-xs ${i.lastError || i.keyUnreadable ? 'text-red-700' : 'text-slate-500'}`}>{detailOf(i)}</span>}
                </button>
              ))}
            </div>
          </section>

          <section aria-labelledby="g-messages">
            <h2 id="g-messages" className="mb-3 text-base font-semibold text-slate-900">Messages</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group('messages').map((i) => (
                <div key={i.provider} className={card}>
                  <span className="font-semibold text-slate-900">{i.title}</span>
                  <span className="mb-3 mt-1 text-sm text-slate-600">{i.desc}</span>
                  <span className="mt-auto flex flex-wrap items-center justify-between gap-2"><Badge item={i} /><Link to="/communications/whatsapp" className="inline-flex min-h-11 items-center text-sm font-medium text-blue-700 hover:underline">Open WhatsApp settings</Link></span>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="g-later">
            <h2 id="g-later" className="mb-3 text-base font-semibold text-slate-900">Not available yet</h2>
            <ul className="grid gap-x-6 gap-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
              {group('later').map((i) => <li key={i.provider}><span className="font-medium text-slate-800">{i.title}</span><span className="block text-slate-600">{i.desc}</span></li>)}
            </ul>
          </section>
        </>
      )}

      {current && <SourceDialog key={current.provider} item={current} token={token} onRefresh={load} onClose={() => { setOpen(''); load(); }}
        onChange={(d) => setItems((all) => all.map((i) => (i.provider === d.provider ? d : i)))} />}
    </div>
  );
}
