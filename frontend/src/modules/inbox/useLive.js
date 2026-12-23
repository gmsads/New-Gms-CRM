import { useEffect, useRef } from 'react';

/** Runs `load` now, every `ms` while the tab is on screen, and at once when it comes back. */
export default function useLive(load, ms) {
  const latest = useRef(load);
  useEffect(() => { latest.current = load; }, [load]);
  useEffect(() => {
    const run = () => { if (!document.hidden) latest.current(); };
    run();
    const timer = setInterval(run, ms);
    document.addEventListener('visibilitychange', run);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', run); };
  }, [load, ms]);
}
