// The address of a request, safe to write in a log. Webhook addresses carry private links,
// keys, and sometimes a client's name and phone number.
module.exports = (req) => {
  const [path, query] = String(req.originalUrl || '').split('?');
  if (!path.toLowerCase().startsWith('/api/webhooks')) return req.originalUrl;
  const parts = path.split('/').slice(0, 5).join('/');
  return `${parts}${path.split('/').length > 5 ? '/[private]' : ''}${query ? '?[hidden]' : ''}`;
};
