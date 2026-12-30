const SHOW_MS = 1500;
let timer: number | undefined;

/**
 * The opening screen (logo, "Support Portal") for 1.5 seconds. It is in index.html, so it is there before the portal itself has loaded.
 * Shown after the password, when the portal is opened or refreshed while logged in, and after a sheet was uploaded.
 */
export const playSplash = (already = 0, dotsOnly = false) => {
  const el = document.getElementById('splash');
  if (!el) return;
  window.clearTimeout(timer);
  document.documentElement.classList.remove('password-first');
  el.classList.toggle('dots-only', dotsOnly);
  if (!already) {
    // Start the animations from the beginning again
    el.classList.remove('done');
    el.style.display = 'none';
    void el.offsetWidth;
    el.style.display = '';
  }
  timer = window.setTimeout(() => el.classList.add('done'), Math.max(0, SHOW_MS - already));
};

// Remembers that this browser is logged in, only to decide what index.html shows first: the opening screen or the
// password page. It gives no access; the server decides that.
const HINT = 'portal_logged_in';
export const isLoginRemembered = () => {
  try { return localStorage.getItem(HINT) === '1'; } catch { return false; }
};
export const rememberLogin = (yes: boolean) => {
  try { if (yes) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT); } catch { /* storage switched off */ }
};

/** After the password: only the three dots, then the portal. */
export const playDots = () => playSplash(0, true);

/** Takes the opening screen away at once: the password page comes first, the opening screen after the password. */
export const hideSplash = () => {
  window.clearTimeout(timer);
  const el = document.getElementById('splash');
  if (el) el.style.display = 'none';
};

/** On opening the page: the time the portal needed to load is part of the 1.5 seconds, not added to them. */
export const openWithSplash = () => {
  const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  playSplash(paint === undefined ? 1 : Math.max(1, performance.now() - paint));
};
