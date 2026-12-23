// Communication Center: set up WhatsApp, Email (SMTP) and SMS, then send a test.
// Secrets are stored encrypted on the server and never come back to the browser:
// a saved secret shows as "Saved", and leaving its box empty keeps it.
import { useEffect, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { MessageCircle, Mail, MessageSquareText, CheckCircle2, AlertTriangle, Circle, Send, PlugZap, Trash2, Loader2, ExternalLink } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import AutoReplies from './AutoReplies';
import WhatsAppMessages from './WhatsAppMessages';

const GLASS = 'rounded-3xl border border-white/80 bg-white/60 backdrop-blur-xl shadow-[0_10px_40px_-16px_rgba(49,46,129,0.28)]';

const META = {
  whatsapp: {
    title: 'WhatsApp',
    icon: MessageCircle,
    tint: 'text-[#16A34A] bg-[#16A34A]/10',
    blurb: 'Official Meta WhatsApp Cloud API. Messages go out from your business number using approved templates.',
  },
  email: {
    title: 'Email',
    icon: Mail,
    tint: 'text-[#0891B2] bg-[#0891B2]/10',
    blurb: 'Send quotations, invoices and updates from your own mailbox through its SMTP server.',
  },
  sms: {
    title: 'SMS',
    icon: MessageSquareText,
    tint: 'text-[#7C6CF0] bg-[#7C6CF0]/10',
    blurb: 'Text messages through your SMS gateway. Indian numbers need a DLT-approved sender ID and template.',
  },
};

// Common mail providers: picking one fills host, port and security.
const MAIL_PRESETS = [
  { name: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: '587', security: 'starttls', note: 'Turn on 2-step verification, then create an App Password at myaccount.google.com/apppasswords and use it as the password.' },
  { name: 'Microsoft 365 / Outlook', host: 'smtp.office365.com', port: '587', security: 'starttls', note: 'Your admin may need to allow "Authenticated SMTP" for this mailbox.' },
  { name: 'Zoho Mail', host: 'smtp.zoho.in', port: '465', security: 'ssl', note: 'Use smtp.zoho.com if your Zoho account is outside India.' },
  { name: 'Hostinger', host: 'smtp.hostinger.com', port: '465', security: 'ssl', note: 'Use the full email address and its mailbox password.' },
  { name: 'GoDaddy', host: 'smtpout.secureserver.net', port: '465', security: 'ssl', note: '' },
];

const GATEWAYS = {
  MSG91: { label: 'MSG91', key: 'Auth key', sender: 'Sender ID (6 letters)', help: 'MSG91 dashboard > API > Auth key. Sender ID and template must be approved on DLT.' },
  FAST2SMS: { label: 'Fast2SMS', key: 'API key', sender: 'Sender ID (6 letters)', help: 'Fast2SMS > Dev API > API key. Add your DLT sender, entity and template IDs.' },
  TWILIO: { label: 'Twilio', key: 'Auth token', sender: 'Twilio phone number (e.g. +14155550100)', help: 'Twilio Console > Account info: Account SID and Auth token.' },
};

const EMPTY = {
  whatsapp: { phoneNumberId: '', wabaId: '', accessToken: '', appSecret: '', quotationTemplate: '', invoiceTemplate: '', templateLanguage: 'en' },
  email: { host: '', port: '587', security: 'starttls', username: '', password: '', fromName: '', fromEmail: '', replyTo: '' },
  sms: { gateway: 'MSG91', apiKey: '', accountSid: '', senderId: '', dltEntityId: '', dltTemplateId: '', quotationTemplateId: '', invoiceTemplateId: '' },
};

/** The form starts from what is saved; secrets and masked ids start empty ("leave blank to keep"). */
const formFrom = (channel, view) => {
  const base = { ...EMPTY[channel] };
  const c = view?.config || {};
  for (const k of Object.keys(base)) {
    if (k in c && !['phoneNumberId', 'wabaId', 'accountSid'].includes(k) && c[k] !== '') base[k] = String(c[k]);
  }
  return base;
};

const statusOf = (view) => {
  if (!view || view.status === 'NOT_CONNECTED') return { label: 'Not set up', tone: 'text-slate-500 bg-slate-100', Icon: Circle };
  if (view.status === 'NEEDS_CONFIGURATION') return { label: 'Needs details', tone: 'text-amber-700 bg-amber-50', Icon: AlertTriangle };
  if (!view.isActive) return { label: 'Paused', tone: 'text-slate-600 bg-slate-100', Icon: Circle };
  return { label: 'Ready', tone: 'text-emerald-700 bg-emerald-50', Icon: CheckCircle2 };
};

const inputCls = 'w-full h-11 px-3 rounded-xl border border-slate-200 bg-white/80 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#7C6CF0]/40 focus:border-[#7C6CF0]';

function Field({ label, hint, children, id }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-slate-700 mb-1.5">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Notice({ msg }) {
  if (!msg) return null;
  const ok = msg.type === 'success';
  return (
    <div role={ok ? 'status' : 'alert'} className={`flex gap-2 items-start rounded-xl border px-3 py-2.5 text-sm ${ok ? 'bg-emerald-50 border-emerald-100 text-emerald-800' : 'bg-red-50 border-red-100 text-red-700'}`}>
      {ok ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}
      <span>{msg.text}</span>
    </div>
  );
}

export default function CommunicationChannel({ channel }) {
  const { user } = useAuth();
  const token = user?.token;
  const meta = META[channel];
  const [views, setViews] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [encryptionReady, setEncryptionReady] = useState(true);
  const [edits, setEdits] = useState({}); // per channel: form values the admin has typed
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [testMsg, setTestMsg] = useState(null);
  const [testTo, setTestTo] = useState('');
  const [testText, setTestText] = useState('');
  const [template, setTemplate] = useState('hello_world');

  const view = views[channel];
  const form = useMemo(() => edits[channel] || formFrom(channel, view), [edits, channel, view]);
  const setForm = (patch) => setEdits((e) => ({ ...e, [channel]: { ...form, ...patch } }));
  const status = statusOf(view);

  useEffect(() => {
    let live = true;
    api.get('/communications/channels', token)
      .then((res) => {
        if (!live) return;
        setViews(Object.fromEntries((res.data || []).map((v) => [v.channel, v])));
        setEncryptionReady(res.encryptionReady !== false);
      })
      .catch((err) => live && setLoadError(err.message || 'Could not load the settings.'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [token]);

  // Leaving one channel for another clears that page's messages.
  const [shown, setShown] = useState(channel);
  if (shown !== channel) {
    setShown(channel);
    setMsg(null);
    setTestMsg(null);
    setTestTo('');
  }

  const apply = (data) => {
    if (data?.channel) setViews((v) => ({ ...v, [data.channel]: data }));
  };

  const run = async (what, fn) => {
    setBusy(what);
    try {
      await fn();
    } finally {
      setBusy('');
    }
  };

  const save = (e) => {
    e.preventDefault();
    setMsg(null);
    run('save', async () => {
      try {
        const res = await api.post(`/communications/${channel}/save`, form, token);
        apply(res.data);
        setEdits((x) => ({ ...x, [channel]: undefined }));
        setMsg({ type: res.data?.status === 'CONNECTED' ? 'success' : 'error', text: res.message });
      } catch (err) {
        setMsg({ type: 'error', text: err.message });
      }
    });
  };

  const sendTest = (e) => {
    e.preventDefault();
    setTestMsg(null);
    run('test', async () => {
      const body = { to: testTo, message: testText || defaultSms(user), templateName: template };
      try {
        const res = await api.post(`/communications/${channel}/test`, body, token);
        apply(res.data);
        setTestMsg({ type: 'success', text: res.message });
      } catch (err) {
        apply(err.data?.data);
        setTestMsg({ type: 'error', text: err.message });
      }
    });
  };

  const check = () => {
    setTestMsg(null);
    run('check', async () => {
      try {
        const res = await api.post(`/communications/${channel}/check`, {}, token);
        apply(res.data);
        setTestMsg({ type: 'success', text: res.message });
      } catch (err) {
        apply(err.data?.data);
        setTestMsg({ type: 'error', text: err.message });
      }
    });
  };

  const toggle = () => run('toggle', async () => {
    try {
      const res = await api.post(`/communications/${channel}/active`, { isActive: !view.isActive }, token);
      apply(res.data);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  });

  const disconnect = () => {
    if (!window.confirm(`Remove the ${meta.title} settings? Nothing will be sent on ${meta.title} until it is set up again.`)) return;
    run('remove', async () => {
      try {
        const res = await api.post(`/communications/${channel}/disconnect`, {}, token);
        apply(res.data);
        setEdits((x) => ({ ...x, [channel]: undefined }));
        setMsg({ type: 'success', text: res.message });
        setTestMsg(null);
      } catch (err) {
        setMsg({ type: 'error', text: err.message });
      }
    });
  };

  const Icon = meta.icon;
  const ready = view?.status === 'CONNECTED';

  return (
    <div className="relative min-h-full rounded-[28px] border border-white/70 bg-[#F4F5FB] p-3 sm:p-6 overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-[#7C6CF0]/15 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-[#0891B2]/10 blur-3xl" />

      <div className="relative space-y-5">
        {/* Channel switcher */}
        <nav aria-label="Channels" className="flex gap-2 overflow-x-auto pb-1">
          {Object.entries(META).map(([key, m]) => {
            const s = statusOf(views[key]);
            return (
              <NavLink key={key} to={`/communications/${key}`}
                className={({ isActive }) => `flex items-center gap-2 h-10 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${isActive ? 'bg-slate-900 text-white' : 'bg-white/70 text-slate-700 hover:bg-white border border-white'}`}>
                <m.icon className="h-4 w-4" />
                {m.title}
                <span className={`h-2 w-2 rounded-full ${s.label === 'Ready' ? 'bg-emerald-500' : s.label === 'Needs details' ? 'bg-amber-500' : 'bg-slate-300'}`} aria-label={s.label} />
              </NavLink>
            );
          })}
        </nav>

        {/* Header */}
        <header className={`${GLASS} p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4`}>
          <div className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 ${meta.tint}`}>
            <Icon className="h-6 w-6" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{meta.title} setup</h1>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${status.tone}`}>
                <status.Icon className="h-3.5 w-3.5" /> {status.label}
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">{meta.blurb}</p>
          </div>
          {ready && (
            <label className="flex items-center gap-3 text-sm font-semibold text-slate-700 cursor-pointer select-none">
              {view.isActive ? 'Sending on' : 'Sending paused'}
              <button type="button" role="switch" aria-checked={view.isActive} aria-label={`${meta.title} sending`} onClick={toggle} disabled={busy === 'toggle'}
                className={`relative h-6 w-11 rounded-full transition-colors ${view.isActive ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${view.isActive ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </label>
          )}
        </header>

        {loading ? (
          <div className={`${GLASS} p-10 text-center text-slate-500`}><Loader2 className="h-5 w-5 animate-spin inline mr-2" />Loading settings…</div>
        ) : loadError ? (
          <div className={`${GLASS} p-6`}><Notice msg={{ type: 'error', text: loadError }} /></div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr] items-start">
            {/* Settings */}
            <form onSubmit={save} className={`${GLASS} p-5 sm:p-6 space-y-5`} autoComplete="off">
              <h2 className="text-base font-bold text-slate-900">Connection details</h2>
              {!encryptionReady && (
                <Notice msg={{ type: 'error', text: 'The server has no INTEGRATION_ENCRYPTION_KEY, so passwords and keys cannot be saved. Add it to the backend .env and restart the backend.' }} />
              )}
              {channel === 'whatsapp' && <WhatsAppFields form={form} setForm={setForm} saved={view?.config || {}} />}
              {channel === 'email' && <EmailFields form={form} setForm={setForm} saved={view?.config || {}} />}
              {channel === 'sms' && <SmsFields form={form} setForm={setForm} saved={view?.config || {}} />}
              <Notice msg={msg} />
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button type="submit" disabled={!!busy}
                  className="h-11 px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2">
                  {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" />} Save settings
                </button>
                {view && view.status !== 'NOT_CONNECTED' && (
                  <button type="button" onClick={disconnect} disabled={!!busy}
                    className="h-11 px-4 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-2 ml-auto">
                    <Trash2 className="h-4 w-4" /> Remove setup
                  </button>
                )}
              </div>
            </form>

            {/* Test */}
            <section className={`${GLASS} p-5 sm:p-6 space-y-4`} aria-labelledby="test-head">
              <h2 id="test-head" className="text-base font-bold text-slate-900">Send a test</h2>
              {!ready ? (
                <p className="text-sm text-slate-600">Save the connection details first. Then send yourself a test to make sure messages really go out.</p>
              ) : (
                <form onSubmit={sendTest} className="space-y-4">
                  {channel === 'email' && (
                    <Field id="test-to" label="Send a test email to">
                      <input id="test-to" type="email" required value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@yourcompany.com" className={inputCls} />
                    </Field>
                  )}
                  {channel === 'whatsapp' && (
                    <>
                      <Field id="test-to" label="WhatsApp number" hint="10-digit Indian numbers get +91 added.">
                        <input id="test-to" type="tel" required value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="98765 43210" className={inputCls} />
                      </Field>
                      <Field id="test-tpl" label="Approved template name" hint="hello_world is ready in every new Meta account.">
                        <input id="test-tpl" value={template} onChange={(e) => setTemplate(e.target.value)} className={inputCls} />
                      </Field>
                    </>
                  )}
                  {channel === 'sms' && (
                    <>
                      <Field id="test-to" label="Mobile number" hint="10-digit Indian numbers get +91 added.">
                        <input id="test-to" type="tel" required value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="98765 43210" className={inputCls} />
                      </Field>
                      <Field id="test-text" label="Message" hint="On Indian DLT routes the text must match your approved template exactly, or it will not be delivered.">
                        <textarea id="test-text" rows={3} value={testText || defaultSms(user)} onChange={(e) => setTestText(e.target.value)} className={`${inputCls} h-auto py-2.5`} />
                      </Field>
                    </>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <button type="submit" disabled={!!busy}
                      className="h-11 px-5 rounded-xl bg-[#7C6CF0] text-white text-sm font-semibold hover:bg-[#6b5be0] disabled:opacity-50 inline-flex items-center gap-2">
                      {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send test
                    </button>
                    {channel !== 'sms' && (
                      <button type="button" onClick={check} disabled={!!busy}
                        className="h-11 px-4 rounded-xl border border-slate-200 bg-white/80 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50 inline-flex items-center gap-2">
                        {busy === 'check' ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />} Check login only
                      </button>
                    )}
                  </div>
                </form>
              )}
              <Notice msg={testMsg} />
              {view?.lastTest && !testMsg && (
                <p className="text-xs text-slate-500">
                  Last check {new Date(view.lastTest.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}:{' '}
                  <span className={view.lastTest.ok ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>{view.lastTest.ok ? 'worked' : 'failed'}</span>
                  {' '}— {view.lastTest.message}
                </p>
              )}
              <HelpBox channel={channel} gateway={form.gateway} />
            </section>
          </div>
        )}
        {channel === 'whatsapp' && !loading && <AutoReplies key={`r${view?.updatedAt || ''}`} token={token} />}
        {channel === 'whatsapp' && !loading && <WhatsAppMessages key={view?.updatedAt || ''} token={token} />}
      </div>
    </div>
  );
}

const defaultSms = (user) => `Test SMS from ${user?.companyName || 'our CRM'}. SMS sending works.`;

const keepHint = (isSet) => (isSet ? 'Saved. Leave empty to keep it.' : '');

function WhatsAppFields({ form, setForm, saved }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="wa-phone" label="Phone Number ID" hint={saved.phoneNumberId ? `Saved: ${saved.phoneNumberId}. Leave empty to keep it.` : 'WhatsApp > API Setup in your Meta app.'}>
        <input id="wa-phone" inputMode="numeric" value={form.phoneNumberId} onChange={(e) => setForm({ phoneNumberId: e.target.value })} placeholder="123456789012345" className={inputCls} />
      </Field>
      <Field id="wa-waba" label="Business Account ID (optional)" hint={saved.wabaId ? `Saved: ${saved.wabaId}. Leave empty to keep it.` : 'Needed later to list your templates.'}>
        <input id="wa-waba" inputMode="numeric" value={form.wabaId} onChange={(e) => setForm({ wabaId: e.target.value })} placeholder="102345678901234" className={inputCls} />
      </Field>
      <Field id="wa-token" label="Permanent access token" hint={keepHint(saved.accessTokenSet) || 'From a System User in Meta Business Settings, set to never expire.'}>
        <input id="wa-token" type="password" autoComplete="new-password" value={form.accessToken} onChange={(e) => setForm({ accessToken: e.target.value })} placeholder={saved.accessTokenSet ? '••••••••  saved' : 'EAAG…'} className={inputCls} />
      </Field>
      <Field id="wa-secret" label="App secret" hint={keepHint(saved.appSecretSet) || 'App settings > Basic. Used to trust delivery updates from Meta.'}>
        <input id="wa-secret" type="password" autoComplete="new-password" value={form.appSecret} onChange={(e) => setForm({ appSecret: e.target.value })} placeholder={saved.appSecretSet ? '••••••••  saved' : ''} className={inputCls} />
      </Field>
      <div className="sm:col-span-2 border-t border-slate-200/70 pt-4">
        <p className="text-[13px] font-semibold text-slate-700">Templates for quotations and invoices</p>
        <p className="text-xs text-slate-600 mt-1">
          WhatsApp only lets you message a client first with a template Meta has approved. Create a Utility template whose body uses
          {' '}<code className="bg-slate-100 px-1 rounded">{'{{1}}'}</code> client name, <code className="bg-slate-100 px-1 rounded">{'{{2}}'}</code> number,
          {' '}<code className="bg-slate-100 px-1 rounded">{'{{3}}'}</code> amount and <code className="bg-slate-100 px-1 rounded">{'{{4}}'}</code> link. Without one, messages reach only clients who wrote to you in the last 24 hours.
        </p>
      </div>
      <Field id="wa-qt" label="Quotation template name">
        <input id="wa-qt" value={form.quotationTemplate} onChange={(e) => setForm({ quotationTemplate: e.target.value.trim() })} placeholder="quotation_share" className={inputCls} />
      </Field>
      <Field id="wa-inv" label="Invoice template name">
        <input id="wa-inv" value={form.invoiceTemplate} onChange={(e) => setForm({ invoiceTemplate: e.target.value.trim() })} placeholder="invoice_share" className={inputCls} />
      </Field>
      <Field id="wa-lang" label="Template language code" hint="As set in Meta, e.g. en, en_US or hi.">
        <input id="wa-lang" value={form.templateLanguage} onChange={(e) => setForm({ templateLanguage: e.target.value.trim() })} className={inputCls} />
      </Field>
    </div>
  );
}

function EmailFields({ form, setForm, saved }) {
  const preset = MAIL_PRESETS.find((p) => p.host === form.host);
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-slate-700 mb-2">Your mail provider</p>
        <div className="flex flex-wrap gap-2">
          {MAIL_PRESETS.map((p) => (
            <button key={p.name} type="button" onClick={() => setForm({ host: p.host, port: p.port, security: p.security })}
              aria-pressed={preset?.name === p.name}
              className={`h-9 px-3 rounded-full text-xs font-semibold border transition-colors ${preset?.name === p.name ? 'bg-[#0891B2] text-white border-[#0891B2]' : 'bg-white/80 text-slate-700 border-slate-200 hover:bg-white'}`}>
              {p.name}
            </button>
          ))}
          <button type="button" onClick={() => setForm({ host: '', port: '587', security: 'starttls' })}
            aria-pressed={!preset}
            className={`h-9 px-3 rounded-full text-xs font-semibold border transition-colors ${!preset ? 'bg-[#0891B2] text-white border-[#0891B2]' : 'bg-white/80 text-slate-700 border-slate-200 hover:bg-white'}`}>
            Other
          </button>
        </div>
        {preset?.note && <p className="mt-2 text-xs text-slate-600 bg-[#0891B2]/5 border border-[#0891B2]/15 rounded-lg px-3 py-2">{preset.note}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_110px_150px]">
        <Field id="em-host" label="SMTP host">
          <input id="em-host" value={form.host} onChange={(e) => setForm({ host: e.target.value })} placeholder="smtp.yourcompany.com" className={inputCls} />
        </Field>
        <Field id="em-port" label="Port">
          <input id="em-port" inputMode="numeric" value={form.port} onChange={(e) => setForm({ port: e.target.value.replace(/\D/g, '') })} className={inputCls} />
        </Field>
        <Field id="em-sec" label="Security">
          <select id="em-sec" value={form.security} onChange={(e) => setForm({ security: e.target.value })} className={inputCls}>
            <option value="starttls">STARTTLS (587)</option>
            <option value="ssl">SSL (465)</option>
            <option value="none">None</option>
          </select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="em-user" label="Username" hint="Usually the full email address.">
          <input id="em-user" autoComplete="off" value={form.username} onChange={(e) => setForm({ username: e.target.value })} placeholder="sales@yourcompany.com" className={inputCls} />
        </Field>
        <Field id="em-pass" label="Password or app password" hint={keepHint(saved.passwordSet)}>
          <input id="em-pass" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ password: e.target.value })} placeholder={saved.passwordSet ? '••••••••  saved' : ''} className={inputCls} />
        </Field>
        <Field id="em-name" label="Sender name" hint="What clients see in their inbox.">
          <input id="em-name" value={form.fromName} onChange={(e) => setForm({ fromName: e.target.value })} placeholder="Your Company Sales" className={inputCls} />
        </Field>
        <Field id="em-from" label="Sender email">
          <input id="em-from" type="email" value={form.fromEmail} onChange={(e) => setForm({ fromEmail: e.target.value })} placeholder="sales@yourcompany.com" className={inputCls} />
        </Field>
        <Field id="em-reply" label="Reply-to email (optional)" hint="Where client replies should go, if not the sender.">
          <input id="em-reply" type="email" value={form.replyTo} onChange={(e) => setForm({ replyTo: e.target.value })} className={inputCls} />
        </Field>
      </div>
    </div>
  );
}

function SmsFields({ form, setForm, saved }) {
  const g = GATEWAYS[form.gateway] || GATEWAYS.MSG91;
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-slate-700 mb-2">SMS gateway</p>
        <div role="radiogroup" aria-label="SMS gateway" className="grid grid-cols-3 gap-2">
          {Object.entries(GATEWAYS).map(([key, x]) => (
            <button key={key} type="button" role="radio" aria-checked={form.gateway === key} onClick={() => setForm({ gateway: key })}
              className={`h-11 rounded-xl text-sm font-semibold border transition-colors ${form.gateway === key ? 'bg-[#7C6CF0] text-white border-[#7C6CF0]' : 'bg-white/80 text-slate-700 border-slate-200 hover:bg-white'}`}>
              {x.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-600">{g.help}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {form.gateway === 'TWILIO' && (
          <Field id="sms-sid" label="Account SID" hint={saved.accountSid ? `Saved: ${saved.accountSid}. Leave empty to keep it.` : ''}>
            <input id="sms-sid" value={form.accountSid} onChange={(e) => setForm({ accountSid: e.target.value })} placeholder="AC…" className={inputCls} />
          </Field>
        )}
        <Field id="sms-key" label={g.key} hint={keepHint(saved.apiKeySet)}>
          <input id="sms-key" type="password" autoComplete="new-password" value={form.apiKey} onChange={(e) => setForm({ apiKey: e.target.value })} placeholder={saved.apiKeySet ? '••••••••  saved' : ''} className={inputCls} />
        </Field>
        <Field id="sms-sender" label={g.sender}>
          <input id="sms-sender" value={form.senderId} onChange={(e) => setForm({ senderId: form.gateway === 'TWILIO' ? e.target.value : e.target.value.toUpperCase() })} placeholder={form.gateway === 'TWILIO' ? '+14155550100' : 'GMSCRM'} className={inputCls} />
        </Field>
        {form.gateway !== 'TWILIO' && (
          <>
            <Field id="sms-entity" label="DLT entity ID" hint="Your company's ID on the DLT portal.">
              <input id="sms-entity" inputMode="numeric" value={form.dltEntityId} onChange={(e) => setForm({ dltEntityId: e.target.value })} className={inputCls} />
            </Field>
            <Field id="sms-tpl" label="DLT template ID" hint="The approved template used for test messages.">
              <input id="sms-tpl" inputMode="numeric" value={form.dltTemplateId} onChange={(e) => setForm({ dltTemplateId: e.target.value })} className={inputCls} />
            </Field>
            <div className="sm:col-span-2 border-t border-slate-200/70 pt-4">
              <p className="text-[13px] font-semibold text-slate-700">Quotation and invoice SMS</p>
              <p className="text-xs text-slate-600 mt-1">Register this exact text on the DLT portal (once for quotations, once for invoices), then paste the template IDs below:</p>
              <p className="mt-2 text-xs font-mono bg-slate-100 rounded-lg px-3 py-2 text-slate-700 break-words">
                Dear {'{#var#}'}, your {'{#var#}'} {'{#var#}'} for Rs {'{#var#}'} from {'{#var#}'} is ready. View: {'{#var#}'}
              </p>
            </div>
            <Field id="sms-qt" label="Quotation DLT template ID">
              <input id="sms-qt" inputMode="numeric" value={form.quotationTemplateId} onChange={(e) => setForm({ quotationTemplateId: e.target.value })} className={inputCls} />
            </Field>
            <Field id="sms-inv" label="Invoice DLT template ID">
              <input id="sms-inv" inputMode="numeric" value={form.invoiceTemplateId} onChange={(e) => setForm({ invoiceTemplateId: e.target.value })} className={inputCls} />
            </Field>
          </>
        )}
      </div>
    </div>
  );
}

const HELP = {
  whatsapp: [
    ['Create a Meta Business app with WhatsApp', 'https://developers.facebook.com/apps'],
    ['Make a permanent token (System User)', 'https://business.facebook.com/settings/system-users'],
    ['Create and approve message templates', 'https://business.facebook.com/wa/manage/message-templates/'],
  ],
  email: [
    ['Gmail app passwords', 'https://myaccount.google.com/apppasswords'],
  ],
  sms: {
    MSG91: [['MSG91 dashboard', 'https://control.msg91.com/']],
    FAST2SMS: [['Fast2SMS dashboard', 'https://www.fast2sms.com/dashboard']],
    TWILIO: [['Twilio console', 'https://console.twilio.com/']],
  },
};

function HelpBox({ channel, gateway }) {
  const links = channel === 'sms' ? HELP.sms[gateway] || [] : HELP[channel];
  if (!links?.length) return null;
  return (
    <div className="border-t border-slate-200/70 pt-4">
      <p className="text-xs font-semibold text-slate-600 mb-2">Where to find these</p>
      <ul className="space-y-1.5">
        {links.map(([label, href]) => (
          <li key={href}>
            <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-[#0891B2] hover:underline">
              {label} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
