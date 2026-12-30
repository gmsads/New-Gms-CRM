import { useEffect, useRef } from 'react';

/** Escape closes only the top window, and the page behind does not scroll. Focus goes back when it closes. */
export function useTopWindow(onClose, active = true) {
  const first = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
  useEffect(() => {
    const back = document.activeElement; const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; first.current?.focus();
    return () => { document.body.style.overflow = before; back?.focus?.(); };
  }, []);
  return first;
}

export const iconBtn = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-paper-600 hover:bg-paper-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-500/40';
