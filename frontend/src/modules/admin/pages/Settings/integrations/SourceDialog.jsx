// Connecting a lead source: IndiaMART, Justdial, Sulekha, TradeIndia, Meta, Google and the website form.
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../../../../services/api';
import { API, btn, detailOf, main, quiet } from './look';
import { Badge, CopyBox, Dialog, Note, RecentLog, Tile } from './ui';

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

export default function SourceDialog({ item, token, onChange, onRefresh, onClose }) {
  const steps = STEPS[item.provider];
  const fields = FIELDS[item.provider] || [];
  const c = item.config;
  const [form, setForm] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.view ? c[f.view] : ''])));
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const [asking, setAsking] = useState('');
  const link = c.path ? `${API}${c.path}` : '';
  const showSteps = Boolean(link) || item.kind === 'pull';
  const showFields = fields.length > 0 && showSteps;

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

  const footer = (
    <>
      <Note note={note} />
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
    </>
  );

  return (
    <Dialog title={item.title} tile={<Tile item={item} />} badge={<Badge item={item} />} footer={footer} onClose={onClose}>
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
    </Dialog>
  );
}
