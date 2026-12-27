/**
 * callRecordings.service.js
 * Copies each recording from Exotel into our own private storage. What still has to be fetched is
 * kept in the database, so a restart loses nothing.
 */
const crypto = require('crypto');
const LeadCall = require('../models/leadCall.model');
const { download } = require('../../integration/outbound');
const store = require('../../../utils/objectStorage');
const exotel = require('./exotel.service');

const MIN = 60e3;
// Exotel needs some time to prepare a recording. After the last try it is marked as not available.
const WAITS = [1, 2, 5, 10, 30, 60, 180, 360, 720, 1440].map((m) => m * MIN);

/** The kind of audio, read from the file itself. '' when it is not audio. */
function audioKind(b) {
  if (b.length < 200) return '';
  if (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return 'wav';
  if (b.toString('latin1', 0, 4) === 'OggS') return 'ogg';
  return '';
}
const TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', amr: 'audio/amr', '3gp': 'audio/3gpp', webm: 'audio/webm' };

async function fetchOne(doc, url) {
  const k = exotel.keysOf(doc);
  let r = await download(url);
  // Our Exotel key goes only to Exotel's own address.
  if ([401, 403].includes(r.status) && k && exotel.isExotel(new URL(url).hostname)) {
    r = await download(url, { headersFor: (host) => (exotel.isExotel(host) ? { Authorization: exotel.auth(k) } : {}) });
  }
  return r.status === 200 ? r.body : null;
}

async function save(call, doc) {
  let url = call.recordingSource; let body = null; let kind = '';
  for (let turn = 0; turn < 2 && !kind; turn += 1) {
    // The link can expire, so the second turn asks Exotel for a new one.
    if (turn || !url) url = (await exotel.callDetails(doc, call.providerCallId))?.recording || '';
    if (!url) continue;
    try { body = await fetchOne(doc, url); } catch (err) { console.warn('[Calls] recording not fetched yet:', err.message); body = null; }
    kind = body ? audioKind(body) : '';
  }
  if (kind) {
    const recordingKey = await store.savePrivate(`calls/${call._id}-${crypto.randomBytes(8).toString('hex')}.${kind}`, body);
    await LeadCall.updateOne({ _id: call._id }, { $set: { recordingKey, recordingState: 'saved', recordingFormat: kind, recordingSize: body.length, storageProvider: store.useR2() ? 'R2' : 'LOCAL' }, $unset: { recordingSource: 1, recordingNextAt: 1 } });
    return true;
  }
  const tries = (call.recordingTries || 0) + 1;
  await LeadCall.updateOne({ _id: call._id }, tries >= WAITS.length
    ? { $set: { recordingState: 'gone', recordingTries: tries }, $unset: { recordingNextAt: 1, recordingSource: 1 } }
    : { $set: { recordingTries: tries, recordingNextAt: new Date(Date.now() + WAITS[tries]) } });
  return false;
}

/** Fetches what is due, one after another. Each is taken first, so two workers never fetch the same one. */
async function work(limit = 5) {
  const doc = await exotel.find();
  if (!exotel.keysOf(doc)) return;
  for (let i = 0; i < limit; i += 1) {
    const call = await LeadCall.findOneAndUpdate(
      { recordingState: 'waiting', recordingNextAt: { $lte: new Date() } },
      { $set: { recordingNextAt: new Date(Date.now() + 10 * MIN) } }, { sort: { recordingNextAt: 1 } },
    ).select('+recordingSource').lean();
    if (!call) return;
    try { await save(call, doc); } catch (err) { console.error('[Calls] recording could not be saved:', err.message); }
  }
}

/** The stored file of a call: { key, type }, or null. Links to other websites are never followed. */
function fileOf(call) {
  const old = /^\/uploads\/(recordings\/[\w.-]+)$/.exec(call.recordingUrl || '');
  const key = call.recordingKey || (old && old[1]);
  if (!key) return null;
  const ext = key.split('.').pop().toLowerCase();
  return { key, type: TYPES[ext] || 'audio/mpeg', ext: TYPES[ext] ? ext : 'mp3' };
}

module.exports = { work, fileOf, WAITS };
