// A call from the person's own phone cannot be timed by a web page. The nearest thing it can see is
// how long the CRM was out of sight: from opening the phone's call screen to coming back.
const KEY = 'gms_call_away'; // survives a reload: phones often drop the page during a call
const GLANCE = 5000;         // back sooner than this: the call was not made, or they only looked
const KEEP_FOR = 4 * 3600e3;
const read = () => { try { const w = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return w && Date.now() - w.tap < KEEP_FOR ? w : null; } catch { return null; } };
const write = (w) => { try { if (w) sessionStorage.setItem(KEY, JSON.stringify(w)); else sessionStorage.removeItem(KEY); } catch { /* private window */ } };

/** Call this just before the phone's call screen opens. */
export const startAway = () => write({ tap: Date.now() });
export const stopAway = () => write(null);
/** Seconds since Call was pressed, so a call saved late still has the right start. */
export const sinceTap = () => { const w = read(); return w ? Math.round((Date.now() - w.tap) / 1000) : 0; };

function look() {
  const w = read();
  if (!w || w.back) return;
  if (document.visibilityState === 'hidden') { if (!w.hid) write({ ...w, hid: Date.now() }); return; }
  if (!w.hid) return;
  if (Date.now() - w.hid < GLANCE) { write({ tap: w.tap }); return; }
  write({ ...w, back: Date.now() });
}
// Always listening: the page can go out of sight before the server has saved the call.
document.addEventListener('visibilitychange', look);

/** { seconds, endedAgo } once the person has come back, else null. */
export function away() {
  look();
  const w = read();
  return w?.back ? { seconds: Math.round((w.back - w.hid) / 1000), endedAgo: Math.round((Date.now() - w.back) / 1000) } : null;
}
/** Runs `then` now and whenever the person comes back to the page. */
export function watchAway(then) {
  const run = () => { if (document.visibilityState === 'visible') then(); };
  document.addEventListener('visibilitychange', run);
  window.addEventListener('online', run);
  run();
  return () => { document.removeEventListener('visibilitychange', run); window.removeEventListener('online', run); };
}
