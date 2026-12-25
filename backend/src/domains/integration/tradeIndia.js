/**
 * TradeIndia "My Inquiry API". TradeIndia has no public document for it. The seller's own page
 * (Inquiries & Contacts > My Inquiry API) shows the link, user id, profile id and key.
 *
 * Seen from the real address on 2026-12-25, with made-up ids: it is a GET, and userid, profile_id,
 * key, from_date and to_date are all needed (400 or 429 "provide all the required parameters"
 * without them). Made-up ids get 403 "undergoing maintenance", so a 403 alone does not prove that
 * the details are wrong.
 */
const DEFAULT_URL = 'https://www.tradeindia.com/utils/my_inquiry.html';
const PAGE = 100;
const DAY = 864e5;

/** Copying from a web page can bring spaces, line breaks or invisible characters along. */
const tidy = (v) => String(v || '').replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, '');

/** Only TradeIndia's own https address may ever be called. Reads ids that are inside a pasted link. */
function parseLink(link) {
  if (!link) return { apiUrl: DEFAULT_URL };
  let u;
  try { u = new URL(link.trim()); } catch { throw new Error('The API link is not a web address. Copy it again from TradeIndia.'); }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.port || u.username || !(host === 'tradeindia.com' || host.endsWith('.tradeindia.com'))) {
    throw new Error('The API link must start with https:// and be on tradeindia.com.');
  }
  // In a pasted link a plain "+" is part of the key, not a space.
  const q = (k) => tidy((u.searchParams.get(k) || '').trim().replace(/ /g, '+'));
  if (host === 'tradeindia.com') u.hostname = 'www.tradeindia.com'; // the short address only redirects
  return { apiUrl: `${u.origin}${u.pathname}`, userId: q('userid'), profileId: q('profile_id'), apiKey: q('key') };
}

const istDate = (d) => new Date(d.getTime() + 5.5 * 36e5).toISOString().slice(0, 10);

/** TradeIndia's own words, without the key, the ids, phone numbers or emails. */
function safeText(text, secrets) {
  let s = String(text || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  for (const v of secrets.filter(Boolean)) for (const form of [v, encodeURIComponent(v)]) s = s.split(form).join('[hidden]');
  return s.replace(/[^\s"'<>]+@[^\s"'<>]+/g, '[hidden]').replace(/\+?\d[\d\s-]{8,}\d/g, '[hidden]').replace(/[A-Za-z0-9_-]{24,}/g, '[hidden]').replace(/\s+/g, ' ').trim().slice(0, 300);
}

const ASK = 'ask TradeIndia support to confirm that My Inquiry API is active for your account';
const REASONS = {
  credentials: 'TradeIndia says the user ID, profile ID or key is wrong. Copy all three again from My Inquiry API.',
  access: `TradeIndia says this account may not use the API. Please ${ASK}.`,
  service: `TradeIndia says its service is not available right now. This does not show whether your details are right. Try again later. If it continues, ${ASK}.`,
  request: 'TradeIndia says a required detail is missing. Check the user ID, profile ID and key.',
  endpoint: 'The API link is not the right one. Copy the link again from My Inquiry API.',
  limit: 'TradeIndia is getting too many requests. Try again in 15 minutes.',
  server: 'TradeIndia has a problem on its side. Try again later.',
  refused: `TradeIndia refused the request. Check the user ID, profile ID and key. If they are right, ${ASK}.`,
  unreadable: 'TradeIndia sent an answer the CRM cannot read.',
  network: 'TradeIndia did not answer. Try again later.',
};

/** Why TradeIndia said no. Its own words come first, because it uses the same status for different reasons. */
function reasonOf(status, says, isPage) {
  if (/maintenance|temporar|service (is )?(currently )?(unavailable|down)/i.test(says)) return 'service';
  if (/required param|missing param|provide all/i.test(says)) return 'request';
  if (/too many|rate limit|limit exceeded|quota/i.test(says)) return 'limit';
  if (/not (been )?(enabled|activated?|subscribed|allowed|permitted)|inactive|disabled|subscri|expired|upgrade|no access|access denied|permission/i.test(says)) return 'access';
  if (/(invalid|incorrect|wrong|unknown|mismatch)[^.]{0,40}(key|user|profile|credential|token|login)|(key|user ?id|profile ?id|credentials?|token)[^.]{0,30}(invalid|incorrect|wrong|mismatch|not (found|valid|match))|authenticat|unauthori[sz]ed/i.test(says)) return 'credentials';
  if (status === 401) return 'credentials';
  if (status === 404 || status === 405 || status === 410 || (status >= 300 && status < 400)) return 'endpoint';
  if (status === 429) return 'limit';
  if (status >= 500) return 'server';
  if (isPage && status < 400) return 'endpoint';
  return status >= 400 ? 'refused' : 'unreadable';
}

function failure(reason, status, says) {
  const words = says ? ` TradeIndia's answer: "${says.length > 110 ? `${says.slice(0, 107).trim()}...` : says}"` : '';
  const err = new Error(`${REASONS[reason]}${status ? ` (Status ${status}.)` : ''}${words}`);
  err.reason = reason;
  return err;
}

/** The inquiries in an answer, or null when it holds none of the known shapes. */
function rowsOf(data) {
  if (Array.isArray(data)) return data;
  for (const k of ['data', 'inquiries', 'inquiry', 'RESPONSE', 'response', 'result']) if (Array.isArray(data?.[k])) return data[k];
  return null;
}

async function getPage(config, savedKey, from, to, page) {
  const key = tidy(savedKey); const userId = tidy(config.userId); const profileId = tidy(config.profileId);
  const url = new URL(config.apiUrl || DEFAULT_URL);
  const q = { userid: userId, profile_id: profileId, key, from_date: istDate(from), to_date: istDate(to), limit: PAGE, page_no: page };
  for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
  // The address holds the key, so it never goes into an error message or a log.
  const fail = (reason, status, says) => {
    console.error(`[TradeIndia] ${reason}, status ${status || 'none'}, key length ${key.length}, answer: ${says || '(empty)'}`);
    return failure(reason, status, reason === 'network' ? '' : says);
  };
  let res; let text;
  try {
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    text = (await res.text()).trim();
  } catch (err) { throw fail('network', 0, String(err.cause?.code || err.name || '')); }

  let data;
  try { data = JSON.parse(text); } catch { /* plain words or a web page */ }
  // A refusal can come with status 200 and an empty list. That must not look like "no inquiries".
  const denied = data && !Array.isArray(data) && (data.success === false || /^(error|fail)/i.test(data.status));
  const rows = res.ok && !denied ? rowsOf(data) : null;
  if (rows) return rows.filter((r) => r && typeof r === 'object');

  const isPage = /^\s*<(!doctype|html)/i.test(text);
  const own = data && typeof data === 'object' ? [data.message, data.error, data.msg, data.response].find((v) => typeof v === 'string' && v) : typeof data === 'string' ? data : text;
  const says = isPage ? 'a web page instead of inquiries' : safeText(own, [key, userId.length > 3 && userId, profileId.length > 3 && profileId]);
  const reason = reasonOf(res.status, isPage ? '' : says, isPage);
  if (res.ok && reason === 'unreadable' && (!text || /^no\s+(\w+\s+){0,3}(inquir|enquir|record|data|result|lead|rfi)/i.test(says))) return []; // "No inquiries found"
  // Inquiries in an unknown shape hold client names, so only the shape is told, not the content.
  const shape = data && typeof data === 'object' ? `fields ${Object.keys(data).slice(0, 12).join(', ') || 'none'}` : `${text.length} characters of text`;
  throw fail(reason, res.status, reason === 'unreadable' && (says.length > 120 || !says) ? shape : says);
}

/** All inquiries between two dates, a week at a time. */
async function fetchInquiries(config, key, from, to) {
  const all = [];
  for (let a = from; a <= to; a = new Date(a.getTime() + 7 * DAY)) {
    const b = new Date(Math.min(a.getTime() + 6 * DAY, to.getTime()));
    let last = '';
    for (let p = 1; p <= 30; p += 1) {
      const rows = await getPage(config, key, a, b, p);
      const mark = JSON.stringify(rows[0] || '');
      if (!rows.length || mark === last) break; // nothing more, or the page number is ignored
      last = mark;
      all.push(...rows);
      if (rows.length < PAGE) break;
    }
  }
  return all;
}

module.exports = { parseLink, fetchInquiries };
