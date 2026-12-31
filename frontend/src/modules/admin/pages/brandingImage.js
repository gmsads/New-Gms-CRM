// Prepares an uploaded logo, signature, stamp or watermark for the documents:
// checks the type, clears a photo's paper background, cuts empty edges and
// sizes the picture so it fills its place on the page without being stretched.

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
export const IMAGE_ACCEPT = TYPES.join(',');
const MAX_BYTES = 15 * 1024 * 1024;
const WORK_SIDE = 2000; // big phone photos are worked on at this size

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('This picture cannot be opened. Save it as PNG or JPG and try again.'));
  img.src = src;
});

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

const at = (list, share) => list.sort((a, b) => a - b)[Math.floor((list.length - 1) * share)] || 0;

/** Makes paper transparent, also when the photo is grey or one side is in shadow. False when it is not on light paper. */
function clearPaper(px, w, h) {
  const light = (x, y) => { const i = (y * w + x) * 4; return Math.min(px[i], px[i + 1], px[i + 2]); };
  const edge = [];
  const step = Math.max(1, Math.round((w + h) / 400));
  for (let x = 0; x < w; x += step) edge.push(light(x, 0), light(x, h - 1));
  for (let y = 0; y < h; y += step) edge.push(light(0, y), light(w - 1, y));
  const paper = at(edge, 0.5);
  if (paper < 100) return false;

  // How bright the paper is in each part of the photo. Solid ink must not count as paper, hence the floor.
  const N = 16;
  const grid = [];
  for (let gy = 0; gy < N; gy += 1) {
    for (let gx = 0; gx < N; gx += 1) {
      const seen = [];
      for (let k = 0; k < 144; k += 1) {
        seen.push(light(
          Math.min(w - 1, Math.floor(((gx + (k % 12) / 12) * w) / N)),
          Math.min(h - 1, Math.floor(((gy + Math.floor(k / 12) / 12) * h) / N)),
        ));
      }
      grid.push(Math.max(at(seen, 0.85), paper * 0.72));
    }
  }
  const cell = (x, y) => grid[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
  for (let y = 0; y < h; y += 1) {
    const fy = (y / h) * N - 0.5; const y0 = Math.floor(fy); const ty = fy - y0;
    for (let x = 0; x < w; x += 1) {
      const fx = (x / w) * N - 0.5; const x0 = Math.floor(fx); const tx = fx - x0;
      const here = (cell(x0, y0) * (1 - tx) + cell(x0 + 1, y0) * tx) * (1 - ty) + (cell(x0, y0 + 1) * (1 - tx) + cell(x0 + 1, y0 + 1) * tx) * ty;
      const i = (y * w + x) * 4;
      const share = Math.min(px[i], px[i + 1], px[i + 2]) / here;
      if (share > 0.88) px[i + 3] = 0; // paper
      else if (share > 0.7) px[i + 3] = Math.round(px[i + 3] * ((0.88 - share) / 0.18)); // soft edges
    }
  }
  return true;
}

/** The part of the picture that has something in it. Specks of dust do not count. */
function contentBox(px, w, h, byAlpha) {
  const rows = new Uint32Array(h); const cols = new Uint32Array(w);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      if (px[i + 3] > 40 && (byAlpha || Math.min(px[i], px[i + 1], px[i + 2]) < 240)) { rows[y] += 1; cols[x] += 1; }
    }
  }
  const ends = (list, least) => {
    let a = 0; let b = list.length - 1;
    while (a <= b && list[a] < least) a += 1;
    while (b >= a && list[b] < least) b -= 1;
    return [a, b];
  };
  const least = Math.max(w, h) > 400 ? 2 : 1;
  const [x0, x1] = ends(cols, least); const [y0, y1] = ends(rows, least);
  return x1 >= x0 && y1 >= y0 ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null;
}

/**
 * maxWidth, maxHeight: the size to save at.
 * fit: also enlarge a small picture, so it fills its place. trim: cut empty edges. removeWhite: clear the paper.
 */
export async function prepareImage(file, { maxWidth = 900, maxHeight = 400, removeWhite = false, trim = false, fit = false } = {}) {
  if (!file) throw new Error('No file chosen.');
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '')) throw new Error('iPhone HEIC photos cannot be used. Save it as JPG, or take a screenshot of it, and upload that.');
  if (!TYPES.includes(file.type)) throw new Error('Use a PNG, JPG, WEBP or SVG picture.');
  if (file.size > MAX_BYTES) throw new Error('This picture is larger than 15 MB. Use a smaller one.');

  const link = URL.createObjectURL(file);
  try {
    const img = await loadImage(link);
    const drawn = file.type === 'image/svg+xml';
    const nw = img.naturalWidth || maxWidth; const nh = img.naturalHeight || maxHeight;
    const shrink = drawn ? WORK_SIDE / Math.max(nw, nh) : Math.min(1, WORK_SIDE / Math.max(nw, nh));
    const work = canvasOf(nw * shrink, nh * shrink);
    const w = work.width; const h = work.height;
    const ctx = work.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    let box = { x: 0, y: 0, w, h };
    let seeThrough = false;
    let paperLeft = false;
    if (removeWhite || trim) {
      const data = ctx.getImageData(0, 0, w, h);
      const px = data.data;
      let clear = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] < 200) clear += 1;
      seeThrough = clear > (w * h) / 200;
      if (removeWhite && !seeThrough) {
        if (clearPaper(px, w, h)) { ctx.putImageData(data, 0, 0); seeThrough = true; } else paperLeft = true;
      }
      if (trim) {
        const found = contentBox(px, w, h, seeThrough);
        if (!found && seeThrough) throw new Error('Nothing is visible in this picture. Choose another one.');
        if (found) {
          const pad = Math.round(Math.max(found.w, found.h) * 0.015);
          const x = Math.max(0, found.x - pad); const y = Math.max(0, found.y - pad);
          box = { x, y, w: Math.min(w, found.x + found.w + pad) - x, h: Math.min(h, found.y + found.h + pad) - y };
        }
      }
    }

    const grow = Math.min(maxWidth / box.w, maxHeight / box.h);
    const scale = fit ? grow : Math.min(1, grow);
    const out = canvasOf(box.w * scale, box.h * scale);
    const to = out.getContext('2d');
    to.imageSmoothingQuality = 'high';
    to.drawImage(work, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
    const jpeg = file.type === 'image/jpeg' && !seeThrough;
    return {
      url: out.toDataURL(jpeg ? 'image/jpeg' : 'image/png', 0.92),
      width: img.naturalWidth,
      height: img.naturalHeight,
      small: !drawn && scale > 1.8, // stretched so much that it may print blurred
      paperLeft,
    };
  } finally {
    URL.revokeObjectURL(link);
  }
}
