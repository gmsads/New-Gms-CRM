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
export const APPS = { phone: 'Phone', truecaller: 'Truecaller' };
/** The calling app this person always uses on this phone, or '' to be asked each time. */
export const savedApp = () => { try { const a = localStorage.getItem(APP); return APPS[a] ? a : ''; } catch { return ''; } };
export const saveApp = (a) => { try { if (a) localStorage.setItem(APP, a); else localStorage.removeItem(APP); } catch { /* private window */ } };

/** Opens the phone's own call screen with the number filled in. A web page is not allowed to press Call there. */
export function openPhone(ten, app = 'phone') {
  const n = /^\d{10}$/.test(ten) ? `+91${ten}` : ten;
  window.location.href = app === 'truecaller' ? `intent:${n}#Intent;scheme=tel;action=android.intent.action.DIAL;package=com.truecaller;end` : `tel:${n}`;
}
