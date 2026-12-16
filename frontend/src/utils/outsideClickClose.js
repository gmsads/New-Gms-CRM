// App-wide rule: clicking the dim area outside a pop-up closes that pop-up.
//
// The app has many pop-ups, each with its own close (✕) or Cancel button. Instead of
// wiring every one, this listens for a click on a pop-up's full-screen backdrop and
// presses that pop-up's own close button, so each pop-up still closes its own way
// (state is reset, nothing is saved). A pop-up can opt out with data-keep-open.

const CLOSE_LABEL = /^(close|dismiss|cancel)\b|\bclose\b/i;
const CLOSE_TEXT = /^(close|cancel|×|✕|✖)$/i;
const X_ICONS = ['lucide-x', 'lucide-x-icon', 'lucide-circle-x', 'lucide-x-circle', 'lucide-circle-x-icon'];

const coversScreen = (el) => {
  // Nearly the whole screen: some pop-ups sit a little below the top, or slide in.
  const r = el.getBoundingClientRect();
  return r.width >= window.innerWidth * 0.95 && r.height >= window.innerHeight * 0.85;
};

// The full-screen fixed layer the click landed in (the pop-up root), or null.
const overlayRootOf = (el) => {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (getComputedStyle(n).position === 'fixed' && coversScreen(n)) return n;
  }
  return null;
};

// True when the click hit empty backdrop, not the pop-up's own panel.
const isBackdropClick = (target, root) => {
  if (target === root) return true;
  if (!coversScreen(target)) return false;
  // A separate dim layer inside the root: full-screen and empty.
  if (target.children.length === 0 && !target.textContent.trim()) return true;
  // A see-through full-screen wrapper (used by scrolling pop-ups) with no text of its own.
  // A phone-size panel that fills the screen has a background, so it never matches.
  const bg = getComputedStyle(target).backgroundColor;
  const ownText = [...target.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  return (bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') && !ownText;
};

const visible = (el) => !!(el.offsetParent || el.getClientRects().length) && !el.disabled;

const findCloseButton = (root) => {
  const buttons = [...root.querySelectorAll('button, [role="button"]')].filter(visible);
  const byLabel = buttons.find((b) => CLOSE_LABEL.test(b.getAttribute('aria-label') || b.getAttribute('title') || ''));
  if (byLabel) return byLabel;
  // Icon-only ✕ buttons: take the one nearest the top (the header), not a "remove row" ✕ lower down.
  const xButtons = buttons
    .filter((b) => !b.textContent.trim() && [...b.querySelectorAll('svg')].some((s) => X_ICONS.some((c) => s.classList.contains(c))))
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || b.getBoundingClientRect().right - a.getBoundingClientRect().right);
  if (xButtons.length) return xButtons[0];
  return buttons.find((b) => CLOSE_TEXT.test(b.textContent.trim())) || null;
};

export function installOutsideClickClose() {
  if (typeof document === 'undefined' || window.__outsideClickClose) return;
  window.__outsideClickClose = true;
  let pressed = null;

  // Remember where the press started, so dragging a text selection out of a form
  // and releasing on the backdrop does not close the pop-up.
  document.addEventListener('pointerdown', (e) => { pressed = e.target; }, true);

  document.addEventListener('click', (e) => {
    const target = e.target;
    const startedHere = pressed === target;
    pressed = null;
    // Pop-ups that already close themselves have unmounted by now (React handles the click first).
    if (!startedHere || e.button !== 0 || !(target instanceof Element) || !target.isConnected) return;
    const root = overlayRootOf(target);
    if (!root || root.children.length === 0 || root.closest('[data-keep-open]')) return;
    if (!isBackdropClick(target, root)) return;
    const close = findCloseButton(root);
    if (close) close.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}
