import { useEffect, useState } from 'react';

// Phones and tablets are worked by touch; a small laptop window is not one of them.
const TOUCH = '(pointer: coarse), (max-width: 767px)';
export function useTouchScreen() {
  const [on, setOn] = useState(() => window.matchMedia(TOUCH).matches);
  useEffect(() => {
    const q = window.matchMedia(TOUCH);
    const change = () => setOn(q.matches);
    q.addEventListener('change', change);
    return () => q.removeEventListener('change', change);
  }, []);
  return on;
}

/** Only Android lets a web page open a chosen calling app. */
export const canPickApp = () => /Android/i.test(navigator.userAgent);

const APP = 'gms_call_app';
export const APPS = { phone: 'Phone', truecaller: 'Truecaller', gms: 'GMS Calls' };
/** Our own small app, which times the call. Android only. The file is published with the website. */
export const APP_FILE = '/gms-calls.apk';
let published = null;
const isPublished = () => {
  // The website answers every unknown address with its home page, so the type says whether the file is there.
  published ??= fetch(APP_FILE, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok && !/html/i.test(r.headers.get('content-type') || 'html'), () => { published = null; return false; });
  return published;
};
export function useCallsApp() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    if (canPickApp()) isPublished().then((v) => { if (live) setOn(v); });
    return () => { live = false; };
  }, []);
  return on;
}
/** A one-time code that ties the app's report to this call. */
export const newRef = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
/** The calling app this person always uses on this phone, or '' to be asked each time. */
export const savedApp = () => { try { const a = localStorage.getItem(APP); return APPS[a] ? a : ''; } catch { return ''; } };
export const saveApp = (a) => { try { if (a) localStorage.setItem(APP, a); else localStorage.removeItem(APP); } catch { /* private window */ } };

/** Opens the phone's own call screen with the number filled in. A web page is not allowed to press Call there. */
export function openPhone(ten, app = 'phone', ref = '') {
  const n = /^\d{10}$/.test(ten) ? `+91${ten}` : ten;
  if (app === 'gms' && ref && n.startsWith('+91')) {
    const missing = encodeURIComponent(`${window.location.origin}/calls?app=get`);
    window.location.href = `intent://call?phone=${ten}&ref=${ref}#Intent;scheme=gmscalls;package=in.globalmarketingsolutions.calls;S.browser_fallback_url=${missing};end`;
    return;
  }
  window.location.href = app === 'truecaller' ? `intent:${n}#Intent;scheme=tel;action=android.intent.action.DIAL;package=com.truecaller;end` : `tel:${n}`;
}
