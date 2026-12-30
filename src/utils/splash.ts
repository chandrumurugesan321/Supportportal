const SHOW_MS = 3000; // two rounds of the dots (1.5 s each, index.html)
let timer: number | undefined;

/**
 * The opening screen (three dots, nothing else) for 3 seconds. It is in index.html, so it is there before the portal itself has loaded.
 * Shown after the password, when the portal is opened or refreshed while logged in, and after a sheet was uploaded.
 */
export const playSplash = (already = 0) => {
  const el = document.getElementById('splash');
  if (!el) return;
  window.clearTimeout(timer);
  document.documentElement.classList.remove('password-first');
  if (!already) {
    // Start the animations from the beginning again
    el.classList.remove('done');
    el.style.display = 'none';
    void el.offsetWidth;
    el.style.display = '';
  }
  timer = window.setTimeout(() => el.classList.add('done'), Math.max(0, SHOW_MS - already));
};

// Remembers that the password was typed in this tab: a refresh does not ask again, a new tab does (sessionStorage is
// kept for each tab on its own). It gives no access to the data; the server decides that with the cookie.
const HINT = 'portal_logged_in';
export const isLoginRemembered = () => {
  try { return sessionStorage.getItem(HINT) === '1'; } catch { return false; }
};
export const rememberLogin = (yes: boolean) => {
  try { if (yes) sessionStorage.setItem(HINT, '1'); else sessionStorage.removeItem(HINT); } catch { /* storage switched off */ }
};

/** Takes the opening screen away at once: the password page comes first, the opening screen after the password. */
export const hideSplash = () => {
  window.clearTimeout(timer);
  const el = document.getElementById('splash');
  if (el) el.style.display = 'none';
};

/** On opening the page: the time the portal needed to load is part of the 3 seconds, not added to them. */
export const openWithSplash = () => {
  const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  playSplash(paint === undefined ? 1 : Math.max(1, performance.now() - paint));
};
