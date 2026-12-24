/**
 * TradeIndia "My Inquiry API". TradeIndia has no public document for it. The seller's own page
 * (Inquiries & Contacts > My Inquiry API) shows the link, user id, profile id and key.
 */
const DEFAULT_URL = 'https://www.tradeindia.com/utils/my_inquiry.html';
const PAGE = 100;
const DAY = 864e5;

/** Only TradeIndia's own https address may ever be called. Reads ids that are inside a pasted link. */
function parseLink(link) {
  if (!link) return { apiUrl: DEFAULT_URL };
  let u;
  try { u = new URL(link.trim()); } catch { throw new Error('The API link is not a web address. Copy it again from TradeIndia.'); }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.port || u.username || !(host === 'tradeindia.com' || host.endsWith('.tradeindia.com'))) {
    throw new Error('The API link must start with https:// and be on tradeindia.com.');
  }
  const q = (k) => (u.searchParams.get(k) || '').trim();
  return { apiUrl: `${u.origin}${u.pathname}`, userId: q('userid'), profileId: q('profile_id'), apiKey: q('key') };
}

const istDate = (d) => new Date(d.getTime() + 5.5 * 36e5).toISOString().slice(0, 10);

function rowsOf(text) {
  const t = text.trim();
  if (!t || /^no\b/i.test(t)) return [];
  let data;
  try { data = JSON.parse(t); } catch { throw new Error('TradeIndia sent an answer the CRM cannot read. Check the API link, ids and key.'); }
  if (Array.isArray(data)) return data;
  for (const k of ['data', 'inquiries', 'inquiry', 'RESPONSE', 'response', 'result']) if (Array.isArray(data?.[k])) return data[k];
  const says = String(data?.error || data?.message || data?.msg || '').slice(0, 200);
  if (/^no\b/i.test(says)) return [];
  throw new Error(says ? `TradeIndia: ${says}` : 'TradeIndia sent an answer without inquiries.');
}

async function getPage(config, key, from, to, page) {
  const url = new URL(config.apiUrl || DEFAULT_URL);
  const q = { userid: config.userId, profile_id: config.profileId, key, from_date: istDate(from), to_date: istDate(to), limit: PAGE, page_no: page };
  for (const [k, v] of Object.entries(q)) url.searchParams.set(k, v);
  let res;
  // The address holds the key, so it never goes into an error message or a log.
  try { res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error('TradeIndia did not answer.'); }
  if (res.status === 401 || res.status === 403) throw new Error('TradeIndia refused the user id, profile id or key.');
  if (!res.ok) throw new Error(`TradeIndia returned error ${res.status}.`);
  return rowsOf(await res.text()).filter((r) => r && typeof r === 'object');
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
