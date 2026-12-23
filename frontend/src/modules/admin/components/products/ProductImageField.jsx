import { useRef, useState } from 'react';
import { ImagePlus, Trash2, RefreshCw } from 'lucide-react';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIDE = 1400;

// Phone photos are often 5 to 12 MB; shrink them in the browser so they upload and load quickly.
async function shrink(file) {
  if (!TYPES.includes(file.type)) throw new Error('Use a JPG, PNG or WEBP picture.');
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => { throw new Error('This file is not a readable picture.'); });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    if (scale === 1 && file.size < 1024 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    // WEBP keeps transparency; browsers that can't write it give a PNG instead.
    const blob = await new Promise((done) => canvas.toBlob(done, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.88));
    if (!blob) throw new Error('This picture could not be prepared. Try another one.');
    return new File([blob], `product.${blob.type.split('/')[1].replace('jpeg', 'jpg')}`, { type: blob.type });
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Optional product picture. value: { url, file }. A new file is only previewed here and uploaded on save. */
export default function ProductImageField({ value, onChange }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');

  const take = async (file) => {
    if (!file) return;
    setError('');
    try {
      const ready = await shrink(file);
      onChange({ url: URL.createObjectURL(ready), file: ready });
    } catch (e) { setError(e.message); }
  };
  const src = value.url;

  return (
    <div>
      <p className="mb-2 text-sm font-bold text-paper-700">Product image <span className="font-normal text-paper-500">(optional)</span></p>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        className={`flex items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition-colors ${over ? 'border-ink-500 bg-ink-50' : 'border-paper-200 bg-white'}`}
      >
        <button type="button" onClick={() => input.current.click()} aria-label={src ? 'Change product image' : 'Choose product image'}
          className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-paper-50 text-paper-400 ring-1 ring-paper-200 hover:text-ink-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500">
          {src ? <img src={src} alt="Product" className="h-full w-full object-contain" /> : <ImagePlus className="h-8 w-8" />}
        </button>
        <div className="min-w-0 space-y-2">
          <p className="text-sm text-paper-700">{src ? 'Shown in the catalog and when picking products.' : 'Drop a picture here or choose one.'}</p>
          <p className="text-xs text-paper-500">JPG, PNG or WEBP. Large photos are made smaller for you.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => input.current.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-paper-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 hover:bg-ink-50">
              {src ? <RefreshCw className="h-3.5 w-3.5" /> : <ImagePlus className="h-3.5 w-3.5" />}{src ? 'Change' : 'Choose picture'}
            </button>
            {src && (
              <button type="button" onClick={() => { setError(''); onChange({ url: '', file: null }); }} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-stop-700 hover:bg-stop-50">
                <Trash2 className="h-3.5 w-3.5" />Remove
              </button>
            )}
          </div>
          {error && <p role="alert" className="text-xs font-semibold text-stop-700">{error}</p>}
        </div>
        <input ref={input} type="file" accept={TYPES.join(',')} className="hidden" onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} />
      </div>
    </div>
  );
}
