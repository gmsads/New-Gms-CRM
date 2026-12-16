// Turns an uploaded letterhead (PDF, Word .docx or image) into one A4 page image
// that the quotation prints on, plus how much space its header and footer take.

const PAGE_W = 1588; // A4 at 192 dpi
const PAGE_H = 2246;
const MAX_BYTES = 15 * 1024 * 1024;

export const LETTERHEAD_ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg,image/webp';

const kindOf = (file) => {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (name.endsWith('.docx')) return 'docx';
  if (name.endsWith('.doc')) return 'doc';
  if (/^image\/(png|jpeg|webp)$/.test(file.type)) return 'image';
  return '';
};

const newPage = () => {
  const c = document.createElement('canvas');
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { c, ctx };
};

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('An image inside the file could not be read.'));
  img.src = src;
});

/* ---------- PDF ---------- */
async function renderPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  // pdfjs 6: cleanup is on the loading task (PDFDocumentProxy.destroy() was removed).
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const scale = PAGE_W / base.width;
  const viewport = page.getViewport({ scale });
  const { c, ctx } = newPage(); // pages that aren't A4 stay pinned to the top
  await page.render({ canvasContext: ctx, viewport, canvas: c }).promise;
  const pages = doc.numPages;
  await task.destroy();
  return { canvas: c, pages };
}

/* ---------- DOCX (a zip file) ---------- */
async function unzip(buffer) {
  const view = new DataView(buffer);
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 66000); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This Word file looks damaged. Save it again and retry.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries = new Map();
  for (let n = 0; n < count; n += 1) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buffer, p + 46, nameLen));
    entries.set(name, { method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = async (name) => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true);
    const raw = new Uint8Array(buffer, start, e.size);
    if (e.method === 0) return raw.slice().buffer;
    if (e.method !== 8) return null;
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer();
  };
  return { names: [...entries.keys()], read, size: (n) => entries.get(n)?.size || 0 };
}

const IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };

async function imagesFor(zip, part) {
  const relsName = part.replace(/^word\//, 'word/_rels/') + '.rels';
  const rels = await zip.read(relsName);
  if (!rels) return [];
  const xml = new TextDecoder().decode(rels);
  // Attributes can come in any order (Word writes Id, Type, Target).
  const targets = [...xml.matchAll(/<Relationship\b[^>]*>/g)]
    .filter((m) => /relationships\/image"/.test(m[0]) && !/TargetMode="External"/.test(m[0]))
    .map((m) => (m[0].match(/Target="([^"]+)"/) || [])[1])
    .filter(Boolean)
    .map((t) => `word/${t.replace(/^\.\.\//, '').replace(/^\//, '').replace(/^word\//, '')}`);
  return [...new Set(targets)];
}

async function zipImage(zip, name) {
  const ext = name.split('.').pop().toLowerCase();
  const mime = IMG_MIME[ext];
  if (!mime) return null; // EMF / WMF etc. cannot be drawn by the browser
  const buf = await zip.read(name);
  if (!buf) return null;
  const url = URL.createObjectURL(new Blob([buf], { type: mime }));
  try { return await loadImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
}

const biggest = (zip, names) => [...names].sort((a, b) => zip.size(b) - zip.size(a));

async function renderDocx(file) {
  const zip = await unzip(await file.arrayBuffer());
  const headers = zip.names.filter((n) => /^word\/header\d*\.xml$/.test(n));
  const footers = zip.names.filter((n) => /^word\/footer\d*\.xml$/.test(n));
  const headImgs = (await Promise.all(headers.map((h) => imagesFor(zip, h)))).flat();
  const footImgs = (await Promise.all(footers.map((f) => imagesFor(zip, f)))).flat();

  let head = null;
  for (const n of biggest(zip, headImgs)) { head = await zipImage(zip, n); if (head) break; }
  let foot = null;
  for (const n of biggest(zip, footImgs)) { foot = await zipImage(zip, n); if (foot) break; }

  if (!head && !foot) {
    const media = zip.names.filter((n) => /^word\/media\//.test(n));
    for (const n of biggest(zip, media)) { head = await zipImage(zip, n); if (head) break; }
  }
  if (!head && !foot) {
    throw new Error('No picture found in this Word letterhead. In Word, use File › Save as › PDF and upload the PDF instead.');
  }

  const { c, ctx } = newPage();
  const draw = (img, atBottom) => {
    const ratio = img.naturalHeight / img.naturalWidth;
    if (!atBottom && ratio > 1.2) { ctx.drawImage(img, 0, 0, PAGE_W, PAGE_H); return; } // full-page background
    const h = Math.min(PAGE_H * 0.4, PAGE_W * ratio);
    const w = h / ratio;
    const x = (PAGE_W - w) / 2;
    ctx.drawImage(img, x, atBottom ? PAGE_H - h : 0, w, h);
  };
  if (head) draw(head, false);
  if (foot) draw(foot, true);
  return { canvas: c, pages: 1 };
}

/* ---------- image ---------- */
async function renderImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const { c, ctx } = newPage();
    const ratio = img.naturalHeight / img.naturalWidth;
    if (ratio > 1.2) ctx.drawImage(img, 0, 0, PAGE_W, PAGE_H); // a whole page
    else ctx.drawImage(img, 0, 0, PAGE_W, PAGE_W * ratio); // a header strip
    return { canvas: c, pages: 1 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- find the empty middle of the page ---------- */
function detectMargins(canvas) {
  const w = 397;
  const h = 561;
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const ctx = small.getContext('2d');
  ctx.drawImage(canvas, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const inked = (y) => {
    let dark = 0;
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      if (Math.min(px[i], px[i + 1], px[i + 2]) < 225) dark += 1;
    }
    return dark > w * 0.004;
  };
  let top = 0;
  for (let y = 0; y < h * 0.45; y += 1) if (inked(y)) top = y + 1;
  let bottom = 0;
  for (let y = h - 1; y > h * 0.65; y -= 1) if (inked(y)) bottom = h - y;
  const toMm = (rows) => Math.round((rows / h) * 297);
  return {
    topMm: top ? Math.min(120, toMm(top) + 6) : 12,
    bottomMm: bottom ? Math.min(90, toMm(bottom) + 5) : 10,
  };
}

export async function importLetterhead(file) {
  if (!file) throw new Error('No file chosen.');
  if (file.size > MAX_BYTES) throw new Error('File is larger than 15 MB.');
  const kind = kindOf(file);
  if (kind === 'doc') throw new Error('Old .doc files cannot be read. In Word, save it as .docx or PDF and upload again.');
  if (!kind) throw new Error('Upload a PDF, a Word (.docx) file, or a PNG / JPG image.');

  let result;
  try {
    result = kind === 'pdf' ? await renderPdf(file) : kind === 'docx' ? await renderDocx(file) : await renderImage(file);
  } catch (err) {
    if (kind === 'pdf' && /password/i.test(err?.message || '')) throw new Error('This PDF is password protected. Upload one without a password.', { cause: err });
    if (err instanceof Error && err.message) throw err;
    throw new Error('Could not read this file.', { cause: err });
  }
  const { topMm, bottomMm } = detectMargins(result.canvas);
  return {
    enabled: true,
    imageUrl: result.canvas.toDataURL('image/jpeg', 0.86),
    fileName: file.name,
    fileType: kind,
    pages: result.pages,
    topMm,
    bottomMm,
  };
}
