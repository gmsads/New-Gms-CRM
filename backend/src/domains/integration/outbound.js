/**
 * outbound.js
 * The only way the CRM calls an address that an admin typed.
 * https only, no redirects, a time limit, a size limit, and never an address inside our own
 * network. The address is checked at the moment of connecting, so a name that changes where
 * it points between the check and the call gains nothing.
 */
const https = require('https');
const dns = require('dns');
const net = require('net');

const TIMEOUT = 15000;
const MAX_REPLY = 64 * 1024;

const blocked = new net.BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]
  .forEach(([a, n]) => blocked.addSubnet(a, n, 'ipv4'));
[['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]].forEach(([a, n]) => blocked.addSubnet(a, n, 'ipv6'));
const publicV6 = new net.BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');

function isPublic(ip) {
  const v = net.isIP(ip);
  if (v === 4) return !blocked.check(ip, 'ipv4');
  return v === 6 && publicV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
}

const problem = (message, more = {}) => Object.assign(new Error(message), more);
const INSIDE = 'This address points inside a private network, so the CRM will not call it.';

/** Checks what was typed and returns a URL. Throws with a plain reason. */
function parseAddress(text) {
  let url;
  try { url = new URL(String(text || '').trim()); } catch { throw problem('Enter the full web address, starting with https://'); }
  if (url.protocol !== 'https:') throw problem('The address must start with https://');
  if (url.username || url.password) throw problem('Remove the user name and password from the address. Use the sign-in fields instead.');
  if (url.href.length > 1500) throw problem('The address is too long.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) ? !isPublic(host) : !host.includes('.') || /\.(local|internal|localhost|lan|home)\.?$/i.test(host)) throw problem(INSIDE);
  return url;
}

function safeLookup(host, options, done) {
  dns.lookup(host, { ...options, all: true }, (err, list) => {
    if (err) return done(problem('This address was not found. Check the spelling.', { reached: false }));
    if (!list.length || list.some((a) => !isPublic(a.address))) return done(problem(INSIDE, { reached: false, final: true }));
    return options.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

/**
 * Returns { status, text }. On failure the error says whether the other side was reached:
 * reached false means the request certainly never arrived, so sending again is safe.
 */
function call(address, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try { url = parseAddress(address); } catch (err) { reject(Object.assign(err, { reached: false, final: true })); return; }
    let reached = false;
    const data = body == null ? null : Buffer.from(body);
    const req = https.request(url, {
      method, lookup: safeLookup, agent: false,
      headers: { Accept: 'application/json, text/plain, */*', 'User-Agent': 'GMS-CRM', ...headers, ...(data && { 'Content-Length': data.length }) },
    });
    const clock = setTimeout(() => req.destroy(problem('No answer in 15 seconds.')), TIMEOUT);
    const fail = (err) => {
      clearTimeout(clock);
      const known = err.reached !== undefined || /^No answer/.test(err.message);
      const text = known ? err.message : /CERT|SSL|TLS|self.signed/i.test(`${err.code} ${err.message}`) ? 'The security certificate of this address is not valid.' : 'Could not connect to this address.';
      reject(problem(text, { reached: err.reached ?? reached, final: Boolean(err.final) }));
    };
    req.on('socket', (s) => s.once('secureConnect', () => { reached = true; }));
    req.on('error', fail);
    req.on('response', (res) => {
      reached = true;
      const parts = []; let size = 0;
      const finish = () => { clearTimeout(clock); resolve({ status: res.statusCode, text: Buffer.concat(parts).toString('utf8').slice(0, MAX_REPLY) }); };
      res.on('data', (d) => { size += d.length; parts.push(d); if (size > MAX_REPLY) { finish(); res.destroy(); } });
      res.on('end', finish);
      res.on('error', fail);
    });
    req.end(data);
  });
}

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

module.exports = { call, parse, parseAddress, isPublic };
