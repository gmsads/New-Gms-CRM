// Prepares an uploaded logo or signature for the quotation document:
// checks type and size, shrinks big images, and (for signatures scanned on
// paper) can turn the white paper background transparent.

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const MAX_BYTES = 5 * 1024 * 1024;

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('Could not read the file.'));
  r.readAsDataURL(file);
});

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('This file is not a readable image.'));
  img.src = src;
});

export async function prepareImage(file, { maxWidth = 900, maxHeight = 400, removeWhite = false, trim = false } = {}) {
  if (!file) throw new Error('No file chosen.');
  if (!TYPES.includes(file.type)) throw new Error('Use a PNG, JPG, WEBP or SVG image.');
  if (file.size > MAX_BYTES) throw new Error('Image is larger than 5 MB. Use a smaller file.');

  const src = await readAsDataUrl(file);
  if (file.type === 'image/svg+xml') return { url: src, width: 0, height: 0 };

  const img = await loadImage(src);
  const scale = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  if (removeWhite) {
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const light = Math.min(px[i], px[i + 1], px[i + 2]);
      if (light > 225) px[i + 3] = 0; // paper
      else if (light > 170) px[i + 3] = Math.round(px[i + 3] * ((225 - light) / 55)); // soft edges
    }
    ctx.putImageData(data, 0, 0);
  }

  let out = canvas;
  if (trim) {
    // Cut away empty white / transparent margins so the logo prints at a useful size.
    const px = ctx.getImageData(0, 0, w, h).data;
    let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        if (px[i + 3] > 16 && Math.min(px[i], px[i + 1], px[i + 2]) < 240) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 > x0 && y1 > y0 && (x1 - x0 < w * 0.97 || y1 - y0 < h * 0.97)) {
      const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
      const cx = Math.max(0, x0 - pad); const cy = Math.max(0, y0 - pad);
      const cw = Math.min(w, x1 + pad + 1) - cx; const ch = Math.min(h, y1 + pad + 1) - cy;
      out = document.createElement('canvas');
      out.width = cw;
      out.height = ch;
      out.getContext('2d').drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
    }
  }

  const keepAlpha = removeWhite || file.type !== 'image/jpeg';
  return {
    url: out.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.92),
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}
