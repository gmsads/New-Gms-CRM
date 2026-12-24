// Talks to Meta about lead forms: connect a Page, and fetch the answers of one lead.
const { graphVersion, GRAPH_URL } = require('../../config/meta');

async function graph(path, token, { method = 'GET', query = {} } = {}) {
  const url = new URL(`${GRAPH_URL}/${graphVersion()}/${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let res;
  try { res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) }); }
  catch { throw new Error('Meta did not answer. Try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Meta: ${data?.error?.message || `error ${res.status}`}`.slice(0, 300));
  return data;
}

/** Checks the token against the Page and asks Meta to send its new leads. Returns the token to keep. */
async function connectPage({ pageId, accessToken }) {
  const page = await graph(encodeURIComponent(pageId), accessToken, { query: { fields: 'name,access_token' } });
  const token = page.access_token || accessToken; // a system user token gives the Page's own token
  await graph(`${encodeURIComponent(pageId)}/subscribed_apps`, token, { method: 'POST', query: { subscribed_fields: 'leadgen' } });
  return { pageName: page.name || '', token };
}

async function fetchLead(leadId, token) {
  const fields = 'id,created_time,ad_id,form_id,field_data';
  const path = encodeURIComponent(leadId);
  try { return await graph(path, token, { query: { fields: `${fields},platform` } }); }
  catch (err) { if (!/platform/i.test(err.message)) throw err; return graph(path, token, { query: { fields } }); }
}

module.exports = { connectPage, fetchLead };
