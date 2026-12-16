import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, X, Trash2, ZoomIn, ZoomOut, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import UserAvatar from '../common/UserAvatar';

const BOX = 240;   // crop circle on screen
const OUT = 400;   // saved photo size
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Lets the signed-in user upload, position and remove their own profile photo. */
export default function ProfilePhotoDialog({ color, onClose }) {
  const { user, updateUser } = useAuth();
  const inputRef = useRef(null);
  const drag = useRef(null);
  const [img, setImg] = useState(null);       // { el, w, h, url }
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => () => { if (img?.url) URL.revokeObjectURL(img.url); }, [img]);

  const base = img ? Math.max(BOX / img.w, BOX / img.h) : 1;
  const scale = base * zoom;
  const clamp = (p, s = scale) => {
    if (!img) return p;
    const maxX = Math.max(0, (img.w * s - BOX) / 2);
    const maxY = Math.max(0, (img.h * s - BOX) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, p.x)), y: Math.min(maxY, Math.max(-maxY, p.y)) };
  };

  const choose = (file) => {
    setError('');
    if (!file) return;
    if (!TYPES.includes(file.type)) { setError('Choose a JPG, PNG or WEBP photo.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('Photo is larger than 10 MB.'); return; }
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => { setImg({ el, w: el.naturalWidth, h: el.naturalHeight, url }); setZoom(1); setPos({ x: 0, y: 0 }); };
    el.onerror = () => { URL.revokeObjectURL(url); setError('This file could not be opened as a photo.'); };
    el.src = url;
  };

  const setZoomTo = (z) => {
    const next = Math.min(3, Math.max(1, z));
    setZoom(next);
    setPos((p) => clamp(p, base * next));
  };

  const onPointerDown = (e) => {
    if (!img) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, start: pos };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const { x, y, start } = drag.current;
    setPos(clamp({ x: start.x + (e.clientX - x), y: start.y + (e.clientY - y) }));
  };
  const onPointerUp = () => { drag.current = null; };

  const save = async () => {
    if (!img) return;
    setBusy('save');
    setError('');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUT;
      canvas.height = OUT;
      const ctx = canvas.getContext('2d');
      const k = OUT / BOX;
      const w = img.w * scale * k;
      const h = img.h * scale * k;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.drawImage(img.el, (OUT - w) / 2 + pos.x * k, (OUT - h) / 2 + pos.y * k, w, h);
      const res = await api.put('/auth/profile-photo', { image: canvas.toDataURL('image/jpeg', 0.88) }, user?.token);
      updateUser({ profileImage: res.profileImage });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save the photo.');
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    setBusy('remove');
    setError('');
    try {
      await api.delete('/auth/profile-photo', user?.token);
      updateUser({ profileImage: null });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not remove the photo.');
    } finally {
      setBusy('');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-photo-title"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full sm:max-w-[400px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-paper-100">
          <h2 id="profile-photo-title" className="text-[15px] font-semibold text-ink-950">Profile photo</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 -mr-2 rounded-xl text-paper-500 hover:bg-paper-100 flex items-center justify-center">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-6 pb-5 flex flex-col items-center">
          {img ? (
            <>
              <div
                className="relative rounded-full overflow-hidden bg-paper-100 cursor-grab active:cursor-grabbing touch-none select-none ring-4 ring-ink-100"
                style={{ width: BOX, height: BOX }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onWheel={(e) => setZoomTo(zoom - e.deltaY * 0.0015)}
                aria-label="Drag to position the photo"
              >
                <img
                  src={img.url}
                  alt=""
                  draggable={false}
                  className="absolute left-1/2 top-1/2 max-w-none pointer-events-none"
                  style={{ width: img.w * scale, height: img.h * scale, transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))` }}
                />
              </div>
              <p className="mt-3 text-xs text-paper-500">Drag to position. Use the slider to zoom.</p>
              <div className="mt-3 w-full max-w-[260px] flex items-center gap-3">
                <button type="button" onClick={() => setZoomTo(zoom - 0.2)} aria-label="Zoom out" className="text-paper-500 hover:text-ink-900"><ZoomOut className="h-4 w-4" /></button>
                <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoomTo(Number(e.target.value))} aria-label="Zoom" className="flex-1 accent-ink-600" />
                <button type="button" onClick={() => setZoomTo(zoom + 0.2)} aria-label="Zoom in" className="text-paper-500 hover:text-ink-900"><ZoomIn className="h-4 w-4" /></button>
              </div>
            </>
          ) : (
            <>
              <UserAvatar name={user?.name} photo={user?.profileImage} color={color} size={128} />
              <p className="mt-4 text-[15px] font-semibold text-ink-950">{user?.name}</p>
              <p className="text-xs text-paper-500">{user?.role?.replace(/_/g, ' ')}</p>
            </>
          )}

          {error && (
            <p className="mt-4 w-full rounded-lg bg-stop-50 text-stop-700 text-[13px] px-3 py-2 flex items-center gap-1.5" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0" /> {error}
            </p>
          )}
        </div>

        <div className="px-5 pb-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-2">
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose photo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; choose(f); }} />
          {img ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => inputRef.current?.click()} className="h-11 px-4 rounded-xl border border-paper-200 text-sm font-semibold text-ink-900 hover:bg-paper-50">Choose another</button>
              <button type="button" onClick={save} disabled={!!busy} className="flex-1 h-11 rounded-xl bg-ink-950 text-white text-sm font-semibold hover:bg-ink-800 disabled:opacity-60">
                {busy === 'save' ? 'Saving…' : 'Save photo'}
              </button>
            </div>
          ) : (
            <>
              <button type="button" onClick={() => inputRef.current?.click()} className="h-11 rounded-xl bg-ink-950 text-white text-sm font-semibold hover:bg-ink-800 flex items-center justify-center gap-2">
                <Camera className="h-4 w-4" /> {user?.profileImage ? 'Change photo' : 'Upload photo'}
              </button>
              {user?.profileImage && (
                <button type="button" onClick={remove} disabled={!!busy} className="h-11 rounded-xl text-sm font-semibold text-stop-600 hover:bg-stop-50 flex items-center justify-center gap-2 disabled:opacity-60">
                  <Trash2 className="h-4 w-4" /> {busy === 'remove' ? 'Removing…' : 'Remove photo'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
