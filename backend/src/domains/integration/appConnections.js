/**
 * appConnections.js
 * Setting up Razorpay, Exotel, Outpero, Claude and ChatGPT from Settings > Integrations.
 * Each entry: view() for the page, connect() to check and save, toggle(), disconnect().
 * Details that do not work never replace details that do.
 */
const crypto = require('crypto');
const IntegrationRegistry = require('./models/integrationRegistry.model');
const razorpay = require('./razorpay.service');
const outpero = require('./outpero.service');
const exotel = require('../telecrm/services/exotel.service');
const { tenDigits, isMobile } = require('../telecrm/services/callRules');
const User = require('../users/user.model');
const { APPS } = require('./leadIntake.service');
const { LEAD_SOURCES } = require('./leadSources');
const { FIELDS, EVENTS } = require('./crmEvents');
const { call, parse, parseAddress } = require('./outbound');
const AiSettings = require('../whatsapp/autoReplySettings.model');
const ai = require('../whatsapp/settings.service');
const { encrypt, decrypt, isEncrypted } = require('../../utils/secretBox');

const no = (message) => Object.assign(new Error(message), { statusCode: 400 });
const text = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const load = (provider) => IntegrationRegistry.findOne({ provider, tenantId: null }).lean();
const store = (provider, set) => IntegrationRegistry.updateOne({ provider, tenantId: null }, { $set: set }, { upsert: true, setDefaultsOnInsert: true });
const newSecret = () => encrypt(crypto.randomBytes(20).toString('hex'));
const whole = (v, least, most, name) => { const n = Number(v); if (!Number.isInteger(n) || n < least || n > most) throw no(`${name} must be a whole number from ${least} to ${most}.`); return n; };

function frame(provider, doc, ready, extra) {
  const s = doc?.state || {};
  const connected = doc?.status === 'CONNECTED' && ready;
  return {
    provider, status: connected ? 'CONNECTED' : 'NOT_CONNECTED', isActive: Boolean(connected && doc.isActive),
    lastLeadAt: s.lastLeadAt || null, lastSentAt: s.lastSentAt || null, lastError: connected ? s.lastError || (s.unreadAt ? APPS[provider].unread : '') : '', ...extra,
  };
}

const RAZORPAY = {
  async view() {
    const doc = await load('RAZORPAY'); const c = doc?.config || {};
    const { autoVerifyBy: _by, ...options } = razorpay.options(doc);
    return frame('RAZORPAY', doc, Boolean(c.keyId && isEncrypted(c.keySecret)), {
      group: 'payments', kind: 'razorpay', title: 'Razorpay', desc: 'Send a payment link from an order. The payment is added to the order by itself.',
      keyUnreadable: isEncrypted(c.keySecret) && !decrypt(c.keySecret), test: razorpay.isTest(c.keyId),
      config: { path: '/webhooks/apps/razorpay', key: decrypt(c.webhookSecret), keyId: c.keyId || '', keySecretSet: isEncrypted(c.keySecret), options },
    });
  },
  async connect(b, user) {
    const doc = await load('RAZORPAY'); const old = doc?.config || {};
    const keyId = text(b.keyId, 60) || old.keyId || ''; const keySecret = text(b.keySecret, 200) || (keyId === old.keyId ? decrypt(old.keySecret) : '');
    if (!/^rzp_(test|live)_\w+$/.test(keyId)) throw no('The Key ID starts with rzp_live_ or rzp_test_.');
    if (!keySecret) throw no('Enter the Key Secret that belongs to this Key ID.');
    const g = b.options || {}; const was = razorpay.options(doc);
    const options = { ...was };
    for (const k of ['acceptPartial', 'notifySms', 'notifyEmail', 'remind', 'autoVerify']) if (typeof g[k] === 'boolean') options[k] = g[k];
    if (g.expiryDays !== undefined) options.expiryDays = whole(g.expiryDays, 1, 180, 'Days until the link expires');
    options.autoVerifyBy = options.autoVerify ? was.autoVerifyBy || user._id : null;
    if (keyId !== old.keyId || text(b.keySecret)) await razorpay.checkKeys({ keyId, keySecret });
    await store('RAZORPAY', { config: { keyId, keySecret: encrypt(keySecret), webhookSecret: decrypt(old.webhookSecret) && b.newLink !== true ? old.webhookSecret : newSecret(), options }, status: 'CONNECTED', 'state.lastError': '', ...(doc?.status !== 'CONNECTED' && { isActive: true }) });
    return razorpay.isTest(keyId) ? 'Connected in test mode. Payments in test mode are not added to orders.' : 'Saved. Razorpay accepted your key.';
  },
};

const RESERVED = ['phone', 'crm_lead_id'];
function readOptions(g, was) {
  const o = { ...was };
  if (typeof g.auto === 'boolean') o.auto = g.auto;
  if (Array.isArray(g.sources)) o.sources = g.sources.map((s) => text(s, 60)).filter(Boolean).slice(0, 50);
  if (g.fromHour !== undefined) o.fromHour = whole(g.fromHour, 0, 23, 'The start time');
  if (g.toHour !== undefined) o.toHour = whole(g.toHour, 1, 24, 'The end time');
  if (o.toHour <= o.fromHour) throw no('The end time must be after the start time.');
  if (g.dailyLimit !== undefined) o.dailyLimit = whole(g.dailyLimit, 1, 1000, 'Calls a day');
  if (Array.isArray(g.fields)) {
    o.fields = g.fields.slice(0, 30).map((f) => ({ key: text(f?.key, 60), value: text(f?.value, 500) })).filter((f) => f.key || f.value);
    for (const f of o.fields) {
      if (!/^\w+$/.test(f.key)) throw no('Field names can have letters, numbers and _ only.');
      if (RESERVED.includes(f.key)) throw no(`"${f.key}" is always sent, so you do not need to add it.`);
    }
    if (new Set(o.fields.map((f) => f.key)).size !== o.fields.length) throw no('Two fields have the same name.');
  }
  if (o.auto && !o.sources.length) throw no('Choose which lead sources should be called automatically.');
  return o;
}

const OUTPERO = {
  async view() {
    const doc = await load('OUTPERO'); const c = doc?.config || {};
    const hook = decrypt(c.hookSecret);
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    return frame('OUTPERO', doc, Boolean(c.leadUrl && isEncrypted(c.leadSecret)), {
      group: 'calling', kind: 'outpero', title: 'Outpero', desc: 'AI phone calls to your leads. The result comes back into the lead.',
      keyUnreadable: isEncrypted(c.leadSecret) && !decrypt(c.leadSecret),
      usedToday: doc?.state?.day === today ? doc.state.used || 0 : 0,
      config: {
        path: hook ? `/webhooks/apps/outpero/${hook}` : '', leadUrl: c.leadUrl || '', leadSecretSet: isEncrypted(c.leadSecret), signSecretSet: isEncrypted(c.signSecret),
        options: outpero.options(doc), leadFields: EVENTS.LEAD_ADDED.fields.map((f) => ({ id: f, label: FIELDS[f] })),
      },
    });
  },
  async connect(b) {
    const doc = await load('OUTPERO'); const old = doc?.config || {};
    const typed = text(b.leadUrl, 1500) || old.leadUrl || '';
    if (!typed) throw no('Paste the lead link from Outpero.');
    const url = (() => { try { return parseAddress(typed); } catch (err) { throw no(err.message); } })();
    if (!/\/lead-intake\/[^/]+\/?$/.test(url.pathname)) throw no('This is not an Outpero lead link. It has /lead-intake/ in it.');
    const leadUrl = `${url.origin}${url.pathname.replace(/\/$/, '')}`;
    const leadSecret = text(b.leadSecret, 500) || (leadUrl === old.leadUrl ? decrypt(old.leadSecret) : '');
    if (!leadSecret) throw no('Enter the secret that belongs to this link.');
    const options = readOptions(b.options || {}, outpero.options(doc));
    let sure = true;
    if (leadUrl !== old.leadUrl || text(b.leadSecret)) {
      // Asks which fields the AI employee expects. This does not call anyone.
      let res;
      try { res = await call(`${leadUrl}/schema`, { headers: { 'X-Outpero-Lead-Secret': leadSecret } }); } catch (err) { throw no(`Could not reach Outpero: ${err.message}`); }
      if ([401, 403].includes(res.status)) throw no('Outpero did not accept this secret.');
      sure = res.status >= 200 && res.status < 300;
    }
    await store('OUTPERO', {
      config: {
        leadUrl, leadSecret: encrypt(leadSecret), signSecret: b.noSigning === true ? '' : text(b.signSecret, 500) ? encrypt(text(b.signSecret, 500)) : old.signSecret || '',
        hookSecret: decrypt(old.hookSecret) && b.newLink !== true ? old.hookSecret : newSecret(), options,
      },
      status: 'CONNECTED', 'state.lastError': '', ...(doc?.status !== 'CONNECTED' && { isActive: true }),
    });
    return sure ? 'Saved. Outpero accepted your details.' : 'Saved, but Outpero did not confirm the link. Try one AI call from a lead to check.';
  },
};

const STAFF = { status: { $in: ['ACTIVE', 'PROBATION'] }, role: { $nin: ['AGENT', 'VENDOR', 'CLIENT'] } };
const EXOTEL = {
  async view() {
    const doc = await load('EXOTEL'); const c = doc?.config || {};
    const hook = decrypt(c.hookSecret);
    const staff = (await User.find(STAFF).select('name role phone').sort({ name: 1 }).lean()).filter((u) => isMobile(tenDigits(u.phone))).map((u) => ({ id: String(u._id), name: u.name, role: u.role }));
    return frame('EXOTEL', doc, Boolean(c.sid && isEncrypted(c.apiKey) && isEncrypted(c.apiToken)), {
      group: 'calling', kind: 'exotel', title: 'Exotel', desc: 'Call clients from the company number. Calls are timed and recorded.',
      keyUnreadable: isEncrypted(c.apiKey) && !decrypt(c.apiKey),
      config: {
        path: hook ? `/webhooks/apps/exotel/${hook}/incoming` : '', endedPath: hook ? `/webhooks/apps/exotel/${hook}/ended` : '',
        sid: c.sid || '', number: c.number || '', region: c.region || 'mumbai', apiKeySet: isEncrypted(c.apiKey), apiTokenSet: isEncrypted(c.apiToken), options: exotel.options(doc), staff,
      },
    });
  },
  async connect(b) {
    const doc = await load('EXOTEL'); const old = doc?.config || {};
    const sid = text(b.sid, 100) || old.sid || ''; const region = text(b.region, 20) || old.region || '';
    if (!/^[\w-]{2,100}$/.test(sid)) throw no('Enter the Account SID from Exotel. It has letters and numbers only.');
    if (!Object.hasOwn(exotel.HOSTS, region)) throw no('Choose Mumbai or Singapore.');
    const typed = text(b.number, 30); const number = typed ? tenDigits(typed) : old.number || '';
    if (!number) throw no('Enter the 10-digit company number you got from Exotel (the ExoPhone).');
    const sameAccount = sid === old.sid;
    const apiKey = text(b.apiKey, 200) || (sameAccount ? decrypt(old.apiKey) : ''); const apiToken = text(b.apiToken, 200) || (sameAccount ? decrypt(old.apiToken) : '');
    if (!apiKey || !apiToken) throw no('Enter the API key and the API token.');
    const g = b.options || {}; const options = { ...exotel.options(doc) };
    for (const k of ['record', 'announce']) if (typeof g[k] === 'boolean') options[k] = g[k];
    if (Array.isArray(g.backup)) {
      const ids = g.backup.filter((id) => /^[a-f\d]{24}$/i.test(id)).slice(0, 5);
      const known = (await User.find({ ...STAFF, _id: { $in: ids } }).select('_id').lean()).map((u) => String(u._id));
      options.backup = ids.map(String).filter((id) => known.includes(id));
    }
    // Exotel reports each call to this address, so it has to be reachable from the internet.
    let apiBase = old.apiBase || '';
    if (text(b.apiBase, 300) || !apiBase) {
      try { const u = parseAddress(process.env.PUBLIC_API_URL || text(b.apiBase, 300)); apiBase = `${u.origin}${u.pathname.replace(/\/$/, '')}`; } catch { throw no('Exotel can only report calls to a public https address. Set this up from the live CRM.'); }
    }
    if (!sameAccount || region !== old.region || text(b.apiKey) || text(b.apiToken) || doc?.status !== 'CONNECTED') await exotel.checkKeys({ sid, region, apiKey, apiToken });
    await store('EXOTEL', {
      config: { sid, region, number, apiKey: encrypt(apiKey), apiToken: encrypt(apiToken), apiBase, hookSecret: decrypt(old.hookSecret) && b.newLink !== true ? old.hookSecret : newSecret(), options },
      status: 'CONNECTED', 'state.lastError': '', ...(doc?.status !== 'CONNECTED' && { isActive: true }),
    });
    return b.newLink === true ? 'New links made. Replace both links in your Exotel flow now.' : 'Saved. Exotel accepted your details. Make one call to your own second phone to check the number.';
  },
};

for (const [provider, app] of Object.entries({ RAZORPAY, OUTPERO, EXOTEL })) {
  app.toggle = (isActive) => store(provider, { isActive });
  app.disconnect = () => store(provider, { config: {}, state: {}, status: 'NOT_CONNECTED', isActive: false });
}

// Claude and ChatGPT keep their keys where the WhatsApp replies read them. There is only one copy.
async function checkAiKey(which, key) {
  if (which === 'claude') {
    const Anthropic = require('@anthropic-ai/sdk');
    try { await new Anthropic({ apiKey: key, timeout: 15000, maxRetries: 0 }).models.list({ limit: 1 }); return; } catch (err) {
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) throw no('Claude did not accept this key.');
      throw no('Could not check the key with Claude. Try again in a minute.');
    }
  }
  let res;
  try { res = await call('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } }); } catch { throw no('Could not check the key with ChatGPT. Try again in a minute.'); }
  if ([401, 403].includes(res.status)) throw no('ChatGPT did not accept this key.');
  if (res.status !== 200) throw no('Could not check the key with ChatGPT. Try again in a minute.');
}

const aiApp = (provider, which, title, desc) => ({
  async view() {
    const s = await ai.load();
    const stored = s[`${which}Key`]; const set = isEncrypted(stored);
    const chosen = (s.provider || 'claude') === which;
    return {
      provider, group: 'ai', kind: 'ai', title, desc, status: set ? 'CONNECTED' : 'NOT_CONNECTED', isActive: Boolean(set && chosen && s.aiOn),
      keyUnreadable: set && !decrypt(stored), lastError: set && chosen && s.lastProblem?.text ? s.lastProblem.text : '',
      config: { keySet: set, model: s[`${which}Model`] || ai.FIRST_CHOICE[which], models: ai.MODELS[which], chosen, repliesOn: Boolean(s.aiOn) },
    };
  },
  async connect(b) {
    const key = text(b.key, 401); const s = await ai.load();
    if (!key && !isEncrypted(s[`${which}Key`])) throw no(`Paste your ${title} key.`);
    if (key.length > 400 || /\s/.test(key)) throw no('That does not look like a key.');
    const set = {};
    if (b.model !== undefined) { if (!ai.MODELS[which].some((m) => m.id === b.model)) throw no('Choose a model from the list.'); set[`${which}Model`] = b.model; }
    if (key) { await checkAiKey(which, key); set[`${which}Key`] = encrypt(key); }
    if (b.use === true) set.provider = which;
    await AiSettings.updateOne({ key: 'main' }, { $set: set, $unset: { lastProblem: 1 } }, { upsert: true, setDefaultsOnInsert: true });
    return key ? `Saved. ${title} accepted your key.` : 'Saved.';
  },
  toggle: null, // switched on in the WhatsApp settings, where the business details are
  async disconnect() {
    const s = await ai.load();
    const inUse = (s.provider || 'claude') === which;
    await AiSettings.updateOne({ key: 'main' }, { $set: { [`${which}Key`]: '', ...(inUse && { aiOn: false }) }, $unset: { lastProblem: 1 } });
  },
});

const CARDS = {
  RAZORPAY,
  CLAUDE: aiApp('CLAUDE', 'claude', 'Claude', 'Answers your clients on WhatsApp, using your own Claude key.'),
  CHATGPT: aiApp('CHATGPT', 'openai', 'ChatGPT', 'Answers your clients on WhatsApp, using your own OpenAI key.'),
  EXOTEL,
  OUTPERO,
};
const sourceNames = () => [...new Set(Object.values(LEAD_SOURCES).map((s) => s.source).concat('Instagram'))];

module.exports = { CARDS, sourceNames };
