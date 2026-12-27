/**
 * Where uploaded files live.
 *
 * STORAGE_PROVIDER=LOCAL (default): files are written to backend/public/uploads and served from there.
 * STORAGE_PROVIDER=R2: files go to a Cloudflare R2 bucket (S3-compatible). Free hosts such as
 * Render wipe their disk on every restart, so production keeps files in R2 instead.
 *
 * Either way the app stores the same "/uploads/<folder>/<file>" path, and the /uploads route
 * serves it, so no saved URL depends on which storage is in use.
 *
 * R2 settings: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUBLIC_UPLOADS = path.join(__dirname, '../../public/uploads');
const useR2 = () => String(process.env.STORAGE_PROVIDER || 'LOCAL').toUpperCase() === 'R2';

// Multer and the helpers write here first. With R2 it is a temporary folder that is emptied
// once the file has been copied to the bucket.
const UPLOAD_ROOT = useR2() ? path.join(os.tmpdir(), 'gms-uploads') : PUBLIC_UPLOADS;

let client = null;
const s3 = () => {
  if (client) return client;
  const missing = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`STORAGE_PROVIDER=R2 needs ${missing.join(', ')}`);
  const { S3Client } = require('@aws-sdk/client-s3');
  client = new S3Client({
    region: 'auto',
    // R2_ENDPOINT is only for testing against a local S3-compatible server.
    endpoint: process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: Boolean(process.env.R2_ENDPOINT),
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
    // Only send checksums when an operation requires them (what R2 expects from newer SDKs).
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return client;
};
const bucket = () => process.env.R2_BUCKET;

// "employees/documents/x.pdf" style key; refuses anything that could climb out of the folder.
const cleanKey = (key) => {
  const k = String(key || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!k || k.split('/').some((part) => !part || part === '.' || part === '..' || part.startsWith('.'))) return null;
  return k;
};
const keyForPath = (filePath) => cleanKey(path.relative(UPLOAD_ROOT, filePath));

/** Store bytes under a key ("folder/name.ext"). Returns the "/uploads/..." path to save. */
async function saveBuffer(key, buffer) {
  const k = cleanKey(key);
  if (!k) throw new Error('Invalid file name');
  if (useR2()) {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: k, Body: buffer }));
  } else {
    const target = path.join(PUBLIC_UPLOADS, k);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, buffer);
  }
  return `/uploads/${k}`;
}

// ── Private files (call recordings) ──────────────────────────────────────────
// Never reachable by address: on disk they are outside the public folder, and in the bucket
// they sit under private/, which the /uploads route refuses. Only sendPrivate() hands them out,
// after the caller has checked who is asking.
const PRIVATE_ROOT = path.join(__dirname, '../../private-files');
const PRIVATE_KEY = /^(private|recordings)(\/|$)/i;

async function savePrivate(name, buffer) {
  const k = cleanKey(name);
  if (!k) throw new Error('Invalid file name');
  if (useR2()) {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: `private/${k}`, Body: buffer }));
  } else {
    const target = path.join(PRIVATE_ROOT, k);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, buffer);
  }
  return `private/${k}`;
}

/** Sends a private file, with Range support for the audio player. Answers 404 when it is gone. */
async function sendPrivate(req, res, key, { type = 'application/octet-stream', downloadAs } = {}) {
  const k = cleanKey(key);
  if (!k || !PRIVATE_KEY.test(k)) return res.status(404).json({ success: false, message: 'File not found.' });
  const head = () => {
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (downloadAs) res.setHeader('Content-Disposition', `attachment; filename="${downloadAs}"`);
  };
  // Older recordings were saved in the public folder; that address is closed now.
  const local = k.startsWith('private/') ? path.join(PRIVATE_ROOT, k.slice(8)) : path.join(PUBLIC_UPLOADS, k);
  if (fs.existsSync(local)) {
    head();
    return res.sendFile(path.basename(local), { root: path.dirname(local), cacheControl: false, lastModified: false }, (err) => { if (err && !res.headersSent) res.status(err.statusCode || 404).json({ success: false, message: 'File not found.' }); });
  }
  if (!useR2()) return res.status(404).json({ success: false, message: 'File not found.' });
  try {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    const range = /^bytes=\d*-\d*$/.test(req.headers.range || '') ? req.headers.range : undefined;
    const out = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: k, Range: range }));
    head();
    res.setHeader('Accept-Ranges', 'bytes');
    if (out.ContentLength != null) res.setHeader('Content-Length', String(out.ContentLength));
    if (out.ContentRange) { res.status(206); res.setHeader('Content-Range', out.ContentRange); }
    out.Body.on('error', () => res.destroy());
    return out.Body.pipe(res);
  } catch (err) {
    const code = err?.$metadata?.httpStatusCode;
    if (code === 404 || err?.name === 'NoSuchKey') return res.status(404).json({ success: false, message: 'File not found.' });
    if (code === 416) return res.status(416).end();
    console.error('[objectStorage] private read failed:', err?.name, code || '');
    return res.status(502).json({ success: false, message: 'File storage is not reachable right now.' });
  }
}

/** Mounted in front of /uploads: private files have no public address. */
function closePrivate(req, res, next) {
  let p;
  try { p = decodeURIComponent(req.path); } catch { return res.status(400).end(); }
  const k = path.posix.normalize(p.replace(/\\/g, '/')).replace(/^\/+/, '');
  return PRIVATE_KEY.test(k) ? res.status(404).json({ message: 'Not found.' }) : next();
}

/** Copy a file already written under UPLOAD_ROOT to R2 (streams, so large design files are fine). */
async function persistFile(filePath) {
  if (!useR2()) return;
  const k = keyForPath(filePath);
  if (!k) throw new Error('Invalid upload path');
  const { Upload } = require('@aws-sdk/lib-storage');
  await new Upload({ client: s3(), params: { Bucket: bucket(), Key: k, Body: fs.createReadStream(filePath) } }).done();
}

/** Delete a stored file by its "/uploads/..." path (or a full URL ending in one). Never throws. */
async function removeByUrl(url) {
  const m = /\/uploads\/(.+)$/.exec(String(url || '').split('?')[0]);
  const k = m && cleanKey(decodeURIComponent(m[1]));
  if (!k) return;
  try {
    if (useR2()) {
      const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
      await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: k }));
    } else {
      await fs.promises.unlink(path.join(PUBLIC_UPLOADS, k));
    }
  } catch { /* already gone */ }
}

// All files multer attached to this request, whatever the field layout.
const requestFiles = (req) => {
  const out = [];
  if (req.file) out.push(req.file);
  if (Array.isArray(req.files)) out.push(...req.files);
  else if (req.files && typeof req.files === 'object') Object.values(req.files).forEach((list) => out.push(...[].concat(list)));
  return out.filter((f) => f && f.path);
};

/**
 * Runs right after multer. With R2: copies each uploaded file to the bucket before the
 * controller answers (so its link works at once), removes the temporary copy when the
 * response is sent, and deletes the bucket copy again if the request was refused.
 */
async function persistRequestFiles(req, res) {
  if (!useR2()) return;
  const files = requestFiles(req);
  if (!files.length) return;
  await Promise.all(files.map((f) => persistFile(f.path)));
  res.on('finish', () => {
    files.forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
    if (res.statusCode >= 400) files.forEach((f) => removeByUrl(`/uploads/${keyForPath(f.path)}`));
  });
}

// Uploaded files are user content: never let one run script on this origin.
const ACTIVE_TYPES = /\.(svg|svgz|html?|xhtml|xml|xsl)$/i;
const setSafeHeaders = (res, name) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (ACTIVE_TYPES.test(name)) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  }
};

/**
 * Express handler for /uploads when STORAGE_PROVIDER=R2. Mount it after the local static
 * folder, so files shipped with the app still come from disk. The type is set from the
 * file extension, never from what the uploader claimed. Supports Range (audio, PDFs).
 */
async function serveFromBucket(req, res, next) {
  if (!useR2() || !['GET', 'HEAD'].includes(req.method)) return next();
  let k;
  try { k = cleanKey(decodeURIComponent(req.path)); } catch { k = null; }
  if (!k || PRIVATE_KEY.test(k)) return next();
  try {
    const { GetObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
    const range = typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range) ? req.headers.range : undefined;
    const out = req.method === 'HEAD'
      ? await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: k }))
      : await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: k, Range: range }));
    res.type(path.extname(k) || 'application/octet-stream');
    setSafeHeaders(res, k);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (out.ETag) res.setHeader('ETag', out.ETag);
    if (out.LastModified) res.setHeader('Last-Modified', new Date(out.LastModified).toUTCString());
    if (out.ContentLength != null) res.setHeader('Content-Length', String(out.ContentLength));
    if (out.ContentRange) { res.status(206); res.setHeader('Content-Range', out.ContentRange); }
    if (req.method === 'HEAD') return res.end();
    out.Body.on('error', () => res.destroy());
    out.Body.pipe(res);
  } catch (err) {
    const code = err?.$metadata?.httpStatusCode;
    if (code === 404 || err?.name === 'NoSuchKey' || err?.name === 'NotFound') return next();
    if (code === 416) return res.status(416).end();
    console.error('[objectStorage] read failed:', err?.name, code || '', err.message);
    res.status(502).json({ message: 'File storage is not reachable right now.' });
  }
}

/** Startup check: one clear log line saying whether the bucket can be used (no keys printed). */
async function checkBucket() {
  if (!useR2()) return;
  try {
    // Look up a file that never exists: "not found" proves the key, secret, account and bucket all work
    // (object-only keys may not be allowed to inspect the bucket itself).
    const { HeadObjectCommand } = require('@aws-sdk/client-s3');
    await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: 'startup-check/none' }));
    console.log(`[R2] ✅ bucket "${bucket()}" is reachable`);
  } catch (err) {
    const code = err?.$metadata?.httpStatusCode;
    if (code === 404 && err?.name !== 'NoSuchBucket') return console.log(`[R2] ✅ bucket "${bucket()}" is reachable`);
    const hint = code === 403 ? 'the access key is wrong or has no access to this bucket'
      : code === 404 ? 'no bucket with that name in this account (check R2_BUCKET and R2_ACCOUNT_ID)'
      : code === 401 ? 'the access key or secret is wrong'
      : 'check R2_ACCOUNT_ID and the network';
    console.error(`[R2] ❌ bucket "${bucket()}" not usable: ${err?.name || 'Error'} ${code || ''} (${hint})`);
  }
}

module.exports = {
  useR2, UPLOAD_ROOT, PUBLIC_UPLOADS, checkBucket,
  saveBuffer, persistFile, persistRequestFiles, removeByUrl, serveFromBucket, setSafeHeaders,
  savePrivate, sendPrivate, closePrivate,
};
