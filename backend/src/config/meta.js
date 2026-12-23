// Meta switches each Graph API version off about two years after release. An old
// META_API_VERSION left in the server settings would stop every WhatsApp message,
// so anything older than the oldest version still served is replaced.
const DEFAULT = 'v25.0';
const OLDEST_SERVED = 22;

const graphVersion = () => {
  const set = String(process.env.META_API_VERSION || '').trim();
  const n = /^v(\d+)\.\d+$/.exec(set)?.[1];
  return n && Number(n) >= OLDEST_SERVED ? set : DEFAULT;
};

module.exports = { graphVersion, GRAPH_URL: 'https://graph.facebook.com' };
